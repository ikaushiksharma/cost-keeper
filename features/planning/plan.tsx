'use client'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType } from 'hono'
import { toast } from 'sonner'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { client } from '@/lib/hono'
import { ensureOk } from '@/lib/api-error'
import { formatCurrency } from '@/lib/utils'
import { LoadError } from '@/components/load-error'
import { Card } from '@/components/ui/card'
import { monthEnd } from '@/lib/planning'

export const money = (n: number) => formatCurrency(n / 1000)
export const field =
    'block mt-1 w-full min-w-0 rounded-md border bg-background px-2 h-10 text-sm'
export function usePlan(
    query: InferRequestType<typeof client.api.planning.$get>['query'] = {},
    enabled = true
) {
    return useQuery({
        queryKey: ['summary', 'plan', query],
        enabled,
        refetchInterval: 300000,
        queryFn: async () => {
            const response = await client.api.planning.$get({ query })
            if (!response.ok) throw Error('Plan unavailable')
            return (await response.json()).data
        },
    })
}
export type Plan = NonNullable<ReturnType<typeof usePlan>['data']>
export function useSave() {
    const cache = useQueryClient()
    return useMutation({
        mutationFn: async (
            json: InferRequestType<typeof client.api.planning.$post>['json']
        ) => {
            const r = await client.api.planning.$post({ json })
            await ensureOk(r, 'Could not update the plan. Check your inputs.')
        },
        onSettled: async () => {
            await Promise.all(
                ['summary', 'transactions'].map((key) =>
                    cache.invalidateQueries({ queryKey: [key] })
                )
            )
        },
        onError: (e) => toast.error(e.message),
    })
}

export function Outlook({
    data,
    home = false,
}: {
    data: Plan
    home?: boolean
}) {
    const { plan: p, limits, now } = data
    const budget = limits.find((l) => !l.categoryId)
    const due = p.upcoming.filter((item) => item.day <= now).length
    return (
        <Card className="p-4 sm:p-6 space-y-4">
            <div className="flex gap-2 justify-between items-center flex-wrap">
                <h2 className="font-semibold">This month’s outlook</h2>
                {home && (
                    <Link
                        className="text-sm font-medium underline"
                        href="/planning"
                    >
                        {due ? `${due} due · ` : ''}Manage plan →
                    </Link>
                )}
            </div>
            <dl className="grid gap-4 grid-cols-2 lg:grid-cols-4 text-sm">
                {(
                    [
                        ['Safe to spend', p.available],
                        [`Per day · ${p.days} days left`, p.daily],
                        ['Reserved', p.reserved],
                        ['Forecast expenses', p.forecast],
                    ] as const
                ).map(([label, value]) => (
                    <div key={label}>
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd
                            className={`mt-1 text-lg sm:text-xl tabular-nums font-semibold [overflow-wrap:anywhere] ${value < 0 ? 'text-expense' : ''}`}
                        >
                            {money(value)}
                        </dd>
                    </div>
                ))}
            </dl>
            {budget && p.forecast > budget.amount && (
                <p className="text-sm text-expense">
                    On pace to exceed your monthly budget by{' '}
                    {money(p.forecast - budget.amount)}.
                </p>
            )}
            <details className="text-sm text-muted-foreground">
                <summary className="cursor-pointer">
                    How these amounts are calculated
                </summary>
                <p className="mt-2">
                    Income received {money(p.income)} less spending{' '}
                    {money(p.spent)}, goal contributions {money(p.goals)} and
                    reserved payments {money(p.reserved)}. Reserves include
                    overdue bills and future expenses through month end.
                    Expected income is excluded.
                </p>
                <p className="mt-2">
                    The forecast adds reserves and projects your average daily
                    spending so far, excluding posted recurring payments from
                    that average. Use the plan to record scheduled payments to
                    avoid counting them twice.
                </p>
            </details>
        </Card>
    )
}
export function HomePlan() {
    const params = useSearchParams()
    const accountId = params.get('accountId') || ''
    const q = usePlan({ accountId, home: '1' })
    if (q.isError || q.isPaused)
        return <LoadError query={q} label="monthly outlook" />
    if (!q.data) return null
    const { month, now } = q.data
    if (
        (params.get('from') && params.get('from') !== `${month}-01`) ||
        (params.get('to') &&
            ![now, monthEnd(month)].includes(params.get('to') || ''))
    )
        return null
    return <Outlook home data={{ ...q.data, limits: [] }} />
}

'use client'
import { useQuery } from '@tanstack/react-query'
import { format, parseISO, getDay } from 'date-fns'
import { useState } from 'react'
import Link from 'next/link'
import { client } from '@/lib/hono'
import { useGetAccounts } from '@/features/accounts/api/use-get-accounts'
import { Card } from '@/components/ui/card'
import { LoadError } from '@/components/load-error'
import { ListCard, ListCardSkeleton } from '@/components/list-card'
import { monthEnd } from '@/lib/planning'
import { field, money } from '@/features/planning/plan'
import type { report } from '@/lib/reports'

type Data = ReturnType<typeof report>
type Period = Data['current']
const label = (date: string) => format(parseISO(date), 'd MMM yyyy')
function change(now: number, prior: number) {
    if (!prior) return now ? 'New' : '—'
    const rate = (100 * (now - prior)) / Math.abs(prior)
    return `${(rate > 0 ? '+' : '') + rate.toFixed(1)}%`
}
function Comparison({ a, b }: { a: Period; b: Period }) {
    const categories = Array.from(
        new Set([...Object.keys(a.categories), ...Object.keys(b.categories)])
    ).sort((x, y) => (a.categories[y] || 0) - (a.categories[x] || 0))
    const rows = [
        ['Income', a.income, b.income],
        ['Net expenses', a.spent, b.spent],
        ['Income less expenses', a.net, b.net],
        ['Daily average', a.average, b.average],
        ['No-spend days', a.noSpend, b.noSpend],
        ...categories.map(
            (k) => [k, a.categories[k] || 0, b.categories[k] || 0] as const
        ),
    ] as const
    const percent = (n: number | null) =>
        n === null ? '—' : `${n.toFixed(1)}%`
    return (
        <ListCard title="Period comparison">
            <p className="mb-4 text-xs text-muted-foreground">
                {label(a.from)} – {label(a.to)} vs {label(b.from)} –{' '}
                {label(b.to)}
            </p>
            <div className="grid grid-cols-[1fr_1fr_auto] gap-x-2 text-sm text-right tabular-nums [overflow-wrap:anywhere] sm:grid-cols-[1fr_1fr_1fr_5rem]">
                <span className="hidden sm:block" />
                {['Selected', 'Prior', 'Change'].map((t) => (
                    <span
                        key={t}
                        className="pb-2 text-xs text-muted-foreground"
                    >
                        {t}
                    </span>
                ))}
                {rows.map(([title, now, prior], i) => (
                    <div
                        className="contents"
                        key={(i < 5 ? 'metric' : 'category') + title}
                    >
                        {i === 5 && (
                            <h3 className="col-span-full pt-6 pb-2 text-left font-semibold">
                                Spending by category
                            </h3>
                        )}
                        <div className="col-span-full text-left font-medium border-t pt-2 sm:col-span-1">
                            {title}
                        </div>
                        <span className="py-2 sm:border-t">
                            {i === 4 ? now : money(now)}
                        </span>
                        <span className="py-2 text-muted-foreground sm:border-t">
                            {i === 4 ? prior : money(prior)}
                        </span>
                        <span className="py-2 sm:border-t">
                            {change(now, prior)}
                        </span>
                        {i === 2 && (
                            <>
                                <div className="col-span-full text-left font-medium border-t pt-2 sm:col-span-1">
                                    Savings rate
                                </div>
                                <span className="py-2 sm:border-t">
                                    {percent(a.rate)}
                                </span>
                                <span className="py-2 text-muted-foreground sm:border-t">
                                    {percent(b.rate)}
                                </span>
                                <span className="py-2 sm:border-t">
                                    {a.rate === null || b.rate === null
                                        ? '—'
                                        : `${(a.rate - b.rate).toFixed(1)} pp`}
                                </span>
                            </>
                        )}
                    </div>
                ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
                Savings rate is income less net expenses, divided by income.
                Changes in this rate are in percentage points. A no-spend day
                has no purchases.
            </p>
        </ListCard>
    )
}
function Heatmap({ data, accountId }: { data: Period; accountId: string }) {
    const high = Math.max(1, ...data.days.map((d) => d.spent))
    const pad = (getDay(parseISO(data.from)) + 6) % 7
    return (
        <ListCard title="Daily spending">
            <div className="grid grid-cols-7 gap-1.5 text-xs text-center">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(
                    (day) => (
                        <span className="text-muted-foreground pb-1" key={day}>
                            {day}
                        </span>
                    )
                )}
                {data.days.map(({ day, spent }, i) => {
                    const intensity = spent / high
                    const color =
                        spent < 0
                            ? 'bg-sky-100 text-sky-950'
                            : spent === 0
                              ? 'bg-muted'
                              : intensity < 0.25
                                ? 'bg-emerald-100 text-emerald-950'
                                : intensity < 0.5
                                  ? 'bg-emerald-300 text-emerald-950'
                                  : intensity < 0.75
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-emerald-900 text-white'
                    const title = `${label(day)} · ${money(spent)}`
                    return (
                        <Link
                            key={day}
                            title={title}
                            aria-label={title}
                            className={
                                'grid h-10 sm:h-14 place-content-center rounded-md hover:ring-2 focus-visible:ring-2 ring-foreground ' +
                                color
                            }
                            style={
                                !i ? { gridColumnStart: pad + 1 } : undefined
                            }
                            href={
                                '/transactions?' +
                                new URLSearchParams({
                                    from: day,
                                    to: day,
                                    accountId,
                                    kind: 'expense',
                                })
                            }
                        >
                            <span className="font-medium">
                                {Number(day.slice(-2))}
                            </span>
                            <span className="hidden sm:block text-[10px]">
                                {spent
                                    ? Intl.NumberFormat('en-IN', {
                                          notation: 'compact',
                                          maximumFractionDigits: 1,
                                      }).format(spent / 1000)
                                    : '—'}
                            </span>
                        </Link>
                    )
                })}
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
                Darker green means more spent. Blue marks net credits. Select a
                day to view entries.
            </p>
        </ListCard>
    )
}
function Trends({
    data,
    year,
    accountId,
}: {
    data: Data
    year: boolean
    accountId: string
}) {
    const [length, setLength] = useState(6)
    const rows = year ? data.trends : data.trends.slice(-length)
    const high = Math.max(
        1,
        ...rows.flatMap((r) => [r.income, Math.abs(r.spent)])
    )
    return (
        <ListCard
            title={year ? 'Year by month' : 'Monthly trends'}
            actions={
                !year && (
                    <select
                        className={field}
                        aria-label="Trend length"
                        value={length}
                        onChange={(e) => setLength(+e.target.value)}
                    >
                        {[3, 6, 12].map((n) => (
                            <option value={n} key={n}>
                                Last {n} months
                            </option>
                        ))}
                    </select>
                )
            }
        >
            <div className="flex flex-wrap gap-4 text-xs mb-4">
                <span>
                    <span className="inline-block size-2 rounded-full bg-emerald-600" />{' '}
                    Income
                </span>
                <span>
                    <span className="inline-block size-2 rounded-full bg-orange-500" />{' '}
                    Net expenses
                </span>
            </div>
            <div className="space-y-3">
                {rows.map((row) => {
                    const through =
                        row.month === data.today.slice(0, 7)
                            ? data.today
                            : monthEnd(row.month)
                    return (
                        <Link
                            key={row.month}
                            href={
                                '/transactions?' +
                                new URLSearchParams({
                                    from: `${row.month}-01`,
                                    to: through,
                                    accountId,
                                    kind: 'flow',
                                })
                            }
                            className="grid grid-cols-[4rem_1fr] items-center gap-2 text-xs hover:underline"
                        >
                            <span>
                                {format(parseISO(`${row.month}-01`), 'MMM yy')}
                            </span>
                            <span className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1 tabular-nums text-right">
                                {(['income', 'spent'] as const).map((k) => (
                                    <span key={k} className="contents">
                                        <span className="h-2 rounded bg-muted">
                                            <span
                                                className={
                                                    'block h-full rounded ' +
                                                    (k === 'income'
                                                        ? 'bg-emerald-600'
                                                        : 'bg-orange-500')
                                                }
                                                style={{
                                                    width:
                                                        (Math.abs(row[k]) /
                                                            high) *
                                                            100 +
                                                        '%',
                                                }}
                                            />
                                        </span>
                                        <span>{money(row[k])}</span>
                                    </span>
                                ))}
                            </span>
                        </Link>
                    )
                })}
            </div>
        </ListCard>
    )
}

export default function Reports() {
    const accounts = useGetAccounts(true)
    const [accountId, account] = useState('')
    const [period, select] = useState('')
    const [view, choose] = useState('previous')
    const year = view === 'annual'
    const query = {
        accountId,
        month: period || undefined,
        annual: year ? ('1' as const) : ('0' as const),
    }
    const q = useQuery({
        queryKey: ['summary', 'reports', query],
        queryFn: async () => {
            const response = await client.api.reports.$get({ query })
            if (!response.ok) throw Error('Report unavailable')
            return (await response.json()).data
        },
    })
    const data = q.data
    const current = data?.current
    const prior = view === 'yearAgo' ? data?.yearAgo : data?.previous
    return (
        <div className="space-y-4">
            <Card className="grid sm:grid-cols-3 gap-3 p-4 text-sm">
                <label>
                    Report
                    <select
                        className={field}
                        value={view}
                        onChange={(e) => choose(e.target.value)}
                    >
                        <option value="previous">Previous month</option>
                        <option value="yearAgo">Same month last year</option>
                        <option value="annual">Annual review</option>
                    </select>
                </label>
                <label htmlFor="report-period">
                    {year ? 'Year' : 'Month'}
                    {year ? (
                        <select
                            id="report-period"
                            className={field}
                            value={(period || data?.month || '').slice(0, 4)}
                            onChange={(e) => select(`${e.target.value}-01`)}
                        >
                            {Array.from(
                                {
                                    length:
                                        Number(
                                            data?.today.slice(0, 4) ||
                                                new Date().getFullYear()
                                        ) - 1999,
                                },
                                (_, i) => 2000 + i
                            )
                                .reverse()
                                .map((y) => (
                                    <option key={y}>{y}</option>
                                ))}
                        </select>
                    ) : (
                        <input
                            id="report-period"
                            className={field}
                            type="month"
                            min="2000-01"
                            max={data?.today.slice(0, 7)}
                            value={period || data?.month || ''}
                            onChange={(e) => {
                                if (e.target.validity.valid)
                                    select(e.target.value)
                            }}
                        />
                    )}
                </label>
                <label>
                    Account
                    <select
                        className={field}
                        value={accountId}
                        onChange={(e) => account(e.target.value)}
                    >
                        <option value="">All accounts</option>
                        {accounts.data?.map((a) => (
                            <option key={a.id} value={a.id}>
                                {a.name}
                            </option>
                        ))}
                    </select>
                </label>
            </Card>
            {q.isError || q.isPaused ? (
                <LoadError label="reports" query={q} />
            ) : !data || !current || !prior ? (
                <ListCardSkeleton />
            ) : (
                <>
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 items-start">
                        <div className="min-w-0 space-y-4">
                            <Comparison a={current} b={prior} />
                            <ListCard title="Top merchants">
                                {!current.merchants.length && (
                                    <p className="text-sm text-muted-foreground">
                                        No net spending.
                                    </p>
                                )}
                                {current.merchants.map((r) => (
                                    <div
                                        key={r.name}
                                        className="flex justify-between gap-3 py-2 text-sm"
                                    >
                                        <span className="break-all">
                                            {r.name}
                                        </span>
                                        <span className="tabular-nums">
                                            {money(r.value)}
                                        </span>
                                    </div>
                                ))}
                            </ListCard>
                        </div>
                        <div className="min-w-0 space-y-4">
                            {!year && (
                                <Heatmap data={current} accountId={accountId} />
                            )}
                            <Trends
                                data={data}
                                year={year}
                                accountId={accountId}
                            />
                            <ListCard title="Largest purchases">
                                {!current.largest.length && (
                                    <p className="text-sm text-muted-foreground">
                                        No purchases this period.
                                    </p>
                                )}
                                {current.largest.map((r) => (
                                    <Link
                                        key={r.id}
                                        href={
                                            '/transactions?' +
                                            new URLSearchParams({
                                                from: r.day,
                                                to: r.day,
                                                accountId,
                                                kind: 'expense',
                                            })
                                        }
                                        className="flex justify-between gap-3 py-2 text-sm hover:underline"
                                    >
                                        <span className="break-all">
                                            {r.payee ||
                                                r.category ||
                                                'Purchase'}
                                            <span className="block text-xs text-muted-foreground">
                                                {label(r.day)}
                                            </span>
                                        </span>
                                        <span>{money(r.net)}</span>
                                    </Link>
                                ))}
                            </ListCard>
                        </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                        Includes archived accounts and accounts hidden from
                        home. Refunds reduce expenses on the credit date.
                        Transfers, balance adjustments, savings and debt
                        principal are excluded.
                    </p>
                </>
            )}
        </div>
    )
}

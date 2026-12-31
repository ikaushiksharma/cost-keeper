import type { ReactNode } from 'react'

import { CategoryIcon } from '@/components/category-icon'
import { Meter } from '@/components/meter'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { monthEnd } from '@/lib/planning'
import { cn, money } from '@/lib/utils'
import { spentOn } from './budget-dialog'
import type { Plan } from './use-plan'

// How much of this month has gone, as a share.
export const monthElapsed = ({ now, month }: Plan) =>
    Number(now.slice(-2)) / Number(monthEnd(month).slice(-2))

// The month's limits with what was used: all spending first, then the fullest.
export function useLimits(data: Plan | undefined) {
    const categories = useGetCategories()
    return data?.limits
        .map((limit) => {
            const category = categories.data?.find(
                (c) => c.id === limit.categoryId
            )
            const used = spentOn(data, limit.categoryId)
            return {
                limit,
                category,
                used,
                ratio: used / limit.amount,
                name: limit.categoryId
                    ? (category?.name ?? 'Category')
                    : 'All spending',
            }
        })
        .sort(
            (a, b) =>
                Number(!!a.limit.categoryId) - Number(!!b.limit.categoryId) ||
                b.ratio - a.ratio
        )
}

export type LimitUse = NonNullable<ReturnType<typeof useLimits>>[number]

export function LimitRow({
    row: { limit, category, used, ratio, name },
    elapsed,
    children,
}: {
    row: LimitUse
    elapsed?: number
    children?: ReactNode
}) {
    const over = used > limit.amount
    const fast = !over && !!elapsed && ratio > elapsed + 0.03
    return (
        <li className="flex items-center gap-3 py-3.5 first:pt-0 last:pb-0">
            <CategoryIcon
                {...category}
                name={name}
                icon={limit.categoryId ? category?.icon || undefined : '💰'}
            />
            <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="text-sm font-medium [overflow-wrap:anywhere]">
                        {name}
                    </span>
                    <span className="font-mono text-sm tabular-nums">
                        {money(used)}{' '}
                        <span className="text-muted-foreground">
                            of {money(limit.amount)}
                        </span>
                    </span>
                </div>
                <Meter
                    label={`${name} budget used`}
                    ratio={ratio}
                    pace={elapsed}
                    fill={over ? 'bg-expense' : 'bg-foreground'}
                />
                <p
                    className={cn(
                        'flex justify-between gap-3 text-xs text-muted-foreground',
                        over && 'text-expense'
                    )}
                >
                    <span>
                        {over
                            ? `${money(used - limit.amount)} over`
                            : `${money(limit.amount - used)} left`}
                        {fast && ' · spending faster than planned'}
                    </span>
                    <span className="tabular-nums">
                        {Math.floor(ratio * 100)}% used
                    </span>
                </p>
            </div>
            {children}
        </li>
    )
}

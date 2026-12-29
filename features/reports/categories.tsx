import { ChartBar } from 'lucide-react'

import { CategoryIcon } from '@/components/category-icon'
import { EmptyState } from '@/components/empty-state'
import { ListCard } from '@/components/list-card'
import { Money } from '@/components/money'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { Change } from './change'
import type { Period } from './use-report'

export function CategoryComparison({
    current,
    prior,
    against,
}: {
    current: Period
    prior: Period
    against: string
}) {
    const categories = useGetCategories()
    const rows = [
        ...new Set([
            ...Object.keys(current.categories),
            ...Object.keys(prior.categories),
        ]),
    ]
        .map((name) => ({
            name,
            now: current.categories[name] || 0,
            before: prior.categories[name] || 0,
        }))
        .sort((a, b) => b.now - a.now || b.before - a.before)
    const longest = Math.max(1, ...rows.flatMap((r) => [r.now, r.before]))
    const width = (value: number) => `${(Math.max(0, value) / longest) * 100}%`

    return (
        <ListCard title="Where it went" className="h-full">
            {!rows.length ? (
                <EmptyState
                    icon={ChartBar}
                    title="No spending to compare"
                    description="Expenses in this period will be broken down by category here."
                />
            ) : (
                <>
                    <ul className="space-y-4">
                        {rows.map(({ name, now, before }) => (
                            <li key={name} className="flex items-center gap-3">
                                <CategoryIcon
                                    {...categories.data?.find(
                                        (c) => c.name === name
                                    )}
                                    name={name}
                                />
                                <div className="min-w-0 flex-1 space-y-1.5">
                                    <div className="flex items-baseline gap-3 text-sm">
                                        <span className="min-w-0 flex-1 truncate font-medium">
                                            {name}
                                        </span>
                                        <Money value={now} />
                                        <Change
                                            now={now}
                                            before={before}
                                            better="less"
                                            className="w-12 text-right"
                                        />
                                    </div>
                                    <div
                                        className="relative h-2 rounded-full bg-muted"
                                        title={`${name}: ${against} is marked by the line`}
                                    >
                                        <div
                                            className="h-full rounded-full bg-foreground transition-[width] duration-500 ease-out"
                                            style={{ width: width(now) }}
                                        />
                                        {before > 0 && (
                                            <span
                                                aria-hidden
                                                className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-chart-2 ring-2 ring-card"
                                                style={{ left: width(before) }}
                                            />
                                        )}
                                    </div>
                                    <span className="sr-only">
                                        <Money value={before} /> in {against}
                                    </span>
                                </div>
                            </li>
                        ))}
                    </ul>
                    <p className="mt-5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span
                            aria-hidden
                            className="h-3 w-0.5 rounded-full bg-chart-2"
                        />
                        Spent in {against}
                    </p>
                </>
            )}
        </ListCard>
    )
}

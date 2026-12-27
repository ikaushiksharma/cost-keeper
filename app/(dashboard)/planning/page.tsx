'use client'
import { LoadError } from '@/components/load-error'
import { ListCard, ListCardSkeleton } from '@/components/list-card'
import { Outlook, usePlan, money } from '@/features/planning/plan'
import { Budgets } from '@/features/planning/budgets'
import { Schedules } from '@/features/planning/schedules'

export default function Planning() {
    const query = usePlan()
    if (query.isError || query.isPaused)
        return <LoadError query={query} label="financial plan" />
    if (!query.data) return <ListCardSkeleton />
    const data = query.data
    const upcoming = data.plan.upcoming
    return (
        <div className="space-y-4">
            <Outlook data={data} />
            <div className="grid gap-4 lg:grid-cols-2 items-start">
                <div className="min-w-0 space-y-4">
                    <ListCard
                        title="Due through month end"
                        count={upcoming.length}
                    >
                        <div className="max-h-64 overflow-auto divide-y text-sm">
                            {!upcoming.length && (
                                <p className="text-muted-foreground">
                                    No pending payments or income this month.
                                </p>
                            )}
                            {upcoming.map((item) => (
                                <div
                                    key={item.id + item.day}
                                    className="flex gap-2 py-2"
                                >
                                    <span
                                        className={
                                            item.day <= data.now
                                                ? 'text-expense shrink-0'
                                                : 'text-muted-foreground shrink-0'
                                        }
                                    >
                                        {item.day}
                                        {item.day < data.now ? ' · Late' : ''}
                                    </span>
                                    <span className="min-w-0 truncate">
                                        {item.name}
                                    </span>
                                    <span className="ml-auto font-medium">
                                        {money(item.amount)}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </ListCard>
                    <Schedules data={data} />
                </div>
                <div className="min-w-0">
                    <Budgets current={data} />
                </div>
            </div>
        </div>
    )
}

'use client'

import { ListCardSkeleton } from '@/components/list-card'
import { LoadError } from '@/components/load-error'
import { Budgets } from '@/features/planning/budgets'
import { Outlook } from '@/features/planning/outlook'
import { Schedules } from '@/features/planning/schedules'
import { Upcoming } from '@/features/planning/upcoming'
import { usePlan } from '@/features/planning/use-plan'

export default function PlanningPage() {
    const query = usePlan()
    const failed = query.isError || query.isPaused
    if (!query.data)
        return failed ? (
            <LoadError query={query} label="financial plan" />
        ) : (
            <ListCardSkeleton />
        )
    return (
        <div className="grid items-start gap-4 lg:grid-cols-12">
            {failed && (
                <div className="lg:col-span-12">
                    <LoadError query={query} label="financial plan" />
                </div>
            )}
            <Outlook data={query.data} className="lg:col-span-7" />
            <Upcoming
                data={query.data}
                className="self-stretch lg:col-span-5"
            />
            <Budgets current={query.data} className="lg:col-span-7" />
            <Schedules data={query.data} className="lg:col-span-5" />
        </div>
    )
}

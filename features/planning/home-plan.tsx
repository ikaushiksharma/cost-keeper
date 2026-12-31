'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'

import { LoadError } from '@/components/load-error'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { monthEnd } from '@/lib/planning'
import { BudgetLeft } from './budget-left'
import { Outlook } from './outlook'
import { Upcoming } from './upcoming'
import { usePlan } from './use-plan'

export function HomePlan() {
    const params = useSearchParams()
    const query = usePlan({
        accountId: params.get('accountId') || '',
        home: '1',
    })
    // Limits count every account, and this page leaves some out.
    const all = usePlan()
    const { data } = query
    if (!data) {
        if (query.isError)
            return <LoadError query={query} label="monthly outlook" />
        return <Skeleton className="h-72 rounded-lg" />
    }

    // The outlook is about this month, so other periods leave it out.
    const from = params.get('from')
    const to = params.get('to')
    if (
        (from && from !== `${data.month}-01`) ||
        (to && ![data.now, monthEnd(data.month)].includes(to))
    )
        return null

    return (
        <>
            {all.data && !params.get('accountId') && (
                <BudgetLeft data={all.data} />
            )}
            <div className="grid gap-4 lg:grid-cols-12">
                <Outlook
                    data={{ ...data, limits: [] }}
                    className="lg:col-span-7"
                />
                <Upcoming
                    data={data}
                    limit={4}
                    className="lg:col-span-5"
                    actions={
                        <Button asChild size="sm" variant="outline">
                            <Link href="/planning">Open plan</Link>
                        </Button>
                    }
                />
            </div>
        </>
    )
}

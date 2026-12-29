import { format, getDay, parseISO } from 'date-fns'
import Link from 'next/link'

import { ListCard } from '@/components/list-card'
import { cn, compactMoney, money } from '@/lib/utils'
import { spendingSteps } from '@/lib/reports'
import type { Period } from './use-report'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
// One green, light to dark.
const TINTS = [
    'bg-brand/15',
    'bg-brand/35',
    'bg-brand/50',
    'bg-brand text-brand-foreground',
]

export function DailyHeatmap({
    period,
    accountId,
}: {
    period: Period
    accountId: string
}) {
    const level = spendingSteps(period.days.map((day) => day.spent))
    const offset = (getDay(parseISO(period.from)) + 6) % 7
    return (
        <ListCard title="Daily spending" className="h-full">
            <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
                {WEEKDAYS.map((day) => (
                    <span key={day} className="pb-1 text-muted-foreground">
                        {day}
                    </span>
                ))}
                {period.days.map(({ day, spent }, i) => {
                    const label = `${format(parseISO(day), 'd MMM yyyy')} · ${spent < 0 ? `${money(-spent)} refunded` : money(spent)}`
                    return (
                        <Link
                            key={day}
                            title={label}
                            style={
                                i ? undefined : { gridColumnStart: offset + 1 }
                            }
                            className={cn(
                                'grid h-11 place-content-center rounded-md ring-foreground transition-shadow hover:ring-2 focus-visible:outline-none focus-visible:ring-2 sm:h-14',
                                spent > 0
                                    ? TINTS[level(spent)]
                                    : 'text-muted-foreground',
                                spent < 0 && 'bg-chart-2/15',
                                spent === 0 && 'bg-muted/60'
                            )}
                            href={`/transactions?${new URLSearchParams({
                                from: day,
                                to: day,
                                kind: 'expense',
                                ...(accountId && { accountId }),
                            })}`}
                        >
                            <span className="font-medium">
                                {Number(day.slice(-2))}
                                <span className="sr-only">
                                    {format(parseISO(day), ' MMMM')}
                                </span>
                            </span>
                            {spent !== 0 && (
                                <span className="text-[11px] tabular-nums max-sm:sr-only">
                                    {compactMoney(spent)}
                                </span>
                            )}
                        </Link>
                    )
                })}
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                    <span className="mr-0.5">Less</span>
                    {TINTS.map((tint) => (
                        <span
                            key={tint}
                            className={cn('size-3 rounded-[3px]', tint)}
                        />
                    ))}
                    <span className="ml-0.5">More</span>
                </span>
                {period.days.some((day) => day.spent < 0) && (
                    <span className="flex items-center gap-1.5">
                        <span className="size-3 rounded-[3px] bg-chart-2/15" />
                        More refunded than spent
                    </span>
                )}
                <span className="ml-auto">Pick a day to see its entries</span>
            </div>
        </ListCard>
    )
}

'use client'

import { format, parseISO } from 'date-fns'
import { TrendingUp, TriangleAlert } from 'lucide-react'

import { Disclosure } from '@/components/disclosure'
import { Money, MoneyCounter } from '@/components/money'
import { Card } from '@/components/ui/card'
import { monthEnd } from '@/lib/planning'
import { cn, money } from '@/lib/utils'
import type { Plan } from './use-plan'

// Before the month's income is in, nothing is safe to spend. A minus there would
// read as a debt.
const safeToSpend = ({ income, available }: Plan['plan']) =>
    income > 0 ? available : 0

// Where this month's income goes, as one bar: gone, promised, and still yours.
function Split({ plan }: { plan: Plan['plan'] }) {
    const parts = [
        { label: 'Spent', value: plan.spent, fill: 'bg-foreground' },
        {
            label: 'Goals',
            value: plan.goals + plan.toSave,
            fill: 'bg-chart-4',
            note: plan.toSave > 0 && (
                <>
                    <Money value={plan.toSave} /> still to add
                </>
            ),
        },
        { label: 'Bills to come', value: plan.reserved, fill: 'bg-chart-3' },
        { label: 'Safe to spend', value: safeToSpend(plan), fill: 'bg-brand' },
    ]
    return (
        <div className="space-y-4">
            <div aria-hidden className="flex h-3 gap-0.5">
                {parts
                    .filter((part) => part.value > 0)
                    .map((part) => (
                        <span
                            key={part.label}
                            className={cn(
                                'min-w-1 rounded-[3px] transition-[flex-grow] duration-700 ease-out first:rounded-l-full last:rounded-r-full',
                                part.fill
                            )}
                            style={{ flexGrow: part.value, flexBasis: 0 }}
                        />
                    ))}
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                {parts.map((part) => (
                    <div key={part.label} className="min-w-0">
                        <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <span
                                aria-hidden
                                className={cn(
                                    'size-2 shrink-0 rounded-full',
                                    part.fill
                                )}
                            />
                            {part.label}
                        </dt>
                        <dd className="mt-1 text-sm font-medium">
                            <Money
                                value={part.value}
                                className={
                                    part.value < 0 ? 'text-expense' : undefined
                                }
                            />
                        </dd>
                        {part.note && (
                            <dd className="text-xs text-muted-foreground">
                                {part.note}
                            </dd>
                        )}
                    </div>
                ))}
            </dl>
        </div>
    )
}

function Forecast({ data }: { data: Plan }) {
    const { plan, limits, month } = data
    const budget = limits.find((limit) => !limit.categoryId)
    const over = budget ? plan.forecast - budget.amount : 0
    const Icon = over > 0 ? TriangleAlert : TrendingUp
    return (
        <p
            className={cn(
                'flex gap-2.5 rounded-md px-3 py-2.5 text-sm',
                over > 0 ? 'bg-expense/10 text-expense' : 'bg-muted'
            )}
        >
            <Icon className="mt-0.5 size-4 shrink-0" />
            <span>
                {over > 0 && budget
                    ? `On pace to exceed your ${money(budget.amount)} budget by ${money(over)}.`
                    : `On pace to spend ${money(plan.forecast)} by ${format(parseISO(monthEnd(month)), 'd MMMM')}${budget ? ', within your budget' : ''}.`}
            </span>
        </p>
    )
}

export function Outlook({
    data,
    className,
}: {
    data: Plan
    className?: string
}) {
    const { plan } = data
    return (
        <Card className={cn('space-y-5 p-5 lg:p-6', className)}>
            <div>
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <h2 className="text-sm font-medium text-muted-foreground">
                        Safe to spend this month
                    </h2>
                    <p className="text-xs text-muted-foreground">
                        {plan.days === 1 ? 'Last day' : `${plan.days} days`} of{' '}
                        {format(parseISO(data.now), 'MMMM')}
                        {plan.days === 1 ? '' : ' left'}
                    </p>
                </div>
                <div className="mt-3 text-4xl">
                    <MoneyCounter value={safeToSpend(plan)} />
                </div>
                <p className="mt-1.5 text-sm text-muted-foreground">
                    {plan.available > 0 ? (
                        <>
                            About{' '}
                            <Money
                                value={plan.daily}
                                className="font-medium text-foreground"
                            />{' '}
                            a day
                        </>
                    ) : plan.available < 0 ? (
                        plan.income > 0 ? (
                            'Spending, goals and bills come to more than this month’s income.'
                        ) : (
                            'No income recorded this month yet. Add it to see what is left.'
                        )
                    ) : (
                        'Record income to see what is left after your bills.'
                    )}
                </p>
            </div>
            <Split plan={plan} />
            {plan.forecast > 0 && <Forecast data={data} />}
            <Disclosure summary="How this is worked out">
                <p className="max-w-[70ch] text-muted-foreground">
                    Income received ({money(plan.income)}) less what you have
                    spent, this month’s share of what you are saving and paying
                    off, and what you still have to pay by month end, including
                    late bills. Income you expect but haven’t received isn’t
                    counted. The forecast adds those bills to your average daily
                    spending so far.
                </p>
            </Disclosure>
        </Card>
    )
}

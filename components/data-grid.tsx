'use client'

import { LoadError } from '@/components/load-error'
import { endOfMonth, format, getDaysInMonth, startOfMonth } from 'date-fns'
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import { useSearchParams } from 'next/navigation'

import { Meter } from '@/components/meter'
import { Money, MoneyCounter } from '@/components/money'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Change } from '@/features/reports/change'
import { useGetSummary } from '@/features/summary/api/use-get-summary'
import { cn, convertAmountToMilliunits, formatDateRange } from '@/lib/utils'

export const DataGrid = () => {
    const summary = useGetSummary()
    const { data, isLoading } = summary
    const searchParams = useSearchParams()
    const to = searchParams.get('to') || undefined
    const from = searchParams.get('from') || undefined
    const dateRangeLabel = formatDateRange({ to, from })

    const today = new Date()
    const todayKey = format(today, 'yyyy-MM-dd')
    const showMonth =
        (!from || from === format(startOfMonth(today), 'yyyy-MM-dd')) &&
        (!to ||
            to === todayKey ||
            to === format(endOfMonth(today), 'yyyy-MM-dd'))
    const monthDays = getDaysInMonth(today)
    const elapsedDays = today.getDate() - 1
    const daysLeft = monthDays - elapsedDays

    if ((summary.isError || summary.isPaused) && !summary.data)
        return <LoadError label="your financial summary" query={summary} />
    if (isLoading) return <DataGridLoading />

    const income = data?.incomeAmount ?? 0
    const expenses = -(data?.expensesAmount ?? 0)
    const remaining = data?.remainingAmount ?? 0
    const spentPct = income > 0 ? Math.round((expenses / income) * 100) : 0

    return (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-12">
            {(summary.isError || summary.isPaused) && (
                <div className="col-span-2 lg:col-span-12">
                    <LoadError label="your financial summary" query={summary} />
                </div>
            )}
            <Card className="relative overflow-hidden p-5 col-span-2 lg:col-span-6 lg:p-6">
                <div className="flex items-center justify-between gap-4">
                    <p className="text-sm font-medium text-muted-foreground">
                        Income less expenses
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                        {dateRangeLabel}
                    </p>
                </div>

                <div className="mt-3 text-4xl lg:text-[44px]">
                    <MoneyCounter
                        value={convertAmountToMilliunits(remaining)}
                    />
                </div>

                <div className="mt-6 space-y-2">
                    <Meter
                        label="Share of income spent"
                        ratio={income > 0 ? expenses / income : 0}
                        pace={showMonth ? elapsedDays / monthDays : null}
                        fill={spentPct >= 100 ? 'bg-expense' : 'bg-foreground'}
                    />
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <p className="text-sm text-muted-foreground">
                            {income > 0 ? (
                                <>
                                    <span className="font-medium text-foreground tabular-nums">
                                        {spentPct}%
                                    </span>{' '}
                                    of income spent
                                    {spentPct > 100 && ', you are over budget'}
                                </>
                            ) : expenses > 0 ? (
                                'No income recorded for this period yet.'
                            ) : (
                                'Nothing recorded for this period yet.'
                            )}
                        </p>
                        {showMonth && (
                            <p className="flex items-center gap-1.5 text-xs font-medium text-brand tabular-nums">
                                <span
                                    aria-hidden="true"
                                    className="h-3 w-0.5 rounded-full bg-brand"
                                />
                                Today · {daysLeft}{' '}
                                {daysLeft === 1 ? 'day' : 'days'} left in{' '}
                                {format(today, 'MMMM')}
                            </p>
                        )}
                    </div>
                </div>
            </Card>

            <StatCard
                label="Income"
                value={income}
                before={data?.previous.income ?? 0}
                icon={ArrowDownLeft}
                tone="income"
            />
            <StatCard
                label="Expenses"
                value={expenses}
                before={data?.previous.expenses ?? 0}
                icon={ArrowUpRight}
                tone="expense"
            />
        </div>
    )
}

type StatCardProps = {
    label: string
    // Rupees, like the rest of the summary; `before` is in milliunits.
    value: number
    before: number
    icon: typeof ArrowUpRight
    tone: 'income' | 'expense'
}

const StatCard = ({
    label,
    value,
    before,
    icon: Icon,
    tone,
}: StatCardProps) => (
    <Card className="flex min-w-0 flex-col justify-between gap-4 p-4 sm:p-5 lg:col-span-3 lg:gap-6 lg:p-6">
        <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-muted-foreground">{label}</p>
            <span
                className={cn(
                    'flex size-8 items-center justify-center rounded-full',
                    tone === 'income'
                        ? 'bg-income/10 text-income'
                        : 'bg-expense/10 text-expense'
                )}
            >
                <Icon className="size-4" />
            </span>
        </div>
        <div className="space-y-2">
            <div className="text-lg sm:text-2xl">
                <MoneyCounter value={convertAmountToMilliunits(value)} />
            </div>
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                {before > 0 ? (
                    <>
                        <Change
                            now={convertAmountToMilliunits(value)}
                            before={before}
                            better={tone === 'income' ? 'more' : 'less'}
                        />
                        <span>
                            from <Money value={before} /> the period before
                        </span>
                    </>
                ) : (
                    'Nothing in the period before'
                )}
            </p>
        </div>
    </Card>
)

export const DataGridLoading = () => (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-12">
        <Card className="space-y-4 p-5 col-span-2 lg:col-span-6 lg:p-6">
            <div className="flex justify-between">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-28" />
            </div>
            <Skeleton className="h-11 w-56" />
            <Skeleton className="h-2 w-full rounded-full" />
            <Skeleton className="h-4 w-40" />
        </Card>
        {[0, 1].map((i) => (
            <Card key={i} className="space-y-8 p-5 lg:col-span-3 lg:p-6">
                <div className="flex justify-between">
                    <Skeleton className="h-4 w-16" />
                    <Skeleton className="size-8 rounded-full" />
                </div>
                <Skeleton className="h-7 w-36" />
            </Card>
        ))}
    </div>
)

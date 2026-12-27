import { format, parseISO } from 'date-fns'
import { Plus, TrendingUp } from 'lucide-react'
import { useSearchParams, useRouter } from 'next/navigation'
import { useState } from 'react'
import {
    Area,
    Bar,
    CartesianGrid,
    ComposedChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useNewTransaction } from '@/features/transactions/hooks/use-new-transaction'
import { formatCurrency } from '@/lib/utils'
import { CustomTooltip } from './custom-tooltip'
import { EmptyState } from './empty-state'
import { Segmented } from './segmented'

type Day = { date: string; income: number; expenses: number }
type View = 'daily' | 'total' | 'flow'

const views = [
    { value: 'daily' as const, label: 'Daily' },
    { value: 'total' as const, label: 'Running total' },
    { value: 'flow' as const, label: 'Cash flow' },
]
const compact = new Intl.NumberFormat('en-IN', {
    notation: 'compact',
    maximumFractionDigits: 1,
})
const shortDate = (date: string) => format(parseISO(date), 'd MMM')

export const Chart = ({ data = [] }: { data?: Day[] }) => {
    const params = useSearchParams()
    const router = useRouter()
    const [view, setView] = useState<View>('daily')
    const newTransaction = useNewTransaction()
    const flow = view === 'flow'
    const series = flow ? ['income', 'expenses'] : ['expenses']
    let total = 0
    const points = data.map((day) => {
        total += day.expenses
        return view === 'total' ? { ...day, expenses: total } : day
    })
    const peak = data.reduce<Day | undefined>(
        (best, day) => (!best || day.expenses > best.expenses ? day : best),
        undefined
    )

    return (
        <Card className="h-full">
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 p-4 sm:p-6">
                <CardTitle>{flow ? 'Cash flow' : 'Spending'}</CardTitle>
                <Segmented
                    label="Spending view"
                    value={view}
                    onChange={setView}
                    options={views}
                />
            </CardHeader>
            <CardContent className="px-4 pb-4 sm:px-6 sm:pb-6">
                {!peak ? (
                    <EmptyState
                        icon={TrendingUp}
                        title="No activity in this period"
                        description="Add a transaction or pick a wider date range to see your cash flow."
                        className="min-h-72 px-0"
                        action={
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={newTransaction.onOpen}
                            >
                                <Plus className="size-4" /> Add transaction
                            </Button>
                        }
                    />
                ) : (
                    <div className="space-y-5">
                        {flow ? (
                            <div className="flex gap-3 text-xs text-muted-foreground">
                                <span className="inline-flex items-center gap-1.5">
                                    <span className="size-2 rounded-full bg-income" />
                                    Income
                                </span>
                                <span className="inline-flex items-center gap-1.5">
                                    <span className="size-2 rounded-full bg-expense" />
                                    Expenses
                                </span>
                            </div>
                        ) : (
                            <dl className="flex flex-wrap gap-x-8 gap-y-3 text-xs text-muted-foreground">
                                <div>
                                    <dt>
                                        {view === 'total'
                                            ? 'Total spent'
                                            : 'Daily average'}
                                    </dt>
                                    <dd className="mt-1 font-mono text-base font-semibold text-foreground">
                                        {formatCurrency(
                                            view === 'total'
                                                ? total
                                                : total / data.length
                                        )}
                                    </dd>
                                </div>
                                {peak.expenses > 0 && (
                                    <div>
                                        <dt>
                                            Highest day · {shortDate(peak.date)}
                                        </dt>
                                        <dd className="mt-1 font-mono text-base font-semibold text-foreground">
                                            {formatCurrency(peak.expenses)}
                                        </dd>
                                    </div>
                                )}
                            </dl>
                        )}
                        <ResponsiveContainer
                            width="100%"
                            height={244}
                            minWidth={0}
                        >
                            <ComposedChart
                                accessibilityLayer
                                data={points}
                                className="cursor-pointer"
                                onClick={(state) => {
                                    const date =
                                        points[Number(state.activeTooltipIndex)]
                                            ?.date
                                    if (date)
                                        router.push(
                                            '/transactions?' +
                                                new URLSearchParams({
                                                    ...Object.fromEntries(
                                                        params
                                                    ),
                                                    home: '1',
                                                    from: date,
                                                    to: date,
                                                    ...(flow
                                                        ? {}
                                                        : { kind: 'expense' }),
                                                })
                                        )
                                }}
                                margin={{
                                    top: 8,
                                    right: 8,
                                    bottom: 4,
                                    left: 0,
                                }}
                            >
                                <CartesianGrid
                                    stroke="hsl(var(--border))"
                                    strokeDasharray="3 3"
                                    vertical={false}
                                />
                                <XAxis
                                    dataKey="date"
                                    tickFormatter={shortDate}
                                    tickLine={false}
                                    axisLine={false}
                                    fontSize={11}
                                    tickMargin={10}
                                    minTickGap={16}
                                    stroke="hsl(var(--muted-foreground))"
                                />
                                <YAxis
                                    tickFormatter={(value) =>
                                        `₹${compact.format(value)}`
                                    }
                                    width={54}
                                    tickLine={false}
                                    axisLine={false}
                                    fontSize={11}
                                    stroke="hsl(var(--muted-foreground))"
                                />
                                <Tooltip
                                    cursor={{
                                        fill: 'hsl(var(--muted))',
                                        stroke: 'hsl(var(--border))',
                                    }}
                                    content={({ active, payload }) => (
                                        <CustomTooltip
                                            active={active}
                                            payload={payload}
                                            cumulative={view === 'total'}
                                        />
                                    )}
                                />
                                {series.map((key) => {
                                    const color = flow
                                        ? key === 'income'
                                            ? 'hsl(var(--income))'
                                            : 'hsl(var(--expense))'
                                        : 'hsl(var(--brand))'
                                    const props = {
                                        dataKey: key,
                                        isAnimationActive: false,
                                    }
                                    if (view === 'daily')
                                        return (
                                            <Bar
                                                key={key}
                                                {...props}
                                                maxBarSize={36}
                                                radius={[3, 3, 0, 0]}
                                                fill={color}
                                            />
                                        )
                                    return (
                                        <Area
                                            key={key}
                                            {...props}
                                            stroke={color}
                                            strokeWidth={2}
                                            dot={points.length === 1}
                                            type={flow ? 'linear' : 'stepAfter'}
                                            fill={color}
                                            fillOpacity={0.1}
                                        />
                                    )
                                })}
                            </ComposedChart>
                        </ResponsiveContainer>
                    </div>
                )}
            </CardContent>
        </Card>
    )
}

export const ChartLoading = () => (
    <Card className="space-y-5 p-6">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-[244px] w-full" />
    </Card>
)

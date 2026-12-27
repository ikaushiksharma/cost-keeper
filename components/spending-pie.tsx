import {
    BarChartHorizontal,
    PieChart as PieIcon,
    Radar as RadarIcon,
    Shapes,
    Target,
} from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import {
    Pie,
    PieChart,
    PolarAngleAxis,
    PolarGrid,
    Radar,
    RadarChart,
    RadialBar,
    RadialBarChart,
    ResponsiveContainer,
} from 'recharts'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { formatCurrency, formatPercentage } from '@/lib/utils'
import { EmptyState } from './empty-state'
import { Segmented } from './segmented'

type Category = {
    id?: string | null
    icon?: string | null
    color?: string | null
    name: string
    value: number
}
type ChartType = 'ranked' | 'pie' | 'radar' | 'radial'

const chartOptions = [
    {
        value: 'ranked' as const,
        label: 'Ranked categories',
        icon: BarChartHorizontal,
    },
    { value: 'pie' as const, label: 'Donut chart', icon: PieIcon },
    { value: 'radar' as const, label: 'Radar chart', icon: RadarIcon },
    { value: 'radial' as const, label: 'Radial chart', icon: Target },
]

export const SpendingPie = ({ data = [] }: { data?: Category[] }) => {
    const params = useSearchParams()
    const [chartType, setChartType] = useState<ChartType>('ranked')
    const [expanded, setExpanded] = useState(false)
    const total = data.reduce((sum, item) => sum + item.value, 0)
    const ranked = chartType === 'ranked'
    const grouped = data.length > 5 && !(ranked && expanded)
    const rows: Category[] = grouped
        ? [
              ...data.slice(0, 4),
              {
                  name: 'Other categories',
                  value: data
                      .slice(4)
                      .reduce((sum, item) => sum + item.value, 0),
              },
          ]
        : data
    const slices = rows.map((item, index) => ({
        ...item,
        rank: index + 1,
        fill: item.color || `hsl(var(--chart-${(index % 5) + 1}))`,
    }))

    return (
        <Card className="h-full">
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 p-4 sm:p-6">
                <CardTitle>Spending by category</CardTitle>
                <Segmented
                    label="Category chart type"
                    value={chartType}
                    onChange={setChartType}
                    options={chartOptions}
                    iconOnly
                />
            </CardHeader>
            <CardContent className="space-y-4 px-4 pb-4 sm:px-6 sm:pb-6">
                {total === 0 ? (
                    <EmptyState
                        icon={Shapes}
                        title="No spending yet"
                        description="Expenses in this period will show up here."
                        className="min-h-72 px-0"
                    />
                ) : (
                    <>
                        {!ranked && (
                            <ResponsiveContainer
                                width="100%"
                                height={170}
                                minWidth={0}
                            >
                                {chartType === 'pie' ? (
                                    <PieChart>
                                        <Pie
                                            data={slices}
                                            dataKey="value"
                                            innerRadius="64%"
                                            outerRadius="98%"
                                            stroke="hsl(var(--card))"
                                            isAnimationActive={false}
                                        />
                                    </PieChart>
                                ) : chartType === 'radar' ? (
                                    <RadarChart data={slices} outerRadius="75%">
                                        <PolarGrid stroke="hsl(var(--border))" />
                                        <PolarAngleAxis
                                            dataKey="rank"
                                            tick={{
                                                fill: 'hsl(var(--muted-foreground))',
                                                fontSize: 12,
                                            }}
                                        />
                                        <Radar
                                            dataKey="value"
                                            dot
                                            stroke="hsl(var(--brand))"
                                            fill="hsl(var(--brand))"
                                            fillOpacity={0.2}
                                            isAnimationActive={false}
                                        />
                                    </RadarChart>
                                ) : (
                                    <RadialBarChart
                                        data={slices}
                                        innerRadius="25%"
                                        outerRadius="100%"
                                        startAngle={90}
                                        endAngle={-270}
                                    >
                                        <PolarAngleAxis
                                            type="number"
                                            domain={[0, total]}
                                            tick={false}
                                        />
                                        <RadialBar
                                            dataKey="value"
                                            background={{
                                                fill: 'hsl(var(--muted))',
                                            }}
                                            isAnimationActive={false}
                                        />
                                    </RadialBarChart>
                                )}
                            </ResponsiveContainer>
                        )}
                        <ol className={ranked ? 'space-y-5' : 'space-y-2'}>
                            {slices.map(
                                ({ id, icon, name, value, fill, rank }) => {
                                    const share = (value / total) * 100
                                    return (
                                        <li key={rank} className="space-y-2">
                                            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-sm">
                                                <span className="flex min-w-0 items-baseline gap-2 font-medium">
                                                    {chartType === 'radar' ? (
                                                        <span className="text-xs text-muted-foreground">
                                                            {rank}
                                                        </span>
                                                    ) : (
                                                        !ranked && (
                                                            <span
                                                                aria-hidden
                                                                className="size-2 shrink-0 rounded-full"
                                                                style={{
                                                                    backgroundColor:
                                                                        fill,
                                                                }}
                                                            />
                                                        )
                                                    )}
                                                    <span className="[overflow-wrap:anywhere]">
                                                        {id === undefined ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setExpanded(
                                                                        true
                                                                    )
                                                                    setChartType(
                                                                        'ranked'
                                                                    )
                                                                }}
                                                            >
                                                                {name} →
                                                            </button>
                                                        ) : (
                                                            <Link
                                                                className="hover:underline"
                                                                href={
                                                                    '/transactions?' +
                                                                    new URLSearchParams(
                                                                        {
                                                                            ...Object.fromEntries(
                                                                                params
                                                                            ),
                                                                            home: '1',
                                                                            kind: 'expense',
                                                                            categories:
                                                                                id ||
                                                                                'none',
                                                                        }
                                                                    )
                                                                }
                                                            >
                                                                {icon} {name} →
                                                            </Link>
                                                        )}
                                                    </span>
                                                </span>
                                                <span className="ml-auto flex items-baseline gap-2 tabular-nums">
                                                    <span className="font-mono">
                                                        {formatCurrency(value)}
                                                    </span>
                                                    <span className="w-9 text-right text-xs text-muted-foreground">
                                                        {share < 1
                                                            ? '<1%'
                                                            : formatPercentage(
                                                                  share
                                                              )}
                                                    </span>
                                                </span>
                                            </div>
                                            {ranked && (
                                                <div
                                                    className="h-2 rounded-full bg-muted"
                                                    aria-hidden
                                                >
                                                    <div
                                                        className="h-full rounded-full"
                                                        style={{
                                                            width: `${share}%`,
                                                            backgroundColor:
                                                                fill,
                                                        }}
                                                    />
                                                </div>
                                            )}
                                        </li>
                                    )
                                }
                            )}
                        </ol>
                        {data.length > 5 && (
                            <Button
                                variant="ghost"
                                size="sm"
                                className="w-full"
                                aria-expanded={ranked && expanded}
                                onClick={() => {
                                    setExpanded(!ranked || !expanded)
                                    setChartType('ranked')
                                }}
                            >
                                {ranked && expanded
                                    ? 'Show fewer categories'
                                    : `Show all ${data.length} categories`}
                            </Button>
                        )}
                    </>
                )}
            </CardContent>
        </Card>
    )
}

export const SpendingPieLoading = () => (
    <Card className="space-y-5 p-6">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-64 w-full" />
    </Card>
)

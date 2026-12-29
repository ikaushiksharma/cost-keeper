'use client'

import { format, parseISO } from 'date-fns'
import Link from 'next/link'
import { useState } from 'react'

import { ListCard } from '@/components/list-card'
import { Money } from '@/components/money'
import { Segmented } from '@/components/segmented'
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from '@/components/ui/tooltip'
import { monthEnd } from '@/lib/planning'
import { niceScale } from '@/lib/reports'
import { cn, compactMoney, money } from '@/lib/utils'
import type { Report } from './use-report'

const lengths = [
    { value: '3', label: '3 months' },
    { value: '6', label: '6 months' },
    { value: '12', label: '1 year' },
]
const series = [
    { key: 'income', label: 'Income', fill: 'bg-brand' },
    { key: 'spent', label: 'Expenses', fill: 'bg-foreground' },
] as const

export function Trends({
    data,
    year,
    accountId,
    className,
}: {
    data: Report
    year: boolean
    accountId: string
    className?: string
}) {
    const [length, setLength] = useState('6')
    const rows = year ? data.trends : data.trends.slice(-Number(length))
    const ticks = niceScale(
        Math.max(...rows.flatMap((row) => [row.income, row.spent]))
    )
    const top = ticks[ticks.length - 1]
    // The card beside it is taller in the yearly report.
    const height = year ? 'h-52 lg:h-80' : 'h-52'

    return (
        <ListCard
            title={year ? 'Month by month' : 'Income and expenses'}
            className={className}
            actions={
                !year && (
                    <Segmented
                        label="Months shown"
                        value={length}
                        onChange={setLength}
                        options={lengths}
                    />
                )
            }
        >
            <div className="mb-4 flex gap-4 text-xs text-muted-foreground">
                {series.map(({ key, label, fill }) => (
                    <span key={key} className="flex items-center gap-1.5">
                        <span className={cn('size-2 rounded-full', fill)} />
                        {label}
                    </span>
                ))}
            </div>
            <div className="flex gap-3">
                <div
                    aria-hidden
                    className={cn(
                        'flex flex-col-reverse justify-between text-right text-[11px] leading-none text-muted-foreground',
                        height
                    )}
                >
                    {ticks.map((tick) => (
                        <span key={tick} className="-my-[5px]">
                            {compactMoney(tick)}
                        </span>
                    ))}
                </div>
                <div className="relative min-w-0 flex-1">
                    <div
                        aria-hidden
                        className={cn(
                            'absolute inset-x-0 top-0 flex flex-col justify-between',
                            height
                        )}
                    >
                        {ticks.map((tick) => (
                            <span key={tick} className="border-t" />
                        ))}
                    </div>
                    <TooltipProvider delayDuration={0}>
                        <div className="relative flex">
                            {rows.map((row) => {
                                const start = parseISO(`${row.month}-01`)
                                const now = data.today.slice(0, 7)
                                return (
                                    <Tooltip key={row.month}>
                                        <TooltipTrigger asChild>
                                            <Link
                                                aria-label={`${format(start, 'MMM yyyy')}: income ${money(row.income)}, expenses ${money(row.spent)}`}
                                                href={`/transactions?${new URLSearchParams(
                                                    {
                                                        from: `${row.month}-01`,
                                                        to:
                                                            row.month === now
                                                                ? data.today
                                                                : monthEnd(
                                                                      row.month
                                                                  ),
                                                        kind: 'flow',
                                                        ...(accountId && {
                                                            accountId,
                                                        }),
                                                    }
                                                )}`}
                                                className="group min-w-0 flex-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                            >
                                                <span
                                                    className={cn(
                                                        'flex items-end justify-center gap-0.5 rounded-t-md px-0.5 transition-colors group-hover:bg-muted/60',
                                                        height
                                                    )}
                                                >
                                                    {series.map(
                                                        ({ key, fill }) => (
                                                            <span
                                                                key={key}
                                                                className={cn(
                                                                    'w-full max-w-5 rounded-t-[4px] transition-[height] duration-500 ease-out',
                                                                    fill
                                                                )}
                                                                style={{
                                                                    height: `${(Math.max(0, row[key]) / top) * 100}%`,
                                                                }}
                                                            />
                                                        )
                                                    )}
                                                </span>
                                                <span
                                                    className={cn(
                                                        'block pt-2 text-center text-[11px]',
                                                        row.month === data.month
                                                            ? 'font-medium'
                                                            : 'text-muted-foreground'
                                                    )}
                                                >
                                                    {format(start, 'MMM')}
                                                </span>
                                            </Link>
                                        </TooltipTrigger>
                                        <TooltipContent className="space-y-1 p-3 text-xs">
                                            <p className="font-medium">
                                                {format(start, 'MMMM yyyy')}
                                            </p>
                                            {[
                                                ...series,
                                                {
                                                    key: 'net' as const,
                                                    label: 'Kept',
                                                    fill: '',
                                                },
                                            ].map(({ key, label, fill }) => (
                                                <p
                                                    key={key}
                                                    className="flex items-center gap-2"
                                                >
                                                    <span
                                                        className={cn(
                                                            'size-2 rounded-full',
                                                            fill
                                                        )}
                                                    />
                                                    <span className="mr-auto pr-4 text-muted-foreground">
                                                        {label}
                                                    </span>
                                                    <Money
                                                        value={
                                                            key === 'net'
                                                                ? row.income -
                                                                  row.spent
                                                                : row[key]
                                                        }
                                                    />
                                                </p>
                                            ))}
                                        </TooltipContent>
                                    </Tooltip>
                                )
                            })}
                        </div>
                    </TooltipProvider>
                </div>
            </div>
        </ListCard>
    )
}

'use client'

import { addMonths, format, parseISO } from 'date-fns'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { type ReactNode, useState } from 'react'

import { Button } from '@/components/ui/button'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'

const MONTHS = Array.from({ length: 12 }, (_, i) => ({
    key: String(i + 1).padStart(2, '0'),
    name: format(new Date(2000, i, 1), 'MMM'),
}))

type StepperProps = {
    unit: string
    onPrevious?: () => void
    onNext?: () => void
    children: ReactNode
    className?: string
}

const Stepper = ({
    unit,
    onPrevious,
    onNext,
    children,
    className,
}: StepperProps) => (
    <div className={cn('flex items-center justify-between', className)}>
        <Button
            type="button"
            variant="ghost"
            className="size-9 shrink-0 p-0"
            aria-label={`Previous ${unit}`}
            disabled={!onPrevious}
            onClick={onPrevious}
        >
            <ChevronLeft className="size-4" />
        </Button>
        {children}
        <Button
            type="button"
            variant="ghost"
            className="size-9 shrink-0 p-0"
            aria-label={`Next ${unit}`}
            disabled={!onNext}
            onClick={onNext}
        >
            <ChevronRight className="size-4" />
        </Button>
    </div>
)

type PeriodProps = {
    label: string
    value: string
    onChange: (value: string) => void
    min?: string
    max?: string
    className?: string
}

const shell = 'rounded-md border border-input bg-card sm:w-52'

// `value`, `min` and `max` are 'yyyy-MM'.
export const MonthPicker = ({
    label,
    value,
    onChange,
    min = '2000-01',
    max = '2099-12',
    className,
}: PeriodProps) => {
    const [open, setOpen] = useState(false)
    const [year, setYear] = useState(Number(value.slice(0, 4)))
    const step = (by: number) =>
        format(addMonths(parseISO(`${value}-01`), by), 'yyyy-MM')
    const move = (by: number) => {
        const next = step(by)
        return next >= min && next <= max ? () => onChange(next) : undefined
    }

    return (
        <Stepper
            unit="month"
            className={cn(shell, className)}
            onPrevious={move(-1)}
            onNext={move(1)}
        >
            <Popover
                open={open}
                onOpenChange={(next) => {
                    setYear(Number(value.slice(0, 4)))
                    setOpen(next)
                }}
            >
                <PopoverTrigger asChild>
                    <button
                        type="button"
                        aria-label={`${label}: ${format(parseISO(`${value}-01`), 'MMMM yyyy')}`}
                        className="h-9 flex-1 rounded-sm text-sm font-medium tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        {format(parseISO(`${value}-01`), 'MMMM yyyy')}
                    </button>
                </PopoverTrigger>
                <PopoverContent aria-label={label} className="w-64 p-2">
                    <Stepper
                        unit="year"
                        onPrevious={
                            `${year - 1}-12` >= min
                                ? () => setYear(year - 1)
                                : undefined
                        }
                        onNext={
                            `${year + 1}-01` <= max
                                ? () => setYear(year + 1)
                                : undefined
                        }
                    >
                        <span className="text-sm font-medium tabular-nums">
                            {year}
                        </span>
                    </Stepper>
                    <div className="mt-1 grid grid-cols-3 gap-1">
                        {MONTHS.map(({ key, name }) => {
                            const month = `${year}-${key}`
                            const active = month === value
                            return (
                                <Button
                                    key={key}
                                    type="button"
                                    size="sm"
                                    variant={active ? 'default' : 'ghost'}
                                    aria-pressed={active}
                                    disabled={month < min || month > max}
                                    onClick={() => {
                                        onChange(month)
                                        setOpen(false)
                                    }}
                                >
                                    {name}
                                </Button>
                            )
                        })}
                    </div>
                </PopoverContent>
            </Popover>
        </Stepper>
    )
}

export const YearPicker = ({
    label,
    value,
    onChange,
    min = '2000',
    max = '2099',
}: PeriodProps) => {
    const move = (by: number) => {
        const next = String(Number(value) + by)
        return next >= min && next <= max ? () => onChange(next) : undefined
    }
    return (
        <Stepper
            unit="year"
            className={shell}
            onPrevious={move(-1)}
            onNext={move(1)}
        >
            <output
                aria-label={label}
                className="text-sm font-medium tabular-nums"
            >
                {value}
            </output>
        </Stepper>
    )
}

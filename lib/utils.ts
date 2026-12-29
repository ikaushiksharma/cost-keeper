import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { eachDayOfInterval, format, startOfMonth } from 'date-fns'
export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs))
}
export function convertAmountFromMilliunits(amount: number) {
    return amount / 1000
}

export function convertAmountToMilliunits(amount: number) {
    return Math.sign(amount) * Math.round(Math.abs(amount) * 1000)
}

export function formatCurrency(value: number) {
    return Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: 2,
    }).format(value)
}

// Amounts are stored in milliunits (₹1 = 1000).
export const money = (milliunits: number) => formatCurrency(milliunits / 1000)

export const compactMoney = (milliunits: number) =>
    Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        notation: 'compact',
        maximumFractionDigits: 1,
    }).format(milliunits / 1000)

export function fillMissingDays(
    activeDays: {
        date: string
        income: number
        expenses: number
    }[],
    startDate: Date,
    endDate: Date
) {
    if (activeDays.length === 0) return []

    const byDate = new Map(activeDays.map((day) => [day.date, day]))
    return eachDayOfInterval({ start: startDate, end: endDate }).map((day) => {
        const date = format(day, 'yyyy-MM-dd')
        return byDate.get(date) ?? { date, income: 0, expenses: 0 }
    })
}

type Period = {
    from: string | Date | undefined
    to: string | Date | undefined
}

export function formatDateRange(period?: Period) {
    const defaultTo = new Date()
    const defaultFrom = startOfMonth(defaultTo)

    if (!period?.from) {
        return `${format(defaultFrom, 'd MMM')} - ${format(defaultTo, 'd MMM yyyy')}`
    }

    if (period?.to) {
        return `${format(period.from, 'd MMM')} - ${format(period.to, 'd MMM yyyy')}`
    }

    return format(period.from, 'd MMM yyyy')
}

export function formatPercentage(
    value: number,
    options: { addPrefix?: boolean } = { addPrefix: false }
) {
    const result = new Intl.NumberFormat('en-IN', {
        style: 'percent',
    }).format(value / 100)

    if (options.addPrefix && value > 0) return `+${result}`

    return result
}

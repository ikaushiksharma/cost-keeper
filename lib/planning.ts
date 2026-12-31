import {
    addDays,
    addMonths,
    format,
    parseISO,
    getDaysInMonth,
    endOfMonth,
} from 'date-fns'
import type { schedules } from '@/db/schema'
import { bucketOf, plannedIn } from './goal-stats'

export type Schedule = typeof schedules.$inferSelect
const iso = (date: Date) => format(date, 'yyyy-MM-dd')
export const monthEnd = (month: string) =>
    iso(endOfMonth(parseISO(`${month}-01`)))

// Keep the original day through short months, including leap years.
export function nextDue(
    s: Pick<Schedule, 'unit' | 'frequency' | 'anchor'>,
    day: string
) {
    const date = parseISO(day)
    if (s.unit === 'day' || s.unit === 'week')
        return iso(addDays(date, s.frequency * (s.unit === 'week' ? 7 : 1)))
    const next = addMonths(date, s.frequency * (s.unit === 'year' ? 12 : 1))
    next.setDate(Math.min(s.anchor, getDaysInMonth(next)))
    return iso(next)
}

export function occurrences(s: Schedule, through: string) {
    const dates: string[] = []
    if (!s.paused) {
        for (
            let day = s.due;
            day <= through && (!s.until || day <= s.until);
            day = nextDue(s, day)
        )
            dates.push(day)
    }
    return dates
}

// A period of a goal you save or pay toward, with what went in before this
// month and during it.
export type GoalShare = {
    startsOn: string
    endsOn: string
    targetAmount: number
    carryIn: number
    before: number
    during: number
}

// What this month's share of those goals still needs, in whole rupees. The
// share is the one Goals calls "Planned this month", or less when less is left.
export function stillToSave(shares: GoalShare[], month: string) {
    const bucket = bucketOf(parseISO(`${month}-01`), 'month')
    return shares.reduce((total, share) => {
        const { targetAmount, carryIn, before, during } = share
        const period = {
            startsOn: parseISO(share.startsOn),
            endsOn: parseISO(share.endsOn),
            targetAmount,
        }
        const left = Math.max(0, targetAmount + carryIn - before)
        const planned = Math.min(plannedIn([period], bucket), left)
        return total + Math.round(Math.max(0, planned - during) / 1000) * 1000
    }, 0)
}

type Activity = {
    day: string
    amount: number
    categoryId: string | null
    goalId: string | null
    isExpense?: boolean
    source: string
}
export function calculatePlan(
    rows: Activity[],
    rules: Schedule[],
    today: string,
    toSave = 0
) {
    const end = monthEnd(today.slice(0, 7))
    const elapsed = Number(today.slice(-2))
    const days = Number(end.slice(-2)) - elapsed + 1
    let income = 0,
        spent = 0,
        goals = 0,
        reserved = 0,
        recurring = 0
    const byCategory: Record<string, number> = Object.create(null)
    for (const row of rows) {
        if (row.day > today) {
            if (row.amount < 0) reserved -= row.amount
        } else if (row.goalId) goals -= row.amount
        else if (row.amount > 0 && !row.isExpense) income += row.amount
        else {
            spent -= row.amount
            if (row.source === 'recurring') recurring -= row.amount
            if (row.categoryId)
                byCategory[row.categoryId] =
                    (byCategory[row.categoryId] || 0) - row.amount
        }
    }
    const upcoming = rules
        .flatMap((rule) =>
            occurrences(rule, end).map((day) => ({
                day,
                id: rule.id,
                name: rule.name,
                amount: rule.amount,
            }))
        )
        .sort((a, b) => a.day.localeCompare(b.day))
    for (const item of upcoming) if (item.amount < 0) reserved -= item.amount
    const available = income - spent - goals - toSave - reserved
    const forecast =
        spent +
        reserved +
        Math.round((Math.max(0, spent - recurring) * (days - 1)) / elapsed)
    return {
        income,
        spent,
        goals,
        toSave,
        reserved,
        available,
        days,
        daily: Math.max(0, Math.floor(available / days)),
        forecast,
        upcoming,
        byCategory,
    }
}

const PER_MONTH = { day: 365 / 12, week: 52 / 12, month: 1, year: 1 / 12 }
const EVERY = {
    day: 'Daily',
    week: 'Weekly',
    month: 'Monthly',
    year: 'Yearly',
} as const

export const repeatLabel = (s: Pick<Schedule, 'unit' | 'frequency'>) =>
    s.frequency === 1 ? EVERY[s.unit] : `Every ${s.frequency} ${s.unit}s`

// What a schedule comes to in an average month.
export const monthlyAmount = (
    s: Pick<Schedule, 'unit' | 'frequency' | 'amount'>
) => (s.amount * PER_MONTH[s.unit]) / s.frequency

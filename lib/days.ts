import { differenceInCalendarDays, format, parseISO } from 'date-fns'

import { APP_TIME_ZONE } from '@/lib/goals'

const calendarDay = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
})

// The 'yyyy-MM-dd' an instant falls on in the app time zone.
export const dayOf = (date: string | Date) => calendarDay.format(new Date(date))

export const today = () => dayOf(new Date())

// '30 Dec', with the year only when it differs from today's.
export const shortDay = (day: string, today: string) =>
    format(
        parseISO(day),
        day.slice(0, 4) === today.slice(0, 4) ? 'd MMM' : 'd MMM yyyy'
    )

// How far a due date is from today, in the words people use for it.
export function dueLabel(day: string, today: string) {
    const away = differenceInCalendarDays(parseISO(day), parseISO(today))
    if (away < -1) return `${-away} days late`
    if (away === -1) return '1 day late'
    if (away === 0) return 'Due today'
    if (away === 1) return 'Tomorrow'
    if (away < 7) return format(parseISO(day), 'EEEE')
    return shortDay(day, today)
}

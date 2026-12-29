import {
    differenceInCalendarDays,
    differenceInCalendarMonths,
    eachDayOfInterval,
    endOfMonth,
    format,
    isLastDayOfMonth,
    parseISO,
    subDays,
    subMonths,
} from 'date-fns'

export type ReportEntry = {
    id: string
    day: string
    amount: number
    category: string | null
    payee: string | null
    creditFor: string | null
    isIncome: boolean
}
const iso = (d: Date) => format(d, 'yyyy-MM-dd')
export function ranges(month: string, today: string, annual: boolean) {
    const start = parseISO(`${month}-01`)
    const year = month.slice(0, 4)
    const current = month === today.slice(0, 7)
    const through = current ? today : iso(endOfMonth(start))
    const lastYear = iso(subMonths(parseISO(through), 12))
    const prev = iso(subMonths(start, 1))
    const priorEnd = current
        ? iso(subMonths(parseISO(today), 1))
        : iso(endOfMonth(parseISO(prev)))
    const selected = annual
        ? {
              from: `${year}-01-01`,
              to: year === today.slice(0, 4) ? today : `${year}-12-31`,
          }
        : { from: `${month}-01`, to: through }
    const before = annual
        ? {
              from: `${+year - 1}-01-01`,
              to: iso(subMonths(parseISO(selected.to), 12)),
          }
        : { from: prev, to: priorEnd }
    const yearAgo = {
        from: `${lastYear.slice(0, 7)}-01`,
        to: current ? lastYear : iso(endOfMonth(parseISO(lastYear))),
    }
    return { selected, before, yearAgo }
}

// The stretch just before a period: the same days of the month before when it
// starts on the 1st, otherwise as many days as it has itself.
export function periodBefore(from: string, to: string) {
    const start = parseISO(from)
    const end = parseISO(to)
    if (start.getDate() !== 1) {
        const days = differenceInCalendarDays(end, start) + 1
        return { from: iso(subDays(start, days)), to: iso(subDays(end, days)) }
    }
    const months = differenceInCalendarMonths(end, start) + 1
    const before = subMonths(end, months)
    return {
        from: iso(subMonths(start, months)),
        // A whole month compares with a whole month, 28 days or 31.
        to: iso(isLastDayOfMonth(end) ? endOfMonth(before) : before),
    }
}

export function summarize(
    entries: ReportEntry[],
    range: { from: string; to: string }
) {
    const days = eachDayOfInterval({
        start: parseISO(range.from),
        end: parseISO(range.to),
    }).map((d) => ({ day: iso(d), spent: 0, purchases: 0 }))
    const calendar = new Map(days.map((day) => [day.day, day]))
    const categories = new Map<string, number>()
    const merchants = new Map<string, number>()
    const credits = new Map<string, number>()
    const purchases: ReportEntry[] = []
    let income = 0,
        spent = 0
    for (const r of entries) {
        const day = calendar.get(r.day)
        if (!day) continue
        if (r.isIncome) {
            income += r.amount
            continue
        }
        const category = r.category || 'Uncategorized',
            merchant = r.payee?.trim() || 'Unknown'
        spent -= r.amount
        day.spent -= r.amount
        categories.set(category, (categories.get(category) || 0) - r.amount)
        merchants.set(merchant, (merchants.get(merchant) || 0) - r.amount)
        if (r.amount < 0) {
            day.purchases++
            purchases.push(r)
        } else if (r.creditFor)
            credits.set(r.creditFor, (credits.get(r.creditFor) || 0) + r.amount)
    }
    const largest = purchases
        .map((row) => ({
            ...row,
            net: -row.amount - (credits.get(row.id) || 0),
        }))
        .filter((r) => r.net > 0)
        .sort((a, b) => b.net - a.net)
        .slice(0, 5)
    return {
        ...range,
        income,
        spent,
        net: income - spent,
        rate: income ? (100 * (income - spent)) / income : null,
        average: Math.round(spent / days.length),
        noSpend: days.filter((d) => !d.purchases).length,
        days,
        categories: Object.fromEntries(categories),
        merchants: Array.from(merchants, ([name, value]) => ({
            name,
            value,
        }))
            .filter((r) => r.value > 0)
            .sort((a, b) => b.value - a.value)
            .slice(0, 5),
        largest,
    }
}
export function report(
    entries: ReportEntry[],
    month: string,
    today: string,
    annual: boolean
) {
    const { selected, before, yearAgo } = ranges(month, today, annual)
    const end = parseISO(selected.to)
    const trends = Array.from(
        { length: annual ? end.getMonth() + 1 : 12 },
        (_, i) => {
            const key = format(
                subMonths(end, (annual ? end.getMonth() : 11) - i),
                'yyyy-MM'
            )
            return { month: key, income: 0, spent: 0 }
        }
    )
    const series = new Map(trends.map((t) => [t.month, t]))
    for (const r of entries) {
        const point = series.get(r.day.slice(0, 7))
        if (point && r.day <= selected.to) {
            if (r.isIncome) point.income += r.amount
            else point.spent -= r.amount
        }
    }
    return {
        current: summarize(entries, selected),
        previous: summarize(entries, before),
        yearAgo: annual ? null : summarize(entries, yearAgo),
        trends,
        month,
        today,
    }
}

// Splits spending days into four equal groups, 0 to 3. One rent payment would
// flatten a scale based on the highest day.
export function spendingSteps(amounts: number[]) {
    const sorted = amounts.filter((n) => n > 0).sort((a, b) => a - b)
    const cuts = [0.25, 0.5, 0.75].map(
        (share) => sorted[Math.ceil(sorted.length * share) - 1]
    )
    return (amount: number) => cuts.filter((cut) => amount > cut).length
}

// Axis marks from zero to at least `high`, at 1, 2 or 5 times a power of ten.
export function niceScale(high: number) {
    const rough = Math.max(high, 1000) / 4
    const power = 10 ** Math.floor(Math.log10(rough))
    const step = ([1, 2, 5, 10].find((n) => n * power >= rough) ?? 10) * power
    const count = Math.ceil(Math.max(high, 1000) / step)
    return Array.from({ length: count + 1 }, (_, i) => i * step)
}

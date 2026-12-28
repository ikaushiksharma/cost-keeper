import {
    format,
    parseISO,
    endOfMonth,
    subMonths,
    eachDayOfInterval,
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

export function report(
    entries: ReportEntry[],
    month: string,
    today: string,
    annual: boolean
) {
    const { selected, before, yearAgo } = ranges(month, today, annual)
    function summarize(range: { from: string; to: string }) {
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
                credits.set(
                    r.creditFor,
                    (credits.get(r.creditFor) || 0) + r.amount
                )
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
        current: summarize(selected),
        previous: summarize(before),
        yearAgo: annual ? null : summarize(yearAgo),
        trends,
        month,
        today,
    }
}

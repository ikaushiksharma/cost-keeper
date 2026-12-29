import { expect, test } from 'bun:test'
import { dayOf, dueLabel, shortDay } from '@/lib/days'
import { monthlyAmount, repeatLabel } from '@/lib/planning'
import { niceScale, periodBefore, spendingSteps } from '@/lib/reports'

test('labels days relative to today', () => {
    expect(dayOf('2026-12-28T18:30:00Z')).toBe('2026-12-29')
    expect(dueLabel('2026-12-29', '2026-12-29')).toBe('Due today')
    expect(dueLabel('2026-12-28', '2026-12-29')).toBe('1 day late')
    expect(dueLabel('2026-12-30', '2026-12-29')).toBe('Tomorrow')
    expect(shortDay('2025-12-30', '2026-12-29')).toBe('30 Dec 2025')
})

test('describes how often a schedule repeats and what it costs a month', () => {
    expect(repeatLabel({ frequency: 1, unit: 'month' })).toBe('Monthly')
    expect(repeatLabel({ frequency: 2, unit: 'week' })).toBe('Every 2 weeks')
    const yearly = { amount: -1_200_000, frequency: 1, unit: 'year' } as const
    expect(monthlyAmount(yearly)).toBe(-100_000)
})

test('compares a period with the one before it', () => {
    expect(periodBefore('2026-12-01', '2026-12-29')).toEqual({
        from: '2026-11-01',
        to: '2026-11-29',
    })
    // Whole months compare with whole months, however long they are.
    expect(periodBefore('2027-02-01', '2027-02-28')).toEqual({
        from: '2027-01-01',
        to: '2027-01-31',
    })
    expect(periodBefore('2026-10-01', '2026-12-31')).toEqual({
        from: '2026-07-01',
        to: '2026-09-30',
    })
    expect(periodBefore('2026-12-10', '2026-12-16')).toEqual({
        from: '2026-12-03',
        to: '2026-12-09',
    })
})

test('spreads spending days over four tints despite one huge day', () => {
    const level = spendingSteps([100, 200, 300, 400, 0, 90_000, 500, 600, 700])
    expect([100, 300, 500, 90_000].map(level)).toEqual([0, 1, 2, 3])
    expect(spendingSteps([])(10)).toBe(0)
})

test('axis starts at zero and covers the highest value', () => {
    expect(niceScale(98_000_000)).toEqual([0, 50_000_000, 100_000_000])
    expect(niceScale(0).length).toBeGreaterThan(1)
})

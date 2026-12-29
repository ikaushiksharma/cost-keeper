import { expect, test } from 'bun:test'
import { ensureOk } from '../lib/api-error'
import {
    initialMapping,
    parseMoney,
    reviewCSV,
    importKey,
} from '../lib/csv-import'
import { carryFrom, daysLeftLabel, periodProgress } from '../lib/goals'
import { transactionRequest } from '../lib/requests'
import { convertAmountToMilliunits } from '../lib/utils'

test('cent-level inputs are integer milliunits for both signs', () => {
    const schema = transactionRequest.shape.amount
    for (const [amount, expected] of [
        [129.99, 129990],
        [-129.99, -129990],
        [0.01, 10],
        [-0.01, -10],
        [100.1, 100100],
    ]) {
        expect(schema.parse(convertAmountToMilliunits(amount))).toBe(expected)
    }
})

test('rupee amounts accept Indian and Western grouping and reject partial numbers', () => {
    expect(parseMoney('₹1,25,000.99')).toBe(125000990)
    expect(parseMoney('(1,200.50)')).toBe(-1200500)
    expect(parseMoney('INR 123,456.78')).toBe(123456780)
    for (const invalid of [
        '',
        '12abc',
        '12,34',
        '129.999',
        '1e6',
        '99999999',
        'Infinity',
    ])
        expect(parseMoney(invalid)).toBeNull()
})

test('CSV preserves line numbers, validates category/date and never guesses conflicting debit and credit', () => {
    const file = [
        ['Date', 'Debit', 'Credit', 'Category'],
        ['31/02/2026', '5', '', 'Food'],
        ['01/03/2026', '1', '2', 'Food'],
        ['2026-03-01', '250', '', 'Unknown'],
        ['', '', '', ''],
        ['2026-03-01 12:30:00', '50', '', ''],
        ['01/03/2026', '0', '600', 'FOOD'],
    ]
    const mapping = initialMapping(file[0])
    const result = reviewCSV(
        file,
        mapping,
        'bank',
        [{ name: 'Food', id: 'f' }],
        'default',
        false
    )
    expect(
        result.rows.map((r) => [
            r.line,
            r.value.amount,
            r.value.categoryId,
            r.value.date,
        ])
    ).toEqual([
        [6, -50000, 'default', '2026-03-01'],
        [7, 600000, 'f', '2026-03-01'],
    ])
    expect(result.issues.map((issue) => issue.split(' · ')[0])).toEqual([
        'Row 2',
        'Row 3',
        'Row 4',
    ])
    expect(
        reviewCSV(
            file,
            mapping,
            'bank',
            [{ name: 'Food', id: 'f' }],
            'default',
            true
        ).rows.at(-1)?.value.date
    ).toBe('2026-01-03')
})
test('CSV detects matching amounts and payees without forcing unrelated entries together', () => {
    const a = { date: '2026-12-01', amount: -1000, payee: ' Coffee ' }
    expect(importKey(a)).toBe(importKey({ ...a, payee: 'coffee' }))
    expect(importKey(a)).not.toBe(importKey({ ...a, amount: 1000 }))
})
test('fractional goal balances survive the period boundary', () => {
    const progress = periodProgress(
        'save',
        {
            startsOn: new Date(2026, 0, 1),
            endsOn: new Date(2026, 0, 31),
            targetAmount: 100,
            carryIn: 0.25,
            done: 70.75,
        },
        new Date(2026, 0, 31)
    )
    expect(progress.isCurrent).toBe(true)
    expect(carryFrom('save', 'both', progress)).toBe(29.5)
    expect(carryFrom('payoff', 'none', progress)).toBe(29.5)
    expect(carryFrom('allowance', 'shortfall', progress)).toBe(0)
})
test('an HTTP error rejects the mutation even when its body is not JSON', async () => {
    await expect(
        ensureOk(
            Response.json({ error: 'Missing account' }, { status: 404 }),
            'Failed'
        )
    ).rejects.toThrow('Missing account')
    await expect(
        ensureOk(new Response('Bad gateway', { status: 502 }), 'Failed')
    ).rejects.toThrow('Failed')
    const ok = Response.json({ id: 'saved' })
    await ensureOk(ok, 'Failed')
    expect(await ok.json()).toEqual({ id: 'saved' })
})

test('the days left in a goal period include today', () => {
    const period = {
        startsOn: new Date(2026, 11, 1),
        endsOn: new Date(2026, 11, 31),
        targetAmount: 1000,
        carryIn: 0,
        done: 0,
    }
    const left = (day: number) =>
        periodProgress('save', period, new Date(2026, 11, day)).daysLeft
    expect([left(1), left(29), left(31)]).toEqual([31, 3, 1])
    expect(periodProgress('save', period, new Date(2027, 0, 1)).daysLeft).toBe(
        0
    )
    expect(daysLeftLabel(3)).toBe('3 days left')
    expect(daysLeftLabel(1)).toBe('Last day')
})

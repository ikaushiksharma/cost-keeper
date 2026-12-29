import { expect, test } from 'bun:test'

import { plainEntry } from '../lib/plain-entry'

const known = {
    accounts: [
        { id: 'cash', name: 'Cash' },
        { id: 'hdfc', name: 'HDFC Bank' },
    ],
    categories: [
        { id: 'food', name: 'Food' },
        { id: 'pay', name: 'Salary' },
    ],
    rules: [{ pattern: 'uber', exact: false, categoryId: 'ride' }],
    defaultAccountId: 'hdfc',
    defaultCategoryId: null,
}
const read = (message: string) => {
    const entry = plainEntry(message, known)
    return (
        entry && [entry.payee, entry.amount, entry.accountId, entry.categoryId]
    )
}

test('reads a short entry without the internet', () => {
    expect(read('Chai 40 from Cash')).toEqual(['Chai', -40000, 'cash', ''])
    expect(read('Lunch 240 at Saravana Bhavan')).toEqual([
        'Lunch Saravana Bhavan',
        -240000,
        'hdfc',
        '',
    ])
    expect(read('Salary 72,000 received')).toEqual([
        'Salary',
        72000000,
        'hdfc',
        'pay',
    ])
    expect(read('Paid ₹1,250.50 for Uber using HDFC Bank')).toEqual([
        'Uber',
        -1250500,
        'hdfc',
        'ride',
    ])
    expect(read('Rent 12k')).toEqual(['Rent', -12000000, 'hdfc', ''])
    expect(read('99')).toEqual(['Entry', -99000, 'hdfc', ''])
})

test('asks for an amount when there is none', () => {
    expect(read('Chai')).toBeNull()
    expect(read('Chai 0')).toBeNull()
})

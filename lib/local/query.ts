import type { Transaction } from './book'

export type Query = Partial<Record<string, string>>

export const compare = <T extends string | number>(a: T, b: T) =>
    a < b ? -1 : a > b ? 1 : 0
export const add = (rows: { amount: number }[]) =>
    rows.reduce((total, row) => total + row.amount, 0)

export type Order = (a: Transaction, b: Transaction) => number
export const newest: Order = (a, b) =>
    compare(b.date, a.date) || compare(b.id, a.id)

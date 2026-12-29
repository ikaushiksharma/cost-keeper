import type { z } from 'zod'

import type { Book } from './book'

export type Request<T extends z.ZodType> = z.output<T>

// A change being made. `book` is this change's own: replace its lists and rows,
// never write to them.
export type Change = {
    book: Book
    at: string
    nextId: () => string
}

// The change isn't allowed, for a reason to show.
export class Refused extends Error {
    constructor(
        message: string,
        readonly status = 400
    ) {
        super(message)
    }
}

export const istMidnight = (day: string) =>
    new Date(`${day}T00:00:00+05:30`).toISOString()

// Leaves out what the request didn't mention, as an UPDATE does.
export const mentioned = <T extends object>(fields: T) =>
    Object.fromEntries(
        Object.entries(fields).filter(([, value]) => value !== undefined)
    ) as { [K in keyof T]: Exclude<T[K], undefined> }

export function requireOwn(
    { accounts, categories }: Book,
    ids: { accountId?: string | null; categoryId?: string | null },
    status = 404
) {
    const { accountId, categoryId } = ids
    if (
        (accountId && !accounts.some((a) => a.id === accountId)) ||
        (categoryId && !categories.some((c) => c.id === categoryId))
    )
        throw new Refused('Account or category not found.', status)
}

export function update<T extends { id: string }>(
    rows: T[],
    id: string,
    fields: Partial<T>
): T[] {
    if (!rows.some((row) => row.id === id)) throw new Refused('Not found.', 404)
    return rows.map((row) => (row.id === id ? { ...row, ...fields } : row))
}

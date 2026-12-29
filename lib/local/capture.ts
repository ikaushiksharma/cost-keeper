import { md5 } from '@noble/hashes/legacy'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils'
import { addMonths, format, parseISO, subMonths } from 'date-fns'

import type { confirmRequest, copyIncomeRequest } from '@/lib/requests'
import { type Book, byId, classify, dayFor, newTransaction } from './book'
import { type Change, istMidnight, Refused, type Request } from './change'

// The same ID the server gives a copy, so that one income is copied only once.
const copyIdOf = (id: string, month: string) =>
    `income_${bytesToHex(md5(utf8ToBytes(`${id}:${month}`)))}`

function incomeBefore(book: Book, month: string) {
    const previous = format(subMonths(parseISO(`${month}-01`), 1), 'yyyy-MM')
    const accounts = byId(book.accounts)
    const { isIncome } = classify(book)
    return book.transactions
        .filter(
            (t) =>
                dayFor(t).startsWith(previous) &&
                isIncome(t) &&
                !accounts.get(t.accountId)?.archived
        )
        .map((row) => ({
            row,
            copyId: copyIdOf(row.id, month),
            destination: format(
                addMonths(parseISO(dayFor(row)), 1),
                'yyyy-MM-dd'
            ),
        }))
}

export function copyIncome(
    { book }: Change,
    { ids, month }: Request<typeof copyIncomeRequest>
) {
    const existing = new Set(book.transactions.map((t) => t.id))
    const copies = incomeBefore(book, month)
        .filter(
            ({ row, copyId }) => ids.includes(row.id) && !existing.has(copyId)
        )
        .map(({ row, copyId, destination }) =>
            newTransaction({
                id: copyId,
                date: istMidnight(destination),
                accountId: row.accountId,
                categoryId: row.categoryId,
                amount: row.amount,
                payee: row.payee,
                notes: row.notes,
                source: 'copy',
            })
        )
    book.transactions = [...book.transactions, ...copies]
    return { created: copies.length }
}

export function saveEntries(
    { book }: Change,
    { rows, source }: Request<typeof confirmRequest>
) {
    const accounts = byId(book.accounts)
    const categories = byId(book.categories)
    const isReady = rows.every(
        (row) =>
            accounts.get(row.accountId)?.archived === false &&
            categories.has(row.categoryId)
    )
    if (!isReady)
        throw new Refused(
            'Choose an active account and category for every row.'
        )
    const existing = new Set(book.transactions.map((t) => t.id))
    const added = rows
        .map((row) =>
            newTransaction({
                ...row,
                id: `capture_${book.user}_${row.id}`,
                source,
                date: new Date(`${row.date}T12:00:00+05:30`).toISOString(),
            })
        )
        .filter((row) => !existing.has(row.id))
    book.transactions = [...book.transactions, ...added]
    return { created: added.length }
}

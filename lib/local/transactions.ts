import { today } from '@/lib/days'
import type { transactionRequest } from '@/lib/requests'
import {
    type Book,
    byId,
    classify,
    dayFor,
    FIXED_SOURCES,
    newTransaction,
    type Transaction,
} from './book'
import {
    type Change,
    mentioned,
    Refused,
    type Request,
    requireOwn,
} from './change'
import { newest, type Order, compare, type Query } from './query'
import { removeTransactions } from './remove'

export function readTransaction(book: Book, id: string) {
    const row = book.transactions.find((t) => t.id === id)
    if (!row) return
    const { date, categoryId, payee, amount, notes, accountId } = row
    return { id, date, categoryId, payee, amount, notes, accountId }
}

const DEFAULT_PAGE_SIZE = 20

const size = (row: Transaction) => Math.abs(row.amount)
const ORDERS: Record<string, Order> = {
    old: (a, b) => compare(a.date, b.date) || compare(b.id, a.id),
    largest: (a, b) => size(b) - size(a) || newest(a, b),
    smallest: (a, b) => size(a) - size(b) || newest(a, b),
    // Entries without a payee go last.
    payee: (a, b) =>
        compare(a.payee ?? '\uffff', b.payee ?? '\uffff') || newest(a, b),
}

export function readTransactions(book: Book, query: Query) {
    const accounts = byId(book.accounts)
    const categories = byId(book.categories)
    const goals = byId(book.goals)
    const claimed = new Set(book.reimbursements.map((r) => r.originalId))
    const { isFlow, isExpense, isIncome } = classify(book)

    const lastDay = query.to || today()
    const firstDay = query.from || `${today().slice(0, 8)}01`
    const inCategories = query.categories?.split(',').filter(Boolean) ?? []
    const inAccounts = query.accounts ? query.accounts.split(',') : null
    const search = query.q?.trim().toLowerCase()
    const kinds: Record<string, (t: Transaction) => boolean> = {
        flow: isFlow,
        goal: (t) => !!t.goalId,
        expense: isExpense,
        income: isIncome,
    }
    const isKind = query.kind ? kinds[query.kind] : null

    const matches = (t: Transaction) => {
        const account = accounts.get(t.accountId)
        const day = dayFor(t)
        if (!account || t.goalRole === 'target') return false
        if (day < firstDay || day > lastDay) return false
        if (query.accountId && t.accountId !== query.accountId) return false
        if (query.home && (account.excludeFromHome || !isFlow(t))) return false
        if (inAccounts && !inAccounts.includes(t.accountId)) return false
        if (
            inCategories.length &&
            !inCategories.includes(t.categoryId ?? 'none')
        )
            return false
        if (isKind && !isKind(t)) return false
        if (query.min && size(t) < Number(query.min)) return false
        if (query.max && size(t) > Number(query.max)) return false
        if (query.source && t.source !== query.source) return false
        if (!search) return true
        const text = [
            t.payee,
            t.notes,
            t.categoryId && categories.get(t.categoryId)?.name,
            account.name,
            t.goalId && goals.get(t.goalId)?.name,
        ]
        return text
            .filter((part) => part != null)
            .join(' ')
            .toLowerCase()
            .includes(search)
    }

    const found = book.transactions.filter(matches)
    const dayNets = new Map<string, number>()
    for (const t of found)
        dayNets.set(dayFor(t), (dayNets.get(dayFor(t)) ?? 0) + t.amount)
    found.sort(ORDERS[query.sort ?? ''] ?? newest)

    const pageSize = query.limit
        ? Math.min(500, Number.parseInt(query.limit, 10))
        : DEFAULT_PAGE_SIZE
    const offset = query.offset ? Number.parseInt(query.offset, 10) : 0
    const hasMore = found.length > offset + pageSize
    return {
        data: found.slice(offset, offset + pageSize).map((t) => {
            const category = t.categoryId
                ? categories.get(t.categoryId)
                : undefined
            return {
                id: t.id,
                date: t.date,
                hasClaim: claimed.has(t.id),
                dayNet: dayNets.get(dayFor(t)) ?? 0,
                linkedId: t.linkedId,
                returned: t.returned,
                source: t.source,
                icon: category?.icon ?? null,
                color: category?.color ?? null,
                category: category?.name ?? null,
                categoryId: t.categoryId,
                payee: t.payee,
                amount: t.amount,
                notes: t.notes,
                account: accounts.get(t.accountId)?.name ?? '',
                accountId: t.accountId,
                goal: (t.goalId && goals.get(t.goalId)?.name) || null,
                goalId: t.goalId,
            }
        }),
        nextOffset: hasMore ? offset + pageSize : null,
        hasMore,
    }
}

export function readImportMatches(
    book: Book,
    { accountId, days }: { accountId: string; days: string[] }
) {
    const wanted = new Set(days)
    return book.transactions
        .filter(
            (t) =>
                t.accountId === accountId && !t.goalId && wanted.has(dayFor(t))
        )
        .map((t) => ({ date: dayFor(t), amount: t.amount, payee: t.payee }))
}

function fromRequest(fields: Request<typeof transactionRequest>) {
    return {
        ...mentioned(fields),
        date: fields.date.toISOString(),
        categoryId: fields.categoryId || null,
    }
}

export function createTransaction(
    { book, nextId }: Change,
    fields: Request<typeof transactionRequest>
) {
    requireOwn(book, fields)
    const category = book.categories.find((c) => c.id === fields.categoryId)
    const row = newTransaction({
        ...fromRequest(fields),
        id: nextId(),
        source: 'manual',
        payee: fields.payee || category?.name || null,
    })
    book.transactions = [...book.transactions, row]
    return { data: row }
}

export function importTransactions(
    { book, nextId }: Change,
    rows: Request<typeof transactionRequest>[]
) {
    for (const row of rows) requireOwn(book, row)
    const added = rows.map((row) =>
        newTransaction({ ...fromRequest(row), id: nextId(), source: 'csv' })
    )
    book.transactions = [...book.transactions, ...added]
    return { data: added }
}

export function editTransaction(
    { book }: Change,
    id: string,
    fields: Request<typeof transactionRequest>
) {
    requireOwn(book, fields)
    const row = book.transactions.find((t) => t.id === id)
    if (
        !row ||
        row.linkedId ||
        row.returned ||
        FIXED_SOURCES.includes(row.source) ||
        book.reimbursements.some((claim) => claim.originalId === id)
    )
        throw new Refused('Not found.', 404)
    const saved = { ...row, ...fromRequest(fields) }
    book.transactions = book.transactions.map((t) => (t.id === id ? saved : t))
    return { data: saved }
}

export function deleteTransaction({ book }: Change, id: string) {
    if (!book.transactions.some((t) => t.id === id))
        throw new Refused('Not found.', 404)
    removeTransactions(book, (t) => t.id === id)
    return { data: { id } }
}

export function deleteTransactions({ book }: Change, ids: string[]) {
    const going = new Set(ids)
    removeTransactions(book, (t) => going.has(t.id))
    return { data: ids.map((id) => ({ id })) }
}

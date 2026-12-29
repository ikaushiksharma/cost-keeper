import { today } from '@/lib/days'
import type {
    accountRequest,
    categoryRequest,
    ruleRequest,
    settingsRequest,
} from '@/lib/requests'
import { DEFAULT_SETTINGS } from '@/lib/settings-defaults'
import { type Book, dayFor } from './book'
import {
    type Change,
    mentioned,
    Refused,
    type Request,
    requireOwn,
    update,
} from './change'
import { compare } from './query'
import { hasOutsideLinks, removeTransactions } from './remove'

function withoutOwner<T extends { userId: string }>(row: T | undefined) {
    if (!row) return
    const { userId, ...rest } = row
    return rest
}

export function readAccounts(book: Book) {
    const now = today()
    const totals = new Map<string, { sum: number; first: string }>()
    for (const row of book.transactions) {
        if (row.goalRole === 'target') continue
        const day = dayFor(row)
        const total = totals.get(row.accountId) ?? { sum: 0, first: day }
        if (day <= now) total.sum += row.amount
        if (day < total.first) total.first = day
        totals.set(row.accountId, total)
    }
    return book.accounts
        .map(({ userId, ...account }) => ({
            ...account,
            firstDay: totals.get(account.id)?.first ?? null,
            balance: account.opening + (totals.get(account.id)?.sum ?? 0),
        }))
        .sort((a, b) => compare(a.name, b.name))
}

export const readAccount = (book: Book, id: string) =>
    withoutOwner(book.accounts.find((a) => a.id === id))

export function createAccount(
    { book, nextId }: Change,
    fields: Request<typeof accountRequest>
) {
    const account = {
        id: nextId(),
        userId: book.user,
        opening: 0,
        type: 'Bank' as const,
        archived: false,
        excludeFromHome: false,
        ...mentioned(fields),
    }
    book.accounts = [...book.accounts, account]
    return { data: account }
}

export function editAccount(
    { book }: Change,
    id: string,
    fields: Request<typeof accountRequest>
) {
    book.accounts = update(book.accounts, id, mentioned(fields))
    return { data: book.accounts.find((a) => a.id === id) }
}

export function deleteAccounts({ book }: Change, ids: string[]) {
    const going = new Set(ids)
    if (
        hasOutsideLinks(book, going) ||
        !book.accounts.some((a) => going.has(a.id))
    )
        throw new Refused(
            'This account has linked payments. Archive it or remove those payments first.',
            409
        )
    removeTransactions(book, (t) => going.has(t.accountId))
    const without = <T extends { accountId: string | null }>(row: T): T =>
        row.accountId && going.has(row.accountId)
            ? { ...row, accountId: null }
            : row
    book.accounts = book.accounts.filter((a) => !going.has(a.id))
    book.goals = book.goals.map(without)
    book.schedules = book.schedules.filter((s) => !going.has(s.accountId))
    book.settings = book.settings.map((s) =>
        s.defaultAccountId && going.has(s.defaultAccountId)
            ? { ...s, defaultAccountId: null }
            : s
    )
    return { data: ids.map((id) => ({ id })) }
}

export const readCategories = (book: Book) =>
    book.categories
        .map(({ userId, ...category }) => category)
        .sort((a, b) => compare(a.name, b.name))

export const readCategory = (book: Book, id: string) =>
    withoutOwner(book.categories.find((c) => c.id === id))

export function createCategory(
    { book, nextId }: Change,
    fields: Request<typeof categoryRequest>
) {
    const category = {
        id: nextId(),
        userId: book.user,
        icon: null,
        color: null,
        ...mentioned(fields),
    }
    book.categories = [...book.categories, category]
    return { data: category }
}

export function editCategory(
    { book }: Change,
    id: string,
    fields: Request<typeof categoryRequest>
) {
    book.categories = update(book.categories, id, mentioned(fields))
    return { data: book.categories.find((c) => c.id === id) }
}

export function deleteCategories({ book }: Change, ids: string[]) {
    const going = new Set(ids)
    const isGone = (id: string | null) => !!id && going.has(id)
    const without = <T extends { categoryId: string | null }>(row: T): T =>
        isGone(row.categoryId) ? { ...row, categoryId: null } : row
    book.categories = book.categories.filter((c) => !going.has(c.id))
    book.transactions = book.transactions.map(without)
    book.goals = book.goals.map(without)
    book.schedules = book.schedules.filter((s) => !isGone(s.categoryId))
    book.budgets = book.budgets.filter((b) => !isGone(b.categoryId))
    book.merchantRules = book.merchantRules.filter((r) => !isGone(r.categoryId))
    book.settings = book.settings.map((s) =>
        isGone(s.defaultCategoryId) ? { ...s, defaultCategoryId: null } : s
    )
    return { data: ids.map((id) => ({ id })) }
}

export function readSettings(book: Book) {
    const [saved] = book.settings
    if (!saved) return DEFAULT_SETTINGS
    const { userId, ...settings } = saved
    return settings
}

export function saveSettings(
    { book }: Change,
    fields: Request<typeof settingsRequest>
) {
    requireOwn(book, {
        accountId: fields.defaultAccountId,
        categoryId: fields.defaultCategoryId,
    })
    const saved = book.settings[0] ?? { ...DEFAULT_SETTINGS, userId: book.user }
    book.settings = [{ ...saved, ...mentioned(fields) }]
    return { success: true }
}

export const readRules = (book: Book) =>
    [...book.merchantRules].sort((a, b) => compare(a.pattern, b.pattern))

export function saveRule(
    { book }: Change,
    fields: Request<typeof ruleRequest>
) {
    requireOwn(book, fields, 400)
    const id = JSON.stringify([book.user, fields.pattern, fields.exact])
    book.merchantRules = [
        ...book.merchantRules.filter((rule) => rule.id !== id),
        { id, userId: book.user, ...fields },
    ]
    return { ok: true }
}

export function deleteRule({ book }: Change, id: string) {
    book.merchantRules = book.merchantRules.filter((rule) => rule.id !== id)
    return { ok: true }
}

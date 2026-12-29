import { parseISO } from 'date-fns'

import { today } from '@/lib/days'
import { periodBefore, ranges, report } from '@/lib/reports'
import { fillMissingDays } from '@/lib/utils'
import { type Book, byId, classify, dayFor, type Transaction } from './book'
import { add, type Query } from './query'

export function readSummary(book: Book, query: Query) {
    const now = today()
    const from = query.from || `${now.slice(0, 8)}01`
    const to = query.to || now
    const accounts = byId(book.accounts)
    const categories = byId(book.categories)
    const { isFlow, isIncome, isAllowance } = classify(book)

    const during = (range: { from: string; to: string }) =>
        book.transactions.filter(
            (t) =>
                dayFor(t) >= range.from &&
                dayFor(t) <= range.to &&
                !accounts.get(t.accountId)?.excludeFromHome &&
                (!query.accountId || t.accountId === query.accountId) &&
                isFlow(t)
        )
    const totals = (rows: Transaction[]) => {
        const income = add(rows.filter(isIncome))
        return { income, expenses: income - add(rows) }
    }

    const rows = during({ from, to })
    const byDay = new Map<string, Transaction[]>()
    const byCategory = new Map<string | null, number>()
    for (const row of rows) {
        const day = byDay.get(dayFor(row))
        if (day) day.push(row)
        else byDay.set(dayFor(row), [row])
        if (!isIncome(row))
            byCategory.set(
                row.categoryId,
                (byCategory.get(row.categoryId) ?? 0) - row.amount
            )
    }

    const goalAccounts = new Set(book.goals.map((g) => g.accountId))
    const mixed = new Set(
        book.goals.filter((g) => g.kind === 'allowance').map((g) => g.accountId)
    )
    for (const t of book.transactions) {
        if (!t.goalId || isAllowance(t)) mixed.add(t.accountId)
        else goalAccounts.add(t.accountId)
    }

    const current = totals(rows)
    return {
        goalOnlyAccountIds: book.accounts
            .map((account) => account.id)
            .filter((id) => goalAccounts.has(id) && !mixed.has(id)),
        remainingAmount: add(rows),
        incomeAmount: current.income,
        expensesAmount: -current.expenses,
        previous: totals(during(periodBefore(from, to))),
        categories: [...byCategory]
            .filter(([, value]) => value > 0)
            .sort((a, b) => b[1] - a[1])
            .map(([id, value]) => {
                const category = id ? categories.get(id) : undefined
                return {
                    id,
                    color: category?.color ?? null,
                    icon: category?.icon ?? null,
                    name: category?.name ?? 'Uncategorized',
                    value,
                }
            }),
        days: fillMissingDays(
            [...byDay].map(([date, entries]) => ({ date, ...totals(entries) })),
            parseISO(from),
            parseISO(to)
        ),
    }
}

export function readReport(book: Book, query: Query) {
    const now = today()
    const month = query.month ?? now.slice(0, 7)
    if (month > now.slice(0, 7)) return
    const annual = query.annual === '1'
    const { selected, before, yearAgo } = ranges(month, now, annual)
    const from = annual ? before.from : yearAgo.from
    const categories = byId(book.categories)
    const { isFlow, isIncome } = classify(book)
    const entries = book.transactions
        .filter(
            (t) =>
                dayFor(t) >= from &&
                dayFor(t) <= selected.to &&
                (!query.accountId || t.accountId === query.accountId) &&
                isFlow(t)
        )
        .map((t) => ({
            id: t.id,
            day: dayFor(t),
            amount: t.amount,
            payee: t.payee,
            category:
                (t.categoryId && categories.get(t.categoryId)?.name) || null,
            creditFor: t.linkedId,
            isIncome: isIncome(t),
        }))
    return report(entries, month, now, annual)
}

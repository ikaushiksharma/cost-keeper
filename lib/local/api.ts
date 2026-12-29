import type { z } from 'zod'

import { type Op, rowIds } from '@/lib/ops'
import {
    accountRequest,
    categoryRequest,
    confirmRequest,
    contributionRequest,
    copyIncomeRequest,
    goalPeriodRequest,
    goalRequest,
    idsRequest,
    importMatchesRequest,
    importRequest,
    ledgerRequest,
    newGoalRequest,
    planningRequest,
    reorderGoalsRequest,
    ruleRequest,
    settingsRequest,
    transactionRequest,
} from '@/lib/requests'
import * as accounts from './accounts'
import type { Book } from './book'
import * as capture from './capture'
import { type Change, Refused, type Request } from './change'
import * as goals from './goals'
import * as ledger from './ledger'
import * as planning from './planning'
import type { Query } from './query'
import * as reports from './reports'
import * as transactions from './transactions'

// The part of the API that works without a server. Anything not listed here,
// such as Gemini and Telegram, needs the internet.

type Read = (book: Book, ids: string[], query: Query, body: unknown) => unknown
type Write = (change: Change, ids: string[], body: unknown) => unknown

const data = (value: unknown) => {
    if (value === undefined) throw new Refused('Not found.', 404)
    return { data: value }
}

function parse<T extends z.ZodType>(schema: T, body: unknown): Request<T> {
    const result = schema.safeParse(body)
    if (!result.success) throw new Refused('Check the details and try again.')
    return result.data
}

const reads: Record<string, Read> = {
    'GET /accounts': (book) => data(accounts.readAccounts(book)),
    'GET /accounts/:id': (book, [id]) => data(accounts.readAccount(book, id)),
    'GET /categories': (book) => data(accounts.readCategories(book)),
    'GET /categories/:id': (book, [id]) =>
        data(accounts.readCategory(book, id)),
    'GET /settings': (book) => data(accounts.readSettings(book)),
    'GET /automation/rules': (book) => data(accounts.readRules(book)),
    'GET /transactions': (book, _, query) =>
        transactions.readTransactions(book, query),
    'GET /transactions/:id': (book, [id]) =>
        data(transactions.readTransaction(book, id)),
    'POST /transactions/import-matches': (book, _, __, body) =>
        data(
            transactions.readImportMatches(
                book,
                parse(importMatchesRequest, body)
            )
        ),
    'GET /summary': (book, _, query) => data(reports.readSummary(book, query)),
    'GET /reports': (book, _, query) => data(reports.readReport(book, query)),
    'GET /planning': (book, _, query) => data(planning.readPlan(book, query)),
    'GET /ledger': (book) => data(ledger.readReimbursements(book)),
    'GET /goals': (book, _, { status = 'active' }) =>
        data(goals.readGoals(book, { status })),
    'GET /goals/stats': (book, _, query) =>
        data(goals.readGoalStats(book, query)),
    'GET /goals/:id': (book, [id]) => data(goals.readGoals(book, { id })[0]),
    'GET /goals/:id/contributions': (book, [id], query) =>
        data(goals.readContributions(book, id, query)),
}

const writes: Record<string, Write> = {
    'POST /accounts': (change, _, body) =>
        accounts.createAccount(change, parse(accountRequest, body)),
    'POST /accounts/bulk-delete': (change, _, body) =>
        accounts.deleteAccounts(change, parse(idsRequest, body).ids),
    'PATCH /accounts/:id': (change, [id], body) =>
        accounts.editAccount(change, id, parse(accountRequest, body)),
    'DELETE /accounts/:id': (change, ids) =>
        accounts.deleteAccounts(change, ids),

    'POST /categories': (change, _, body) =>
        accounts.createCategory(change, parse(categoryRequest, body)),
    'POST /categories/bulk-delete': (change, _, body) =>
        accounts.deleteCategories(change, parse(idsRequest, body).ids),
    'PATCH /categories/:id': (change, [id], body) =>
        accounts.editCategory(change, id, parse(categoryRequest, body)),
    'DELETE /categories/:id': (change, ids) =>
        accounts.deleteCategories(change, ids),

    'PATCH /settings': (change, _, body) =>
        accounts.saveSettings(change, parse(settingsRequest, body)),
    'POST /automation/rules': (change, _, body) =>
        accounts.saveRule(change, parse(ruleRequest, body)),
    'POST /automation/remove': (change, _, body) =>
        accounts.deleteRule(change, (body as { id: string }).id),
    'POST /automation/confirm': (change, _, body) =>
        capture.saveEntries(change, parse(confirmRequest, body)),

    'POST /transactions': (change, _, body) =>
        transactions.createTransaction(change, parse(transactionRequest, body)),
    'POST /transactions/bulk-create': (change, _, body) =>
        transactions.importTransactions(change, parse(importRequest, body)),
    'POST /transactions/bulk-delete': (change, _, body) =>
        transactions.deleteTransactions(change, parse(idsRequest, body).ids),
    'POST /transactions/copy-income': (change, _, body) =>
        capture.copyIncome(change, parse(copyIncomeRequest, body)),
    'PATCH /transactions/:id': (change, [id], body) =>
        transactions.editTransaction(
            change,
            id,
            parse(transactionRequest, body)
        ),
    'DELETE /transactions/:id': (change, [id]) =>
        transactions.deleteTransaction(change, id),

    'POST /goals': (change, _, body) =>
        goals.createGoal(change, parse(newGoalRequest, body)),
    'PATCH /goals/reorder': (change, _, body) =>
        goals.reorderGoals(change, parse(reorderGoalsRequest, body).ids),
    'PATCH /goals/:id': (change, [id], body) =>
        goals.editGoal(change, id, parse(goalRequest, body)),
    'DELETE /goals/:id': (change, [id]) => goals.deleteGoal(change, id),
    'POST /goals/:id/periods': (change, [id], body) =>
        goals.createPeriod(change, id, parse(goalPeriodRequest, body)),
    'PATCH /goals/:id/periods/:period': (change, [id, period], body) =>
        goals.editPeriod(change, id, period, parse(goalPeriodRequest, body)),
    'DELETE /goals/:id/periods/:period': (change, [id, period]) =>
        goals.deletePeriod(change, id, period),
    'POST /goals/:id/contributions': (change, [id], body) =>
        goals.contribute(change, id, parse(contributionRequest, body)),

    'POST /ledger': (change, _, body) =>
        ledger.changeLedger(change, parse(ledgerRequest, body)),
    'POST /planning': (change, _, body) =>
        planning.changePlan(change, parse(planningRequest, body)),
}

// Fixed paths are listed before the ones with an ID in the same place.
function find<T>(routes: Record<string, T>, method: string, path: string) {
    const parts = path.split('/')
    for (const [route, handler] of Object.entries(routes)) {
        const [verb, pattern] = route.split(' ')
        const wanted = pattern.split('/')
        if (verb !== method || wanted.length !== parts.length) continue
        const isMatch = wanted.every(
            (part, i) => part.startsWith(':') || part === parts[i]
        )
        if (!isMatch) continue
        const ids = parts
            .filter((_, i) => wanted[i].startsWith(':'))
            .map(decodeURIComponent)
        return { handler, ids }
    }
}

// What reads this path from the copy, if anything can.
export function findRead(method: string, path: string) {
    const match = find(reads, method, path)
    if (!match) return
    return (book: Book, query: Query, body?: unknown) =>
        match.handler(book, match.ids, query, body)
}

export const canWrite = (method: string, path: string) =>
    // Older devices may still have copies to replay, but never queue new ones.
    `${method} ${path}` !== 'POST /transactions/copy-income' &&
    !!find(writes, method, path)

// The book with a change made, and what the API would answer. Throws Refused
// when the change isn't allowed, and leaves the given book as it was.
export function applyOp(book: Book, op: Op) {
    const match = find(writes, op.method, op.path)
    if (!match) throw new Refused('Not found.', 404)
    const change = { book: { ...book }, at: op.at, nextId: rowIds(op.id) }
    const reply = match.handler(change, match.ids, op.body)
    return { book: change.book, reply }
}

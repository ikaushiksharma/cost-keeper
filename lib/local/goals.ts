import { DEFAULT_CARRY } from '@/lib/goals'
import type {
    contributionRequest,
    goalPeriodRequest,
    goalRequest,
    newGoalRequest,
} from '@/lib/requests'
import { type Book, byId, dayFor, newTransaction } from './book'
import {
    type Change,
    mentioned,
    Refused,
    type Request,
    requireOwn,
    update,
} from './change'
import { add, compare, newest, type Query } from './query'
import { removeTransactions } from './remove'

const contributionsTo = (book: Book, goalId?: string) =>
    book.transactions.filter(
        (t) =>
            t.goalRole === 'contribution' &&
            t.goalId &&
            (!goalId || t.goalId === goalId)
    )

export function readGoals(book: Book, query: { id?: string; status?: string }) {
    const accounts = byId(book.accounts)
    const categories = byId(book.categories)
    const contributions = contributionsTo(book, query.id)
    return book.goals
        .filter(
            (goal) =>
                (!query.id || goal.id === query.id) &&
                (!query.status ||
                    query.status === 'all' ||
                    goal.status === query.status)
        )
        .sort(
            (a, b) =>
                a.sortOrder - b.sortOrder ||
                compare(a.createdAt ?? '', b.createdAt ?? '')
        )
        .map(({ userId, archivedAt, ...goal }) => ({
            ...goal,
            category:
                (goal.categoryId && categories.get(goal.categoryId)?.name) ||
                null,
            account:
                (goal.accountId && accounts.get(goal.accountId)?.name) || null,
            periods: book.goalPeriods
                .filter((period) => period.goalId === goal.id)
                .sort((a, b) => compare(a.startsOn, b.startsOn))
                .map(({ createdAt, ...period }) => {
                    const inside = contributions.filter(
                        (t) =>
                            t.goalId === goal.id &&
                            dayFor(t) >= period.startsOn &&
                            dayFor(t) <= period.endsOn
                    )
                    return {
                        ...period,
                        done: 0 - add(inside),
                        count: inside.length,
                    }
                }),
        }))
}

export function readGoalStats(book: Book, query: Query) {
    const months = new Map<
        string,
        { goalId: string; month: string; total: number; count: number }
    >()
    for (const row of contributionsTo(book, query.goalId)) {
        const month = dayFor(row).slice(0, 7)
        const goalId = row.goalId as string
        const key = `${month} ${goalId}`
        const total = months.get(key) ?? { goalId, month, total: 0, count: 0 }
        total.total -= row.amount
        total.count++
        months.set(key, total)
    }
    return [...months.values()].sort((a, b) => compare(a.month, b.month))
}

const MAX_CONTRIBUTIONS = 1000

export function readContributions(book: Book, goalId: string, query: Query) {
    if (!book.goals.some((goal) => goal.id === goalId)) return
    const accounts = byId(book.accounts)
    const categories = byId(book.categories)
    return contributionsTo(book, goalId)
        .filter(
            (t) =>
                (!query.from || dayFor(t) >= query.from) &&
                (!query.to || dayFor(t) <= query.to)
        )
        .sort(newest)
        .slice(0, MAX_CONTRIBUTIONS)
        .map((t) => ({
            id: t.id,
            date: t.date,
            payee: t.payee,
            notes: t.notes,
            amount: t.amount,
            account: accounts.get(t.accountId)?.name ?? '',
            accountId: t.accountId,
            category:
                (t.categoryId && categories.get(t.categoryId)?.name) || null,
            categoryId: t.categoryId,
        }))
}

export function createGoal(
    { book, nextId, at }: Change,
    { period, ...fields }: Request<typeof newGoalRequest>
) {
    requireOwn(book, fields, 400)
    const id = nextId()
    const categoryId = fields.categoryId || nextId()
    if (!fields.categoryId) addCategory(book, categoryId, fields.name)
    const goal = {
        id,
        userId: book.user,
        name: fields.name,
        kind: fields.kind,
        cadence: fields.cadence,
        carryOver: fields.carryOver ?? DEFAULT_CARRY[fields.kind],
        status: 'active' as const,
        categoryId,
        accountId: fields.accountId || null,
        notes: fields.notes || null,
        sortOrder: Math.max(-1, ...book.goals.map((g) => g.sortOrder)) + 1,
        createdAt: at,
        archivedAt: null,
    }
    book.goals = [...book.goals, goal]
    book.goalPeriods = [...book.goalPeriods, newPeriod(nextId(), id, period)]
    return { data: { id } }
}

function addCategory(book: Book, id: string, name: string) {
    const category = { id, name, userId: book.user, icon: null, color: null }
    book.categories = [...book.categories, category]
}

const newPeriod = (
    id: string,
    goalId: string,
    fields: Request<typeof goalPeriodRequest>
) => ({
    id,
    goalId,
    closedAt: null,
    createdAt: null,
    ...periodFields(fields),
})

const periodFields = (fields: Request<typeof goalPeriodRequest>) => ({
    startsOn: fields.startsOn,
    endsOn: fields.endsOn,
    targetAmount: fields.targetAmount,
    carryIn: fields.carryIn ?? 0,
    label: fields.label || null,
})

function findGoal(book: Book, id: string) {
    const goal = book.goals.find((g) => g.id === id)
    if (!goal) throw new Refused('Not found.', 404)
    return goal
}

export function editGoal(
    { book, at }: Change,
    id: string,
    fields: Request<typeof goalRequest>
) {
    requireOwn(book, fields, 400)
    book.goals = update(book.goals, id, {
        ...mentioned(fields),
        ...(fields.status && {
            archivedAt: fields.status === 'archived' ? at : null,
        }),
    })
    return { data: { id } }
}

export function reorderGoals({ book }: Change, ids: string[]) {
    book.goals = book.goals.map((goal) => {
        const position = ids.indexOf(goal.id)
        return position < 0 ? goal : { ...goal, sortOrder: position }
    })
    return { data: { updated: ids.length } }
}

// Contributions stay in the ledger as ordinary entries.
export function deleteGoal({ book }: Change, id: string) {
    findGoal(book, id)
    removeTransactions(book, (t) => t.goalId === id && t.goalRole === 'target')
    book.transactions = book.transactions.map((t) =>
        t.goalId === id
            ? {
                  ...t,
                  goalId: null,
                  goalRole: null,
                  source: t.linkedId ? 'transfer' : t.source,
              }
            : t
    )
    book.goalPeriods = book.goalPeriods.filter((p) => p.goalId !== id)
    book.goals = book.goals.filter((g) => g.id !== id)
    return { data: { id } }
}

function refuseOverlap(
    book: Book,
    goalId: string,
    range: { startsOn: string; endsOn: string },
    except?: string
) {
    const overlaps = book.goalPeriods.some(
        (p) =>
            p.goalId === goalId &&
            p.id !== except &&
            p.startsOn <= range.endsOn &&
            p.endsOn >= range.startsOn
    )
    if (overlaps)
        throw new Refused('This period overlaps another period of this goal.')
}

export function createPeriod(
    { book, nextId }: Change,
    goalId: string,
    fields: Request<typeof goalPeriodRequest>
) {
    findGoal(book, goalId)
    refuseOverlap(book, goalId, fields)
    const period = newPeriod(nextId(), goalId, fields)
    book.goalPeriods = [...book.goalPeriods, period]
    return { data: { id: period.id } }
}

export function editPeriod(
    { book }: Change,
    goalId: string,
    id: string,
    fields: Request<typeof goalPeriodRequest>
) {
    findGoal(book, goalId)
    refuseOverlap(book, goalId, fields, id)
    book.goalPeriods = update(book.goalPeriods, id, periodFields(fields))
    return { data: { id } }
}

export function deletePeriod({ book }: Change, goalId: string, id: string) {
    findGoal(book, goalId)
    if (!book.goalPeriods.some((p) => p.id === id && p.goalId === goalId))
        throw new Refused('Not found.', 404)
    book.goalPeriods = book.goalPeriods.filter((p) => p.id !== id)
    return { data: { id } }
}

export function contribute(
    { book, nextId }: Change,
    goalId: string,
    fields: Request<typeof contributionRequest>
) {
    const goal = findGoal(book, goalId)
    const accountId = fields.accountId || goal.accountId
    if (!accountId) throw new Refused('Pick an account for this contribution.')
    requireOwn(book, { accountId }, 400)
    const { destination } = fields
    if (
        destination &&
        (goal.kind === 'allowance' ||
            destination === accountId ||
            !book.accounts.some((a) => a.id === destination))
    )
        throw new Refused('Choose another account.')

    const id = nextId()
    const categoryId = goal.categoryId ?? nextId()
    const offsetId = destination ? nextId() : null
    if (!goal.categoryId) {
        addCategory(book, categoryId, goal.name)
        book.goals = update(book.goals, goalId, { categoryId })
    }
    // Money leaving your pocket toward the goal.
    const amount = fields.reverse ? fields.amount : -fields.amount
    const date = fields.date.toISOString()
    const added = [
        newTransaction({
            id,
            linkedId: offsetId,
            source: 'goals',
            amount,
            date,
            payee: fields.payee || goal.name,
            notes: fields.notes || null,
            accountId,
            categoryId,
            goalId,
            goalRole: 'contribution',
        }),
    ]
    if (destination && offsetId)
        added.push(
            newTransaction({
                id: offsetId,
                linkedId: id,
                source: 'goal-offset',
                amount: -amount,
                date,
                payee: goal.name,
                accountId: destination,
                categoryId,
            })
        )
    book.transactions = [...book.transactions, ...added]
    return { data: { id } }
}

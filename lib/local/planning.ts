import { today } from '@/lib/days'
import {
    calculatePlan,
    type GoalShare,
    monthEnd,
    nextDue,
    occurrences,
    type Schedule,
    stillToSave,
} from '@/lib/planning'
import type { planningRequest } from '@/lib/requests'
import { type Book, byId, classify, dayFor, newTransaction } from './book'
import {
    type Change,
    istMidnight,
    Refused,
    type Request,
    requireOwn,
    update,
} from './change'
import { compare, type Query } from './query'

const MAX_AMOUNT = 2147483647

export function readPlan(book: Book, query: Query) {
    const now = today()
    const month = query.month ?? now.slice(0, 7)
    const isCurrent = month === now.slice(0, 7)
    const accounts = byId(book.accounts)
    const { isAllowance, isExpense, isMovement } = classify(book)
    const inScope = (accountId: string) =>
        (!query.accountId || accountId === query.accountId) &&
        !(query.home && accounts.get(accountId)?.excludeFromHome)

    const rules = book.schedules
        .filter((rule) => inScope(rule.accountId))
        .sort((a, b) => compare(a.due, b.due))
        .map((rule) => ({
            rule,
            account: accounts.get(rule.accountId)?.name ?? '',
        }))
    const rows = book.transactions
        .filter(
            (t) =>
                dayFor(t).startsWith(month) &&
                inScope(t.accountId) &&
                !isMovement(t) &&
                t.goalRole !== 'target'
        )
        .map((t) => ({
            day: dayFor(t),
            amount: t.amount,
            source: t.source,
            goalId: isAllowance(t) ? null : t.goalId,
            isExpense: isExpense(t),
            categoryId: t.categoryId,
        }))
    return {
        now,
        month,
        rules,
        limits: book.budgets.filter((budget) => budget.month === month),
        plan: calculatePlan(
            rows,
            isCurrent ? rules.map(({ rule }) => rule) : [],
            isCurrent ? now : monthEnd(month),
            isCurrent ? stillToSave(goalShares(book, query, month), month) : 0
        ),
        automationConfigured: book.automation,
    }
}

// The same goals as lib/load-plan.ts, which has them in SQL.
function goalShares(book: Book, query: Query, month: string): GoalShare[] {
    const accounts = byId(book.accounts)
    const goals = byId(
        book.goals.filter(
            (goal) =>
                goal.status === 'active' &&
                goal.kind !== 'allowance' &&
                (!query.accountId || goal.accountId === query.accountId) &&
                !(
                    query.home &&
                    goal.accountId &&
                    accounts.get(goal.accountId)?.excludeFromHome
                )
        )
    )
    return book.goalPeriods
        .filter(
            (period) =>
                goals.has(period.goalId) &&
                period.startsOn <= monthEnd(month) &&
                period.endsOn >= `${month}-01`
        )
        .map((period) => {
            const saved = { before: 0, during: 0 }
            for (const t of book.transactions) {
                const day = dayFor(t)
                if (
                    t.goalId === period.goalId &&
                    t.goalRole === 'contribution' &&
                    day >= period.startsOn &&
                    day <= period.endsOn &&
                    day <= monthEnd(month)
                )
                    saved[day < `${month}-01` ? 'before' : 'during'] -= t.amount
            }
            return { ...period, ...saved }
        })
}

export function changePlan(
    change: Change,
    request: Request<typeof planningRequest>
) {
    const { book, nextId } = change
    if (request.action === 'budget') setBudget(book, request)
    else if (request.action === 'copy') copyBudgets(book, request)
    else if (request.action === 'save') saveSchedule(change, request)
    else {
        const rule = book.schedules.find((s) => s.id === request.id)
        if (rule?.revision !== request.revision) throw changedSchedule()
        if (request.action === 'delete')
            book.schedules = book.schedules.filter((s) => s !== rule)
        else if (request.action === 'pause' || request.action === 'resume')
            book.schedules = update(book.schedules, rule.id, {
                ...pauseOrResume(rule, request.action),
                revision: nextId(),
            })
        else
            recordDue(change, rule, {
                isPosting: request.action === 'post',
                amount: request.amount,
            })
    }
    return { ok: true }
}

const changedSchedule = () =>
    new Refused('This schedule changed. Refresh and retry.', 409)

const budgetId = (user: string, month: string, categoryId: string | null) =>
    JSON.stringify([user, month, categoryId])

function setBudget(
    book: Book,
    request: { month: string; categoryId: string | null; amount: number | null }
) {
    const { month, categoryId, amount } = request
    requireOwn(book, { categoryId }, 400)
    const id = budgetId(book.user, month, categoryId)
    book.budgets = book.budgets.filter((budget) => budget.id !== id)
    if (amount !== null)
        book.budgets.push({ id, month, categoryId, amount, userId: book.user })
}

function copyBudgets(book: Book, request: { month: string; roll: boolean }) {
    const [year, number] = request.month.split('-').map(Number)
    const previous =
        number === 1
            ? `${year - 1}-12`
            : `${year}-${String(number - 1).padStart(2, '0')}`
    const prior = book.budgets.filter((budget) => budget.month === previous)
    if (!prior.length) throw new Refused('No budgets in the previous month.')
    const { isExpense } = classify(book)
    const spending = book.transactions.filter(
        (t) => dayFor(t).startsWith(previous) && isExpense(t)
    )
    const leftOf = (budget: (typeof prior)[number]) => {
        const spent = spending
            .filter(
                (t) => !budget.categoryId || t.categoryId === budget.categoryId
            )
            .reduce((total, t) => total - t.amount, 0)
        return Math.max(0, budget.amount - Math.max(0, spent))
    }
    const copies = prior.map((budget) => ({
        ...budget,
        id: budgetId(book.user, request.month, budget.categoryId),
        month: request.month,
        amount: budget.amount + (request.roll ? leftOf(budget) : 0),
    }))
    if (copies.some((budget) => budget.amount > MAX_AMOUNT))
        throw new Refused('Rolled budget exceeds the supported amount.')
    const existing = byId(book.budgets)
    book.budgets = [
        ...book.budgets,
        ...copies.filter((budget) => !existing.has(budget.id)),
    ]
}

function saveSchedule(
    { book, nextId }: Change,
    request: Extract<Request<typeof planningRequest>, { action: 'save' }>
) {
    const { action, target, ...fields } = request
    if (
        fields.due < '2000-01-01' ||
        fields.due > '2099-12-31' ||
        (fields.until && fields.until < fields.due) ||
        (fields.subscription && fields.amount > 0)
    )
        throw new Refused('Check the dates and subscription amount.')
    requireOwn(book, fields, 400)
    const revision = nextId()
    const anchor = Number(fields.due.slice(-2))
    if (!target) {
        book.schedules = [
            ...book.schedules,
            {
                ...fields,
                revision,
                anchor,
                id: nextId(),
                userId: book.user,
                paused: false,
            },
        ]
        return
    }
    const rule = book.schedules.find((s) => s.id === target.id)
    if (rule?.revision !== target.revision) throw changedSchedule()
    book.schedules = update(book.schedules, rule.id, {
        ...fields,
        revision,
        // Keeps the 31st through a short month the payment is waiting in.
        anchor: rule.due === fields.due ? rule.anchor : anchor,
    })
}

function pauseOrResume(rule: Schedule, action: 'pause' | 'resume') {
    let { due } = rule
    if (action === 'resume' && rule.automatic)
        while (due < today()) due = nextDue(rule, due)
    if (action === 'resume' && rule.until && rule.until < due)
        throw new Refused('Extend the end date first.')
    return { due, paused: action === 'pause' }
}

function recordDue(
    { book, nextId }: Change,
    rule: Schedule,
    { isPosting, amount }: { isPosting: boolean; amount?: number }
) {
    if (
        rule.paused ||
        !occurrences(rule, rule.due).length ||
        (isPosting && rule.due > today())
    )
        throw new Refused('This payment is not due.')
    const due = nextDue(rule, rule.due)
    book.schedules = update(book.schedules, rule.id, {
        revision: nextId(),
        due,
        paused: !!rule.until && due > rule.until,
    })
    if (!isPosting) return
    const payment = newTransaction({
        id: nextId(),
        date: istMidnight(rule.due),
        amount: amount ? Math.sign(rule.amount) * amount : rule.amount,
        payee: rule.name,
        accountId: rule.accountId,
        categoryId: rule.categoryId,
        source: 'recurring',
    })
    book.transactions = [...book.transactions, payment]
}

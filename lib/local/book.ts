import type {
    accounts,
    budgets,
    categories,
    goalPeriods,
    goals,
    merchantRules,
    reimbursements,
    schedules,
    settings,
    transactions,
} from '@/db/schema'
import type { Chunk } from '@/lib/ops'

// Rows as they arrive from the server: the same, with times as text.
type Row<T> = {
    [K in keyof T]: T[K] extends Date
        ? string
        : T[K] extends Date | null
          ? string | null
          : T[K]
}
export type Transaction = Omit<
    Row<typeof transactions.$inferSelect>,
    'categoryId'
> & {
    // Empty for transfers, and once its category is deleted.
    categoryId: string | null
}

// Everything one person has in CostKeeper. It is never changed in place, so an
// older one stays valid.
export type Book = {
    user: string
    automation: boolean
    accounts: Row<typeof accounts.$inferSelect>[]
    categories: Row<typeof categories.$inferSelect>[]
    goals: Row<typeof goals.$inferSelect>[]
    goalPeriods: Row<typeof goalPeriods.$inferSelect>[]
    transactions: Transaction[]
    schedules: Row<typeof schedules.$inferSelect>[]
    budgets: Row<typeof budgets.$inferSelect>[]
    reimbursements: Row<typeof reimbursements.$inferSelect>[]
    merchantRules: Row<typeof merchantRules.$inferSelect>[]
    settings: Row<typeof settings.$inferSelect>[]
}

export type Tables = Omit<Book, 'user' | 'automation'>

export function toBook(
    user: string,
    automation: boolean,
    chunks: Iterable<Chunk>
): Book {
    const tables: Tables = {
        accounts: [],
        categories: [],
        goals: [],
        goalPeriods: [],
        transactions: [],
        schedules: [],
        budgets: [],
        reimbursements: [],
        merchantRules: [],
        settings: [],
    }
    for (const { key, rows } of chunks) {
        // Transactions come a month at a time.
        const table = tables[key.split(':')[0] as keyof Tables] as
            | unknown[]
            | undefined
        for (const row of rows) table?.push(row)
    }
    return { user, automation, ...tables }
}

const IST_OFFSET = 330 * 60_000
const days = new WeakMap<Transaction, string>()

// The calendar day of a transaction in India, which has one fixed offset. Kept
// for each row, because every screen asks for it on every row.
export function dayFor(row: Transaction) {
    let day = days.get(row)
    if (!day) {
        const time = new Date(row.date).getTime() + IST_OFFSET
        day = new Date(time).toISOString().slice(0, 10)
        days.set(row, day)
    }
    return day
}

export const byId = <T extends { id: string }>(rows: T[]) =>
    new Map(rows.map((row) => [row.id, row]))

const MOVEMENTS = ['transfer', 'adjustment', 'goal-offset']
const RETURNS = ['refund', 'reimbursement']

// The same rules as lib/ledger.ts, which has them in SQL.
export function classify(book: Book) {
    const allowances = new Set(
        book.goals.filter((g) => g.kind === 'allowance').map((g) => g.id)
    )
    const isFlow = (t: Transaction) =>
        !MOVEMENTS.includes(t.source) &&
        t.goalRole !== 'target' &&
        (!t.goalId || allowances.has(t.goalId))
    const isIncome = (t: Transaction) =>
        isFlow(t) && t.amount > 0 && !RETURNS.includes(t.source) && !t.goalId
    return {
        isAllowance: (t: Transaction) => !!t.goalId && allowances.has(t.goalId),
        isMovement: (t: Transaction) => MOVEMENTS.includes(t.source),
        isFlow,
        isIncome,
        isExpense: (t: Transaction) => isFlow(t) && !isIncome(t),
    }
}

type NewTransaction = Pick<
    Transaction,
    'id' | 'date' | 'amount' | 'accountId' | 'categoryId' | 'source'
> &
    Partial<Transaction>

export const newTransaction = (fields: NewTransaction): Transaction => ({
    linkedId: null,
    returned: 0,
    payee: null,
    notes: null,
    goalId: null,
    goalRole: null,
    ...fields,
})

// Entries that belong to something else, so they aren't edited on their own.
export const FIXED_SOURCES = [
    'adjustment',
    'reimbursement',
    'refund',
    'goal-offset',
    'transfer',
]

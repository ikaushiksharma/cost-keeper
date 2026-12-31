import { format, parseISO, subDays } from 'date-fns'
import { and, eq, gte, lte, isNull, ne, or, sql } from 'drizzle-orm'
import {
    accounts,
    budgets,
    goalPeriods,
    goals,
    schedules,
    transactions,
} from '@/db/schema'
import { db } from '@/db/drizzle'
import { transactionDay } from './transaction-day'
import { allowance, expense, movement } from './ledger'
import { calculatePlan, monthEnd, stillToSave } from './planning'

// What went into the goal of the row from one day through another.
const savedBetween = (from: string, to: string) =>
    sql`(select coalesce(sum(-${transactions.amount}::bigint),0) from ${transactions} where ${transactions.goalId}=${goals.id} and ${transactions.goalRole}='contribution' and ${transactionDay} between greatest(${goalPeriods.startsOn},${from}::date) and least(${goalPeriods.endsOn},${to}::date))`.mapWith(
        Number
    )

export async function loadPlan(
    user: string,
    now: string,
    month = now.slice(0, 7),
    accountId?: string,
    home?: string
) {
    const scope = and(
        eq(accounts.userId, user),
        home ? eq(accounts.excludeFromHome, false) : undefined,
        accountId ? eq(accounts.id, accountId) : undefined
    )
    const first = `${month}-01`
    const last = monthEnd(month)
    const dayBefore = format(subDays(parseISO(first), 1), 'yyyy-MM-dd')
    const [rules, rows, limits, shares] = await db.batch([
        db
            .select({ rule: schedules, account: accounts.name })
            .from(schedules)
            .innerJoin(accounts, eq(schedules.accountId, accounts.id))
            .where(and(eq(schedules.userId, user), scope))
            .orderBy(schedules.due),
        db
            .select({
                day: sql<string>`to_char(${transactionDay},'YYYY-MM-DD')`,
                amount: transactions.amount,
                source: transactions.source,
                goalId: sql<
                    string | null
                >`case when ${allowance} then null else ${transactions.goalId} end`,
                isExpense: expense.mapWith(Boolean),
                categoryId: transactions.categoryId,
            })
            .from(transactions)
            .innerJoin(accounts, eq(transactions.accountId, accounts.id))
            .where(
                and(
                    scope,
                    sql`not (${movement})`,
                    or(
                        isNull(transactions.goalRole),
                        ne(transactions.goalRole, 'target')
                    ),
                    gte(transactionDay, first),
                    lte(transactionDay, last)
                )
            ),
        db
            .select()
            .from(budgets)
            .where(and(eq(budgets.userId, user), eq(budgets.month, month))),
        db
            .select({
                startsOn: goalPeriods.startsOn,
                endsOn: goalPeriods.endsOn,
                targetAmount: goalPeriods.targetAmount,
                carryIn: goalPeriods.carryIn,
                before: savedBetween('2000-01-01', dayBefore),
                during: savedBetween(first, last),
            })
            .from(goalPeriods)
            .innerJoin(goals, eq(goalPeriods.goalId, goals.id))
            .leftJoin(accounts, eq(goals.accountId, accounts.id))
            .where(
                and(
                    eq(goals.userId, user),
                    eq(goals.status, 'active'),
                    // An allowance is a cap on spending, not money to put away.
                    ne(goals.kind, 'allowance'),
                    lte(goalPeriods.startsOn, last),
                    gte(goalPeriods.endsOn, first),
                    home
                        ? sql`${accounts.excludeFromHome} is not true`
                        : undefined,
                    accountId ? eq(goals.accountId, accountId) : undefined
                )
            ),
    ])
    const isCurrent = month === now.slice(0, 7)
    const plan = calculatePlan(
        rows,
        isCurrent ? rules.map((r) => r.rule) : [],
        isCurrent ? now : last,
        isCurrent ? stillToSave(shares, month) : 0
    )
    return { rules, limits, plan }
}

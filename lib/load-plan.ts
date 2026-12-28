import { and, eq, gte, lte, isNull, ne, or, sql } from 'drizzle-orm'
import { accounts, budgets, schedules, transactions } from '@/db/schema'
import { db } from '@/db/drizzle'
import { transactionDay } from './transaction-day'
import { allowance, expense, movement } from './ledger'
import { calculatePlan, monthEnd } from './planning'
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
    const [rules, rows, limits] = await db.batch([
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
                    gte(transactionDay, `${month}-01`),
                    lte(transactionDay, monthEnd(month))
                )
            ),
        db
            .select()
            .from(budgets)
            .where(and(eq(budgets.userId, user), eq(budgets.month, month))),
    ])
    const asOf = month === now.slice(0, 7) ? now : monthEnd(month)
    const plan = calculatePlan(
        rows,
        month === now.slice(0, 7) ? rules.map((r) => r.rule) : [],
        asOf
    )
    return { rules, limits, plan }
}

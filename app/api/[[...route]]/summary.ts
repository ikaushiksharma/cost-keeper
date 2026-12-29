import { flow, expense, netIncome, netExpense } from '@/lib/ledger'
import { db } from '@/db/drizzle'
import { accounts, categories, goals, transactions } from '@/db/schema'
import { today } from '@/lib/days'
import { transactionDay as day } from '@/lib/transaction-day'
import { periodBefore } from '@/lib/reports'
import { fillMissingDays } from '@/lib/utils'
import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import { zValidator } from '@hono/zod-validator'
import { format, parseISO, startOfMonth } from 'date-fns'
import { and, desc, eq, gte, lte, sql, sum } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'

const app = new Hono().get(
    '/',
    clerkMiddleware(),
    zValidator(
        'query',
        z.object({
            from: z.string().optional(),
            to: z.string().optional(),
            accountId: z.string().optional(),
        })
    ),
    async (ctx) => {
        const auth = getAuth(ctx)
        const { from, to, accountId } = ctx.req.valid('query')

        if (!auth?.userId) {
            return ctx.json({ error: 'Unauthorized.' }, 401)
        }

        // The ledger stores UTC instants. Use the same calendar day as goals
        // for both the inclusive filter and the daily aggregates.
        const startDate = from
            ? parseISO(from)
            : startOfMonth(parseISO(today()))
        const endDate = parseISO(to || today())

        const period = {
            from: format(startDate, 'yyyy-MM-dd'),
            to: format(endDate, 'yyyy-MM-dd'),
        }
        const during = (range: typeof period) =>
            and(
                eq(accounts.userId, auth.userId),
                eq(accounts.excludeFromHome, false),
                accountId ? eq(transactions.accountId, accountId) : undefined,
                flow,
                gte(day, range.from),
                lte(day, range.to)
            )
        const summaryFilter = during(period)

        // Check all dates so a mixed-use account stays selectable even in a
        // month when its only activity was a goal contribution.
        const goalOnlyAccounts = db
            .select({ id: accounts.id })
            .from(accounts)
            .leftJoin(transactions, eq(transactions.accountId, accounts.id))
            .where(eq(accounts.userId, auth.userId))
            .groupBy(accounts.id)
            .having(sql`
                count(${transactions.id}) = count(${transactions.goalId}) and not exists(select 1 from goals g where g.account_id=${accounts.id} and g.kind='allowance') and not exists(select 1 from transactions x join goals g on x.goal_id=g.id where x.account_id=${accounts.id} and g.kind='allowance')
                and (
                    count(${transactions.goalId}) > 0
                    or exists (
                        select 1 from ${goals}
                        where ${goals.accountId} = ${accounts.id}
                        and ${goals.userId} = ${auth.userId}
                    )
                )
            `)

        const periodTotals = db
            .select({
                income: netIncome.mapWith(Number),
                expenses: sql`-${netExpense}`.mapWith(Number),
                remaining: sum(transactions.amount).mapWith(Number),
            })
            .from(transactions)
            .innerJoin(accounts, eq(transactions.accountId, accounts.id))
            .where(summaryFilter)

        const previousTotals = db
            .select({
                income: netIncome.mapWith(Number),
                expenses: netExpense.mapWith(Number),
            })
            .from(transactions)
            .innerJoin(accounts, eq(transactions.accountId, accounts.id))
            .where(during(periodBefore(period.from, period.to)))

        const categoryTotals = db
            .select({
                id: categories.id,
                color: categories.color,
                icon: categories.icon,
                name: sql<string>`coalesce(${categories.name}, 'Uncategorized')`,
                value: netExpense.mapWith(Number),
            })
            .from(transactions)
            .innerJoin(accounts, eq(transactions.accountId, accounts.id))
            .leftJoin(categories, eq(transactions.categoryId, categories.id))
            .where(and(summaryFilter, expense))
            .groupBy(categories.id)
            .having(sql`${netExpense}>0`)
            .orderBy(desc(netExpense))

        const dailyTotals = db
            .select({
                date: sql<string>`to_char(${day}, 'YYYY-MM-DD')`,
                income: netIncome.mapWith(Number),
                expenses: netExpense.mapWith(Number),
            })
            .from(transactions)
            .innerJoin(accounts, eq(transactions.accountId, accounts.id))
            .where(summaryFilter)
            .groupBy(day)
            .orderBy(day)

        const [
            [currentPeriod],
            [previousPeriod],
            goalAccounts,
            categoryTotalsResult,
            activeDays,
        ] = await Promise.all([
            periodTotals,
            previousTotals,
            goalOnlyAccounts,
            categoryTotals,
            dailyTotals,
        ])
        const days = fillMissingDays(activeDays, startDate, endDate)
        return ctx.json({
            data: {
                goalOnlyAccountIds: goalAccounts.map((account) => account.id),
                remainingAmount: currentPeriod.remaining,
                incomeAmount: currentPeriod.income,
                expensesAmount: currentPeriod.expenses,
                previous: {
                    income: previousPeriod.income ?? 0,
                    expenses: previousPeriod.expenses ?? 0,
                },
                categories: categoryTotalsResult,
                days,
            },
        })
    }
)

export default app

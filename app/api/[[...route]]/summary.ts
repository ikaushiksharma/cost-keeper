import { db } from '@/db/drizzle'
import { accounts, categories, goals, transactions } from '@/db/schema'
import { APP_TIME_ZONE } from '@/lib/goals'
import { fillMissingDays } from '@/lib/utils'
import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import { zValidator } from '@hono/zod-validator'
import { format, parseISO, startOfMonth } from 'date-fns'
import { and, desc, eq, gte, isNull, lt, lte, sql, sum } from 'drizzle-orm'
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
        const today = new Intl.DateTimeFormat('en-CA', {
            timeZone: APP_TIME_ZONE,
        }).format(new Date())
        const startDate = from ? parseISO(from) : startOfMonth(parseISO(today))
        const endDate = parseISO(to || today)
        const day = sql`(${transactions.date} at time zone 'UTC' at time zone ${sql.raw(`'${APP_TIME_ZONE}'`)})::date`

        const summaryFilter = and(
            eq(accounts.userId, auth.userId),
            eq(accounts.excludeFromHome, false),
            accountId ? eq(transactions.accountId, accountId) : undefined,
            isNull(transactions.goalId),
            gte(day, format(startDate, 'yyyy-MM-dd')),
            lte(day, format(endDate, 'yyyy-MM-dd'))
        )

        // Check all dates so a mixed-use account stays selectable even in a
        // month when its only activity was a goal contribution.
        const goalOnlyAccounts = db
            .select({ id: accounts.id })
            .from(accounts)
            .leftJoin(transactions, eq(transactions.accountId, accounts.id))
            .where(eq(accounts.userId, auth.userId))
            .groupBy(accounts.id)
            .having(sql`
                count(${transactions.id}) = count(${transactions.goalId})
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
                income: sql`SUM(CASE WHEN ${transactions.amount} >= 0 THEN ${transactions.amount} ELSE 0 END)`.mapWith(
                    Number
                ),
                expenses:
                    sql`SUM(CASE WHEN ${transactions.amount} < 0 THEN ${transactions.amount} ELSE 0 END)`.mapWith(
                        Number
                    ),
                remaining: sum(transactions.amount).mapWith(Number),
            })
            .from(transactions)
            .innerJoin(accounts, eq(transactions.accountId, accounts.id))
            .where(summaryFilter)

        const categoryTotals = db
            .select({
                name: sql<string>`coalesce(${categories.name}, 'Uncategorized')`,
                value: sql`SUM(ABS(${transactions.amount}))`.mapWith(Number),
            })
            .from(transactions)
            .innerJoin(accounts, eq(transactions.accountId, accounts.id))
            .leftJoin(categories, eq(transactions.categoryId, categories.id))
            .where(and(summaryFilter, lt(transactions.amount, 0)))
            .groupBy(categories.name)
            .orderBy(desc(sql`SUM(ABS(${transactions.amount}))`))

        const dailyTotals = db
            .select({
                date: sql<string>`to_char(${day}, 'YYYY-MM-DD')`,
                income: sql`SUM(CASE WHEN ${transactions.amount} >= 0 THEN ${transactions.amount} ELSE 0 END)`.mapWith(
                    Number
                ),
                expenses:
                    sql`SUM(CASE WHEN ${transactions.amount} < 0 THEN ABS(${transactions.amount}) ELSE 0 END)`.mapWith(
                        Number
                    ),
            })
            .from(transactions)
            .innerJoin(accounts, eq(transactions.accountId, accounts.id))
            .where(summaryFilter)
            .groupBy(day)
            .orderBy(day)

        const [
            [currentPeriod],
            goalAccounts,
            categoryTotalsResult,
            activeDays,
        ] = await Promise.all([
            periodTotals,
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
                categories: categoryTotalsResult,
                days,
            },
        })
    }
)

export default app

import { db } from '@/db/drizzle'
import { accounts, categories, goals, transactions } from '@/db/schema'
import { fillMissingDays } from '@/lib/utils'
import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import { zValidator } from '@hono/zod-validator'
import { parse, startOfMonth } from 'date-fns'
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

        const defaultTo = new Date()
        const defaultFrom = startOfMonth(defaultTo)
        const startDate = from
            ? parse(from, 'yyyy-MM-dd', new Date())
            : defaultFrom
        const endDate = to ? parse(to, 'yyyy-MM-dd', new Date()) : defaultTo

        const summaryFilter = and(
            eq(accounts.userId, auth.userId),
            eq(accounts.excludeFromHome, false),
            accountId ? eq(transactions.accountId, accountId) : undefined,
            isNull(transactions.goalId),
            gte(transactions.date, startDate),
            lte(transactions.date, endDate)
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

        const [[currentPeriod], goalAccounts] = await Promise.all([
            periodTotals,
            goalOnlyAccounts,
        ])

        const category = await db
            .select({
                name: categories.name,
                value: sql`SUM(ABS(${transactions.amount}))`.mapWith(Number),
            })
            .from(transactions)
            .innerJoin(accounts, eq(transactions.accountId, accounts.id))
            .innerJoin(categories, eq(transactions.categoryId, categories.id))
            .where(and(summaryFilter, lt(transactions.amount, 0)))
            .groupBy(categories.name)
            .orderBy(desc(sql`SUM(ABS(${transactions.amount}))`))

        const topCategories = category.slice(0, 4)
        const otherCategories = category.slice(4)
        const otherSum = otherCategories.reduce(
            (sum, current) => sum + current.value,
            0
        )

        const finalCategories = topCategories

        if (otherCategories.length > 0)
            finalCategories.push({ name: 'Other', value: otherSum })

        const activeDays = await db
            .select({
                date: transactions.date,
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
            .groupBy(transactions.date)
            .orderBy(transactions.date)

        const days = fillMissingDays(activeDays, startDate, endDate)
        return ctx.json({
            data: {
                goalOnlyAccountIds: goalAccounts.map((account) => account.id),
                remainingAmount: currentPeriod.remaining,
                incomeAmount: currentPeriod.income,
                expensesAmount: currentPeriod.expenses,
                categories: finalCategories,
                days,
            },
        })
    }
)

export default app

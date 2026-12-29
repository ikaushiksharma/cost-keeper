import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import { zValidator } from '@hono/zod-validator'
import { and, eq, gte, lte, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { db } from '@/db/drizzle'
import { accounts, categories, transactions as t } from '@/db/schema'
import { today } from '@/lib/days'
import { transactionDay } from '@/lib/transaction-day'
import { flow, income } from '@/lib/ledger'
import { report, ranges } from '@/lib/reports'

export default new Hono().get(
    '/',
    clerkMiddleware(),
    zValidator(
        'query',
        z.object({
            month: z
                .string()
                .regex(/^20\d\d-(0[1-9]|1[012])$/)
                .optional(),
            annual: z.enum(['1', '0']).optional(),
            accountId: z.string().optional(),
        })
    ),
    async (c) => {
        const user = getAuth(c)?.userId
        if (!user) return c.json({ error: 'Unauthorized' }, 401)
        const now = today()
        const {
            month = now.slice(0, 7),
            annual,
            accountId,
        } = c.req.valid('query')
        if (month > now.slice(0, 7))
            return c.json({ error: 'Choose a current or previous month.' }, 400)
        const year = annual === '1'
        const { selected, before, yearAgo } = ranges(month, now, year)
        const entries = await db
            .select({
                id: t.id,
                day: sql<string>`to_char(${transactionDay},'YYYY-MM-DD')`,
                amount: t.amount,
                payee: t.payee,
                category: categories.name,
                creditFor: t.linkedId,
                isIncome: income.mapWith(Boolean),
            })
            .from(t)
            .innerJoin(accounts, eq(t.accountId, accounts.id))
            .leftJoin(categories, eq(categories.id, t.categoryId))
            .where(
                and(
                    eq(accounts.userId, user),
                    accountId ? eq(t.accountId, accountId) : undefined,
                    flow,
                    gte(transactionDay, year ? before.from : yearAgo.from),
                    lte(transactionDay, selected.to)
                )
            )
        return c.json({ data: report(entries, month, now, year) })
    }
)

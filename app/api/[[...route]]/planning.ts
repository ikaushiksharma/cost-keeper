import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import { zValidator } from '@hono/zod-validator'
import { createId } from '@paralleldrive/cuid2'
import { and, eq, gte, lte, ne, or, isNull, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { addMonths, format, parseISO } from 'date-fns'
import { allowance, movement, expense } from '@/lib/ledger'
import { db } from '@/db/drizzle'
import {
    accounts,
    budgets,
    categories,
    schedules,
    transactions,
} from '@/db/schema'
import { ownsRows } from '@/lib/ownership'
import { calculatePlan, monthEnd, nextDue, occurrences } from '@/lib/planning'
import { today, transactionDay } from '@/lib/transaction-day'
import { advance } from '@/lib/schedule-posting'

const month = z.string().regex(/^20\d\d-(0[1-9]|1[012])$/)
const amount = z.int().positive().max(2147483647)
const id = z.string().min(1).max(128)
const target = z.object({ id, revision: id })
const input = z.discriminatedUnion('action', [
    z.object({
        action: z.literal('save'),
        target: target.optional(),
        name: z.string().trim().min(1).max(120),
        amount: amount.or(z.int().negative().min(-2147483647)),
        accountId: id,
        categoryId: id,
        due: z.iso.date(),
        until: z.iso.date().nullable(),
        frequency: z.int().min(1).max(365),
        unit: z.enum(['day', 'week', 'month', 'year']),
        automatic: z.boolean(),
        subscription: z.boolean(),
    }),
    target.extend({
        action: z.enum(['pause', 'resume', 'skip', 'delete', 'post']),
        amount: amount.optional(),
    }),
    z.object({
        action: z.literal('budget'),
        month,
        amount: amount.nullable(),
        categoryId: id.nullable(),
    }),
    z.object({ action: z.literal('copy'), month, roll: z.boolean() }),
])
function previous(month: string) {
    return format(addMonths(parseISO(`${month}-01`), -1), 'yyyy-MM')
}
function budgetId(user: string, month: string, category: string | null) {
    return JSON.stringify([user, month, category])
}

const app = new Hono()
    .use('*', clerkMiddleware())
    .get(
        '/',
        zValidator(
            'query',
            z.object({
                month: month.optional(),
                accountId: z.string().optional(),
                home: z.string().optional(),
            })
        ),
        async (c) => {
            const user = getAuth(c)?.userId
            if (!user) return c.json({ error: 'Unauthorized' }, 401)
            const now = today()
            const {
                month = now.slice(0, 7),
                accountId,
                home,
            } = c.req.valid('query')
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
                    .innerJoin(
                        accounts,
                        eq(transactions.accountId, accounts.id)
                    )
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
                    .where(
                        and(eq(budgets.userId, user), eq(budgets.month, month))
                    ),
            ])
            const asOf = month === now.slice(0, 7) ? now : monthEnd(month)
            const plan = calculatePlan(
                rows,
                month === now.slice(0, 7) ? rules.map((r) => r.rule) : [],
                asOf
            )
            return c.json({
                data: {
                    now,
                    month,
                    rules,
                    limits,
                    plan,
                    automationConfigured: !!process.env.CRON_SECRET,
                },
            })
        }
    )
    .post('/', zValidator('json', input), async (c) => {
        const user = getAuth(c)?.userId
        if (!user) return c.json({ error: 'Unauthorized' }, 401)
        const body = c.req.valid('json')
        const conflict = () =>
            c.json({ error: 'This schedule changed. Refresh and retry.' }, 409)
        if (body.action === 'budget') {
            const { amount, categoryId, month } = body
            if (!(await ownsRows(categories, user, categoryId)))
                return c.json({ error: 'Invalid category' }, 400)
            const id = budgetId(user, month, categoryId)
            if (amount === null)
                await db.delete(budgets).where(eq(budgets.id, id))
            else
                await db
                    .insert(budgets)
                    .values({ id, month, categoryId, amount, userId: user })
                    .onConflictDoUpdate({ target: budgets.id, set: { amount } })
        } else if (body.action === 'copy') {
            const prev = previous(body.month)
            const prior = await db
                .select()
                .from(budgets)
                .where(and(eq(budgets.userId, user), eq(budgets.month, prev)))
            if (!prior.length)
                return c.json(
                    { error: 'No budgets in the previous month.' },
                    400
                )
            const rows = await db
                .select({
                    categoryId: transactions.categoryId,
                    amount: transactions.amount,
                })
                .from(transactions)
                .innerJoin(accounts, eq(transactions.accountId, accounts.id))
                .where(
                    and(
                        eq(accounts.userId, user),
                        gte(transactionDay, `${prev}-01`),
                        lte(transactionDay, monthEnd(prev)),
                        expense
                    )
                )
            const values = prior.map(({ categoryId, amount }) => {
                const spent = rows.reduce(
                    (total, row) =>
                        !categoryId || row.categoryId === categoryId
                            ? total - row.amount
                            : total,
                    0
                )
                return {
                    id: budgetId(user, body.month, categoryId),
                    userId: user,
                    month: body.month,
                    categoryId,
                    amount:
                        amount +
                        (body.roll
                            ? Math.max(0, amount - Math.max(0, spent))
                            : 0),
                }
            })
            if (values.some((v) => v.amount > 2147483647))
                return c.json(
                    { error: 'Rolled budget exceeds the supported amount.' },
                    400
                )
            await db.insert(budgets).values(values).onConflictDoNothing()
        } else if (body.action === 'save') {
            const { action, target, ...fields } = body
            if (
                fields.due < '2000-01-01' ||
                fields.due > '2099-12-31' ||
                (fields.until && fields.until < fields.due) ||
                (fields.subscription && fields.amount > 0)
            )
                return c.json(
                    { error: 'Check the dates and subscription amount.' },
                    400
                )
            if (
                !(await ownsRows(accounts, user, fields.accountId)) ||
                !(await ownsRows(categories, user, fields.categoryId))
            )
                return c.json({ error: 'Invalid account or category.' }, 400)
            const values = {
                ...fields,
                revision: createId(),
                anchor: Number(fields.due.slice(-2)),
            }
            if (target) {
                const result = await db
                    .update(schedules)
                    .set({
                        ...values,
                        anchor: sql`case when due=${fields.due}::date then anchor else ${values.anchor}::int end`,
                    })
                    .where(
                        and(
                            eq(schedules.id, target.id),
                            eq(schedules.revision, target.revision),
                            eq(schedules.userId, user)
                        )
                    )
                    .returning()
                if (!result.length) return conflict()
            } else
                await db.insert(schedules).values({
                    ...values,
                    id: createId(),
                    userId: user,
                    paused: false,
                })
        } else {
            const where = and(
                eq(schedules.userId, user),
                eq(schedules.id, body.id),
                eq(schedules.revision, body.revision)
            )
            const [rule] = await db.select().from(schedules).where(where)
            if (!rule) return conflict()
            if (body.action === 'delete') {
                if (
                    !(await db.delete(schedules).where(where).returning())
                        .length
                )
                    return conflict()
            } else if (body.action === 'pause' || body.action === 'resume') {
                let due = rule.due
                if (body.action === 'resume' && rule.automatic) {
                    while (due < today()) due = nextDue(rule, due)
                }
                if (body.action === 'resume' && rule.until && rule.until < due)
                    return c.json({ error: 'Extend the end date first.' }, 400)
                if (
                    !(
                        await db
                            .update(schedules)
                            .set({
                                due,
                                paused: body.action === 'pause',
                                revision: createId(),
                            })
                            .where(where)
                            .returning()
                    ).length
                )
                    return conflict()
            } else {
                if (
                    rule.paused ||
                    !occurrences(rule, rule.due).length ||
                    (body.action === 'post' && rule.due > today())
                )
                    return c.json({ error: 'This payment is not due.' }, 400)
                const amount = body.amount
                    ? Math.sign(rule.amount) * body.amount
                    : rule.amount
                if (
                    !(await advance(
                        rule,
                        [rule.due],
                        body.action === 'skip' ? null : amount
                    ))
                )
                    return conflict()
            }
        }
        return c.json({ ok: true })
    })
export default app

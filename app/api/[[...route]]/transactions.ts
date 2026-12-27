import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import { zValidator } from '@hono/zod-validator'
import { createId } from '@paralleldrive/cuid2'
import { endOfMonth, format, parseISO, startOfMonth, subMonths } from 'date-fns'
import {
    and,
    desc,
    eq,
    gt,
    gte,
    inArray,
    isNull,
    lte,
    ne,
    or,
    sql,
} from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'

import { db } from '@/db/drizzle'
import {
    accounts,
    categories,
    goals,
    insertTransactionSchema,
    transactions,
} from '@/db/schema'
import { parseTransactionMessage } from '@/lib/gemini'
import { ownsRows } from '@/lib/ownership'
import { today, transactionDay } from '@/lib/transaction-day'

const DEFAULT_PAGE_SIZE = 20

// Goal links are only written by the goals API, which checks the goal belongs
// to the user. Generic writes must not be able to attach rows to any goal.
const writableTransactionSchema = insertTransactionSchema.omit({
    id: true,
    goalId: true,
    goalRole: true,
})

const app = new Hono()
    .get(
        '/',
        zValidator(
            'query',
            z.object({
                from: z.string().optional(),
                to: z.string().optional(),
                accountId: z.string().optional(),
                limit: z.string().optional(),
                offset: z.string().optional(),
            })
        ),
        clerkMiddleware(),
        async (ctx) => {
            const auth = getAuth(ctx)
            const { from, to, accountId, limit, offset } =
                ctx.req.valid('query')

            if (!auth?.userId) {
                return ctx.json({ error: 'Unauthorized.' }, 401)
            }

            // Calendar days, both inclusive, as on the dashboard.
            const lastDay = to || today()
            const firstDay = from || `${today().slice(0, 8)}01`

            const pageSize = limit ? parseInt(limit, 10) : DEFAULT_PAGE_SIZE
            const pageOffset = offset ? parseInt(offset, 10) : 0

            const data = await db
                .select({
                    id: transactions.id,
                    date: transactions.date,
                    category: categories.name,
                    categoryId: transactions.categoryId,
                    payee: transactions.payee,
                    amount: transactions.amount,
                    notes: transactions.notes,
                    account: accounts.name,
                    accountId: transactions.accountId,
                    goal: goals.name,
                    goalId: transactions.goalId,
                })
                .from(transactions)
                .innerJoin(accounts, eq(transactions.accountId, accounts.id))
                .leftJoin(
                    categories,
                    eq(transactions.categoryId, categories.id)
                )
                .leftJoin(goals, eq(transactions.goalId, goals.id))
                .where(
                    and(
                        accountId
                            ? eq(transactions.accountId, accountId)
                            : undefined,
                        eq(accounts.userId, auth.userId),
                        // Target markers are bookkeeping, not money movement.
                        or(
                            isNull(transactions.goalRole),
                            ne(transactions.goalRole, 'target')
                        ),
                        gte(transactionDay, firstDay),
                        lte(transactionDay, lastDay)
                    )
                )
                // The id breaks ties, so paging never repeats or skips a row.
                .orderBy(desc(transactions.date), desc(transactions.id))
                .limit(pageSize + 1) // Fetch one extra to check if there are more
                .offset(pageOffset)

            const hasMore = data.length > pageSize
            const resultData = hasMore ? data.slice(0, pageSize) : data

            return ctx.json({
                data: resultData,
                nextOffset: hasMore ? pageOffset + pageSize : null,
                hasMore,
            })
        }
    )
    .get('/last-month-income', clerkMiddleware(), async (ctx) => {
        const auth = getAuth(ctx)

        if (!auth?.userId) {
            return ctx.json({ error: 'Unauthorized.' }, 401)
        }

        const lastMonth = subMonths(parseISO(today()), 1)
        const firstDay = format(startOfMonth(lastMonth), 'yyyy-MM-dd')
        const lastDay = format(endOfMonth(lastMonth), 'yyyy-MM-dd')

        const data = await db
            .select({
                id: transactions.id,
                date: transactions.date,
                category: categories.name,
                categoryId: transactions.categoryId,
                payee: transactions.payee,
                amount: transactions.amount,
                notes: transactions.notes,
                account: accounts.name,
                accountId: transactions.accountId,
            })
            .from(transactions)
            .innerJoin(accounts, eq(transactions.accountId, accounts.id))
            .leftJoin(categories, eq(transactions.categoryId, categories.id))
            .where(
                and(
                    eq(accounts.userId, auth.userId),
                    gte(transactionDay, firstDay),
                    lte(transactionDay, lastDay),
                    gt(transactions.amount, 0),
                    isNull(transactions.goalId)
                )
            )
            .orderBy(desc(transactions.date))

        return ctx.json({ data })
    })
    .get(
        '/:id',
        zValidator(
            'param',
            z.object({
                id: z.string().optional(),
            })
        ),
        clerkMiddleware(),
        async (ctx) => {
            const auth = getAuth(ctx)
            const { id } = ctx.req.valid('param')

            if (!id) {
                return ctx.json({ error: 'Missing id.' }, 400)
            }

            if (!auth?.userId) {
                return ctx.json({ error: 'Unauthorized.' }, 401)
            }

            const [data] = await db
                .select({
                    id: transactions.id,
                    date: transactions.date,
                    categoryId: transactions.categoryId,
                    payee: transactions.payee,
                    amount: transactions.amount,
                    notes: transactions.notes,
                    accountId: transactions.accountId,
                })
                .from(transactions)
                .innerJoin(accounts, eq(transactions.accountId, accounts.id))
                .where(
                    and(
                        eq(transactions.id, id),
                        eq(accounts.userId, auth.userId)
                    )
                )

            if (!data) {
                return ctx.json({ error: 'Not found.' }, 404)
            }

            return ctx.json({ data })
        }
    )
    .post(
        '/',
        clerkMiddleware(),
        zValidator('json', writableTransactionSchema),
        async (ctx) => {
            const auth = getAuth(ctx)
            const values = ctx.req.valid('json')

            if (!auth?.userId) {
                return ctx.json({ error: 'Unauthorized.' }, 401)
            }

            if (
                !(await ownsRows(accounts, auth.userId, values.accountId)) ||
                !(await ownsRows(categories, auth.userId, values.categoryId))
            ) {
                return ctx.json(
                    { error: 'Account or category not found.' },
                    404
                )
            }

            // Get category name if categoryId is provided
            let categoryName: string | null = null
            if (values.categoryId) {
                const [category] = await db
                    .select({ name: categories.name })
                    .from(categories)
                    .where(eq(categories.id, values.categoryId))
                if (category) {
                    categoryName = category.name
                }
            }

            // If payee is null, use category name instead
            const payee = values.payee || categoryName

            const [data] = await db
                .insert(transactions)
                .values({
                    id: createId(),
                    ...values,
                    payee,
                })
                .returning()

            return ctx.json({ data })
        }
    )
    .post(
        '/bulk-create',
        clerkMiddleware(),
        zValidator('json', z.array(writableTransactionSchema)),
        async (ctx) => {
            const auth = getAuth(ctx)
            const values = ctx.req.valid('json')

            if (!auth?.userId) {
                return ctx.json({ error: 'Unauthorized.' }, 401)
            }

            if (
                !(await ownsRows(
                    accounts,
                    auth.userId,
                    ...values.map((value) => value.accountId)
                )) ||
                !(await ownsRows(
                    categories,
                    auth.userId,
                    ...values.map((value) => value.categoryId)
                ))
            ) {
                return ctx.json(
                    { error: 'Account or category not found.' },
                    404
                )
            }

            const data = await db
                .insert(transactions)
                .values(
                    values.map((value) => ({
                        id: createId(),
                        ...value,
                    }))
                )
                .returning()

            return ctx.json({ data })
        }
    )
    .post(
        '/bulk-delete',
        clerkMiddleware(),
        zValidator(
            'json',
            z.object({
                ids: z.array(z.string()),
            })
        ),
        async (ctx) => {
            const auth = getAuth(ctx)
            const values = ctx.req.valid('json')

            if (!auth?.userId) {
                return ctx.json({ error: 'Unauthorized.' }, 401)
            }

            const transactionsToDelete = db.$with('transactions_to_delete').as(
                db
                    .select({ id: transactions.id })
                    .from(transactions)
                    .innerJoin(
                        accounts,
                        eq(transactions.accountId, accounts.id)
                    )
                    .where(
                        and(
                            inArray(transactions.id, values.ids),
                            eq(accounts.userId, auth.userId)
                        )
                    )
            )

            const data = await db
                .with(transactionsToDelete)
                .delete(transactions)
                .where(
                    inArray(
                        transactions.id,
                        sql`(select id from ${transactionsToDelete})`
                    )
                )
                .returning({
                    id: transactions.id,
                })

            return ctx.json({ data })
        }
    )
    .patch(
        '/:id',
        clerkMiddleware(),
        zValidator(
            'param',
            z.object({
                id: z.string().optional(),
            })
        ),
        zValidator('json', writableTransactionSchema),
        async (ctx) => {
            const auth = getAuth(ctx)
            const { id } = ctx.req.valid('param')
            const values = ctx.req.valid('json')

            if (!id) {
                return ctx.json({ error: 'Missing id.' }, 400)
            }

            if (!auth?.userId) {
                return ctx.json({ error: 'Unauthorized.' }, 401)
            }

            if (
                !(await ownsRows(accounts, auth.userId, values.accountId)) ||
                !(await ownsRows(categories, auth.userId, values.categoryId))
            ) {
                return ctx.json(
                    { error: 'Account or category not found.' },
                    404
                )
            }

            const transactionsToUpdate = db.$with('transactions_to_update').as(
                db
                    .select({ id: transactions.id })
                    .from(transactions)
                    .innerJoin(
                        accounts,
                        eq(transactions.accountId, accounts.id)
                    )
                    .where(
                        and(
                            eq(transactions.id, id),
                            eq(accounts.userId, auth.userId)
                        )
                    )
            )

            const [data] = await db
                .with(transactionsToUpdate)
                .update(transactions)
                .set(values)
                .where(
                    inArray(
                        transactions.id,
                        sql`(select id from ${transactionsToUpdate})`
                    )
                )
                .returning()

            if (!data) {
                return ctx.json({ error: 'Not found.' }, 404)
            }

            return ctx.json({ data })
        }
    )
    .delete(
        '/:id',
        clerkMiddleware(),
        zValidator(
            'param',
            z.object({
                id: z.string().optional(),
            })
        ),
        async (ctx) => {
            const auth = getAuth(ctx)
            const { id } = ctx.req.valid('param')

            if (!id) {
                return ctx.json({ error: 'Missing id.' }, 400)
            }

            if (!auth?.userId) {
                return ctx.json({ error: 'Unauthorized.' }, 401)
            }

            const transactionsToDelete = db.$with('transactions_to_delete').as(
                db
                    .select({ id: transactions.id })
                    .from(transactions)
                    .innerJoin(
                        accounts,
                        eq(transactions.accountId, accounts.id)
                    )
                    .where(
                        and(
                            eq(transactions.id, id),
                            eq(accounts.userId, auth.userId)
                        )
                    )
            )

            const [data] = await db
                .with(transactionsToDelete)
                .delete(transactions)
                .where(
                    inArray(
                        transactions.id,
                        sql`(select id from ${transactionsToDelete})`
                    )
                )
                .returning({
                    id: transactions.id,
                })

            if (!data) {
                return ctx.json({ error: 'Not found.' }, 404)
            }

            return ctx.json({ data })
        }
    )
    // Quick entry endpoint for natural language transaction input
    .post(
        '/quick-entry',
        clerkMiddleware(),
        zValidator(
            'json',
            z.object({
                message: z.string().min(1),
                defaultAccountId: z.string().optional(),
                defaultCategoryId: z.string().optional(),
            })
        ),
        async (ctx) => {
            const auth = getAuth(ctx)
            const { message, defaultAccountId, defaultCategoryId } =
                ctx.req.valid('json')

            if (!auth?.userId) {
                return ctx.json({ error: 'Unauthorized.' }, 401)
            }

            // Get user's accounts and categories for context
            const userAccounts = await db
                .select({ id: accounts.id, name: accounts.name })
                .from(accounts)
                .where(eq(accounts.userId, auth.userId))

            const userCategories = await db
                .select({ id: categories.id, name: categories.name })
                .from(categories)
                .where(eq(categories.userId, auth.userId))

            if (userAccounts.length === 0) {
                return ctx.json(
                    { error: 'Please create an account first.' },
                    400
                )
            }

            const accountNames = userAccounts.map((a) => a.name)
            const categoryNames = userCategories.map((c) => c.name)

            // Parse the message with Gemini
            const parsed = await parseTransactionMessage(
                message,
                categoryNames,
                accountNames
            )

            if (!parsed) {
                return ctx.json(
                    {
                        error: "Couldn't understand the transaction. Try something like 'Spent 50 on groceries' or 'Coffee 150 from Cash'",
                    },
                    400
                )
            }

            // Find matching account or use default
            let accountId =
                userAccounts.find((a) => a.id === defaultAccountId)?.id ?? null
            if (parsed.accountHint) {
                const accountHint = parsed.accountHint.toLowerCase()
                const matchingAccount = userAccounts.find(
                    (a) =>
                        a.name.toLowerCase().includes(accountHint) ||
                        accountHint.includes(a.name.toLowerCase())
                )
                if (matchingAccount) {
                    accountId = matchingAccount.id
                }
            }

            // If no account found, use first account as fallback
            if (!accountId) {
                accountId = userAccounts[0].id
            }

            // Find matching category or use default
            let categoryId =
                userCategories.find((c) => c.id === defaultCategoryId)?.id ??
                null
            if (parsed.categoryHint) {
                const categoryHint = parsed.categoryHint.toLowerCase()
                const matchingCategory = userCategories.find(
                    (c) =>
                        c.name.toLowerCase().includes(categoryHint) ||
                        categoryHint.includes(c.name.toLowerCase())
                )
                if (matchingCategory) {
                    categoryId = matchingCategory.id
                }
            }

            // If still no category, use first category or return error
            if (!categoryId && userCategories.length > 0) {
                categoryId = userCategories[0].id
            }

            if (!categoryId) {
                return ctx.json(
                    { error: 'Please create a category first.' },
                    400
                )
            }

            // Create the transaction
            const [data] = await db
                .insert(transactions)
                .values({
                    id: createId(),
                    amount: parsed.amount,
                    payee: parsed.payee || parsed.categoryHint || 'Quick Entry',
                    notes: parsed.notes || 'Added via Quick Entry',
                    date: parsed.date,
                    accountId: accountId,
                    categoryId: categoryId,
                })
                .returning()

            const accountName =
                userAccounts.find((a) => a.id === accountId)?.name || 'Unknown'
            const categoryName =
                userCategories.find((c) => c.id === categoryId)?.name ||
                'Unknown'

            return ctx.json({
                data,
                parsed: {
                    amount: parsed.amount,
                    accountName,
                    categoryName,
                    payee: parsed.payee,
                    date: parsed.date,
                },
            })
        }
    )

export default app

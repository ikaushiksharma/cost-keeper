import { flow, expense, income } from '@/lib/ledger'
import { APP_TIME_ZONE } from '@/lib/goals'
import { maxImportRows } from '@/lib/csv-import'
import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import { zValidator } from '@hono/zod-validator'
import { createId } from '@paralleldrive/cuid2'
import { endOfMonth, format, parseISO, startOfMonth, subMonths } from 'date-fns'
import {
    and,
    asc,
    desc,
    eq,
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
import { prepare, postEntries } from '@/lib/capture'
import { ownsRows } from '@/lib/ownership'
import { today } from '@/lib/days'
import { transactionDay } from '@/lib/transaction-day'

const DEFAULT_PAGE_SIZE = 20

// Goal links are only written by the goals API, which checks the goal belongs
// to the user. Generic writes must not be able to attach rows to any goal.
const writableTransactionSchema = insertTransactionSchema.omit({
    linkedId: true,
    returned: true,
    source: true,
    id: true,
    goalId: true,
    goalRole: true,
})

// A stable primary key makes retries and concurrent copies atomic without
// conflating two distinct salary payments of the same amount.
function incomeSource(userId: string) {
    const month = today().slice(0, 7)
    const previous = subMonths(parseISO(`${month}-01`), 1)
    const copyId = sql<string>`'income_' || md5(${transactions.id} || ':' || ${month}::text)`
    const destination = sql<string>`to_char(${transactionDay} + interval '1 month', 'YYYY-MM-DD')`
    const filter = and(
        eq(accounts.userId, userId),
        gte(transactionDay, format(startOfMonth(previous), 'yyyy-MM-dd')),
        lte(transactionDay, format(endOfMonth(previous), 'yyyy-MM-dd')),
        income,
        eq(accounts.archived, false)
    )
    return { month, copyId, destination, filter }
}

const app = new Hono()
    .get(
        '/',
        zValidator(
            'query',
            z.object({
                from: z.string().optional(),
                to: z.string().optional(),
                accountId: z.string().optional(),
                q: z.string().max(200).optional(),
                categories: z.string().optional(),
                accounts: z.string().optional(),
                kind: z
                    .enum(['income', 'expense', 'goal', 'flow', ''])
                    .optional(),
                min: z.string().regex(/^\d*$/).optional(),
                max: z.string().regex(/^\d*$/).optional(),
                source: z.string().optional(),
                sort: z.string().optional(),
                home: z.string().optional(),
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

            const f = ctx.req.valid('query')
            const cats = f.categories?.split(',').filter(Boolean) ?? []
            const search = f.q?.trim()
            const magnitude = sql`abs(${transactions.amount}::bigint)`
            const pageSize = limit
                ? Math.min(500, parseInt(limit, 10))
                : DEFAULT_PAGE_SIZE
            const pageOffset = offset ? parseInt(offset, 10) : 0

            const data = await db
                .select({
                    id: transactions.id,
                    date: transactions.date,
                    hasClaim: sql<boolean>`exists(select 1 from reimbursements r where r.original_id=${transactions.id})`,
                    dayNet: sql`sum(${transactions.amount}) over(partition by ${transactionDay})`.mapWith(
                        Number
                    ),
                    linkedId: transactions.linkedId,
                    returned: transactions.returned,
                    source: transactions.source,
                    icon: categories.icon,
                    color: categories.color,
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
                        f.home
                            ? and(eq(accounts.excludeFromHome, false), flow)
                            : undefined,
                        f.accounts
                            ? inArray(accounts.id, f.accounts.split(','))
                            : undefined,
                        cats.length
                            ? or(
                                  inArray(transactions.categoryId, cats),
                                  cats.includes('none')
                                      ? isNull(transactions.categoryId)
                                      : undefined
                              )
                            : undefined,
                        search
                            ? sql`strpos(lower(concat_ws(' ',${transactions.payee},${transactions.notes},${categories.name},${accounts.name},${goals.name})),lower(${search}::text))>0`
                            : undefined,
                        f.kind === 'flow'
                            ? flow
                            : f.kind === 'goal'
                              ? sql`${transactions.goalId} is not null`
                              : f.kind === 'expense'
                                ? expense
                                : f.kind === 'income'
                                  ? income
                                  : undefined,
                        f.min ? gte(magnitude, Number(f.min)) : undefined,
                        f.max ? lte(magnitude, Number(f.max)) : undefined,
                        f.source
                            ? eq(transactions.source, f.source)
                            : undefined,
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
                .orderBy(
                    f.sort === 'old'
                        ? asc(transactions.date)
                        : f.sort === 'largest'
                          ? desc(magnitude)
                          : f.sort === 'smallest'
                            ? asc(magnitude)
                            : f.sort === 'payee'
                              ? asc(transactions.payee)
                              : desc(transactions.date),
                    desc(transactions.date),
                    desc(transactions.id)
                )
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

        const { copyId, destination, filter } = incomeSource(auth.userId)
        const data = await db
            .select({
                id: transactions.id,
                date: sql<string>`to_char(${transactionDay}, 'YYYY-MM-DD')`,
                destination,
                copied: sql<boolean>`exists (select 1 from transactions as previous_copy where previous_copy.id = ${copyId})`,
                // Old copies and manual entries lack a source ID. Flag matches
                // for review, but allow two legitimate payments to coexist.
                possibleMatch: sql<boolean>`exists (
                    select 1 from transactions as candidate
                    where candidate.account_id = ${transactions.accountId}
                    and candidate.amount = ${transactions.amount}
                    and candidate.payee is not distinct from ${transactions.payee}
                    and candidate.goal_id is null and candidate.source not in ('transfer','refund','reimbursement','adjustment','goal-offset')
                    and (candidate.date at time zone 'UTC' at time zone ${APP_TIME_ZONE})::date = ${destination}::date
                )`,
                linkedId: transactions.linkedId,
                returned: transactions.returned,
                source: transactions.source,
                icon: categories.icon,
                color: categories.color,
                category: categories.name,
                payee: transactions.payee,
                amount: transactions.amount,
                account: accounts.name,
            })
            .from(transactions)
            .innerJoin(accounts, eq(transactions.accountId, accounts.id))
            .leftJoin(categories, eq(transactions.categoryId, categories.id))
            .where(filter)
            .orderBy(desc(transactions.date))

        return ctx.json({ data })
    })
    .post(
        '/copy-income',
        clerkMiddleware(),
        zValidator(
            'json',
            z.object({
                ids: z.array(z.string().min(1)).min(1),
                month: z.string().regex(/^\d{4}-\d{2}$/),
            })
        ),
        async (ctx) => {
            const auth = getAuth(ctx)
            if (!auth?.userId) return ctx.json({ error: 'Unauthorized.' }, 401)
            const { ids, month } = ctx.req.valid('json')
            const source = incomeSource(auth.userId)
            if (month !== source.month)
                return ctx.json(
                    { error: 'The month changed. Reopen the dialog.' },
                    409
                )

            // Copy from the ledger itself, including uncategorized historical rows.
            // PostgreSQL clamps the date to month end before converting back to UTC.
            const result = await db.execute(sql`
            insert into transactions (id, date, account_id, category_id, amount, payee, notes,source)
            select ${source.copyId}, (${source.destination}::date::timestamp at time zone ${APP_TIME_ZONE}) at time zone 'UTC',
                ${transactions.accountId}, ${transactions.categoryId}, ${transactions.amount}, ${transactions.payee}, ${transactions.notes},'copy'
            from ${transactions}
            inner join ${accounts} on ${transactions.accountId} = ${accounts.id}
            where ${and(source.filter, inArray(transactions.id, ids))}
            on conflict (id) do nothing returning id
        `)
            return ctx.json({ created: result.rows.length })
        }
    )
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
                    source: 'manual',
                    payee,
                })
                .returning()

            return ctx.json({ data })
        }
    )
    .post(
        '/import-matches',
        clerkMiddleware(),
        zValidator(
            'json',
            z.object({
                accountId: z.string().min(1),
                days: z.array(z.iso.date()).min(1).max(maxImportRows),
            })
        ),
        async (ctx) => {
            const auth = getAuth(ctx)
            if (!auth?.userId) return ctx.json({ error: 'Unauthorized.' }, 401)
            const { accountId, days } = ctx.req.valid('json')
            const data = await db
                .select({
                    date: sql<string>`to_char(${transactionDay}, 'YYYY-MM-DD')`,
                    amount: transactions.amount,
                    payee: transactions.payee,
                })
                .from(transactions)
                .innerJoin(accounts, eq(accounts.id, transactions.accountId))
                .where(
                    and(
                        eq(accounts.userId, auth.userId),
                        eq(accounts.id, accountId),
                        inArray(transactionDay, days),
                        isNull(transactions.goalId)
                    )
                )
            return ctx.json({ data })
        }
    )
    .post(
        '/bulk-create',
        clerkMiddleware(),
        zValidator(
            'json',
            z.array(writableTransactionSchema).min(1).max(maxImportRows)
        ),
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
                        source: 'csv',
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
                    and(
                        isNull(transactions.linkedId),
                        eq(transactions.returned, 0),
                        sql`${transactions.source} not in ('adjustment','reimbursement','refund','goal-offset','transfer') and not exists(select 1 from reimbursements r where r.original_id=transactions.id)`,
                        inArray(
                            transactions.id,
                            sql`(select id from ${transactionsToUpdate})`
                        )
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
                message: z.string().trim().min(1).max(4000),
                defaultAccountId: z.string().optional(),
                defaultCategoryId: z.string().optional(),
            })
        ),
        async (ctx) => {
            const auth = getAuth(ctx)
            if (!auth?.userId) return ctx.json({ error: 'Unauthorized' }, 401)
            const result = await prepare(
                auth.userId,
                ctx.req.valid('json'),
                true
            ).catch(() => null)
            if (!result)
                return ctx.json(
                    {
                        error: 'Could not read this entry. Check your accounts, categories and AI setup.',
                    },
                    422
                )
            const { items, banks, cats } = result
            const row = items[0]
            if (items.length !== 1 || !row.categoryId || !row.accountId)
                return ctx.json({ preview: items })
            const saved = await postEntries(auth.userId, items, 'quick')
            if (!saved?.length)
                return ctx.json(
                    {
                        error: 'Could not save. Review the account and category.',
                    },
                    409
                )
            return ctx.json({
                data: saved[0],
                parsed: {
                    amount: row.amount,
                    accountName: banks.find((a) => a.id === row.accountId)
                        ?.name,
                    categoryName: cats.find((c) => c.id === row.categoryId)
                        ?.name,
                    payee: row.payee,
                    date: row.date,
                },
            })
        }
    )
export default app

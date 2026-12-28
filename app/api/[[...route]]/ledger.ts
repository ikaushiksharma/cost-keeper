import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import { zValidator } from '@hono/zod-validator'
import { createId } from '@paralleldrive/cuid2'
import { and, eq, desc, isNull, sql, inArray } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { db } from '@/db/drizzle'
import {
    accounts,
    reimbursements as claims,
    transactions as t,
} from '@/db/schema'
import { today } from '@/lib/transaction-day'
import { expense } from '@/lib/ledger'
import { APP_TIME_ZONE } from '@/lib/goals'

const id = z.string().min(1).max(128)
const amount = z.int().positive().max(2147483647)
const signed = z
    .int()
    .min(-2147483647)
    .max(2147483647)
    .refine((n) => n !== 0)
const date = z.iso.date().refine((d) => d <= today())
const actions = z.discriminatedUnion('action', [
    z.object({ action: z.literal('transfer'), from: id, to: id, amount, date }),
    z.object({
        action: z.literal('adjust'),
        account: id,
        amount: signed,
        reason: z.string().trim().min(1).max(150),
        date,
    }),
    z.object({ action: z.literal('refund'), original: id, amount, date }),
    z.object({
        action: z.literal('track'),
        original: id.optional(),
        person: z.string().trim().min(1).max(100),
        amount: signed,
    }),
    z.object({ action: z.literal('cancel'), id }),
    z.object({ action: z.literal('settle'), id, account: id, date }),
])

const app = new Hono()
    .use('*', clerkMiddleware())
    .get('/', async (c) => {
        const user = getAuth(c)?.userId
        if (!user) return c.json({ error: 'Unauthorized' }, 401)
        const data = await db
            .select({
                id: claims.id,
                person: claims.person,
                amount: claims.amount,
                original: claims.originalId,
                payee: t.payee,
                settled: claims.settlementId,
            })
            .from(claims)
            .leftJoin(t, eq(claims.originalId, t.id))
            .where(eq(claims.userId, user))
            .orderBy(desc(claims.created))
        return c.json({ data })
    })
    .post('/', zValidator('json', actions), async (c) => {
        const user = getAuth(c)?.userId
        if (!user) return c.json({ error: 'Unauthorized' }, 401)
        const b = c.req.valid('json')
        const conflict = () =>
            c.json(
                {
                    error: 'Check the remaining expense, payment date and settlement status.',
                },
                409
            )
        if (b.action === 'cancel') {
            const removed = await db
                .delete(claims)
                .where(
                    and(
                        eq(claims.id, b.id),
                        eq(claims.userId, user),
                        isNull(claims.settlementId)
                    )
                )
                .returning()
            if (!removed.length) return conflict()
        } else if (b.action === 'track') {
            if (b.original) {
                const [row] = await db
                    .select({ amount: t.amount, returned: t.returned })
                    .from(t)
                    .innerJoin(accounts, eq(accounts.id, t.accountId))
                    .where(
                        and(
                            eq(accounts.userId, user),
                            eq(t.id, b.original),
                            isNull(t.goalId),
                            expense,
                            sql`${t.amount}<0`
                        )
                    )
                if (
                    !row ||
                    b.amount <= 0 ||
                    b.amount > -row.amount - row.returned
                )
                    return conflict()
            }
            await db.insert(claims).values({
                id: createId(),
                userId: user,
                originalId: b.original,
                amount: b.amount,
                person: b.person,
            })
        } else {
            const date = new Date(`${b.date}T00:00:00+05:30`)
            const ids =
                b.action === 'transfer'
                    ? [b.from, b.to]
                    : b.action === 'refund'
                      ? []
                      : [b.account]
            const owned = ids.length
                ? await db
                      .select()
                      .from(accounts)
                      .where(
                          and(
                              eq(accounts.userId, user),
                              eq(accounts.archived, false),
                              inArray(accounts.id, ids)
                          )
                      )
                : []
            if (owned.length !== ids.length)
                return c.json(
                    { error: 'Select distinct active accounts.' },
                    400
                )
            if (b.action === 'transfer') {
                const from = createId(),
                    to = createId()
                const base = { date, source: 'transfer', categoryId: sql`null` }
                await db.insert(t).values([
                    {
                        ...base,
                        id: from,
                        linkedId: to,
                        amount: -b.amount,
                        accountId: b.from,
                        payee: `To ${owned.find((a) => a.id === b.to)?.name}`,
                    },
                    {
                        ...base,
                        id: to,
                        linkedId: from,
                        amount: b.amount,
                        accountId: b.to,
                        payee: `From ${owned.find((a) => a.id === b.from)?.name}`,
                    },
                ])
            } else if (b.action === 'adjust') {
                await db.insert(t).values({
                    id: createId(),
                    accountId: b.account,
                    amount: b.amount,
                    source: 'adjustment',
                    date,
                    categoryId: sql`null`,
                    payee: b.reason,
                })
            } else {
                // Claim an outstanding reimbursement and reserve its share of the
                // original expense in the same statement as the credit. Concurrent
                // returns recheck the remaining amount under the original row lock.
                const entry = createId()
                const request =
                    b.action === 'refund'
                        ? sql`select null::text id,${b.original}::text original_id,${b.amount}::int amount,null::text person,null::text account_id`
                        : sql`
 select id,original_id,amount,person,${b.account}::text account_id from reimbursements
 where id=${b.id} and user_id=${user} and settlement_id is null for update`
                const result = await db.execute(sql`
 with request as (${request}), original as (
 update transactions p set returned=p.returned+r.amount from request r,accounts a
 where p.id=r.original_id and p.account_id=a.id and a.user_id=${user}
 and p.amount<0 and p.goal_id is null and p.source not in ('transfer','adjustment','goal-offset','reimbursement')
 and (p.date at time zone 'UTC' at time zone ${APP_TIME_ZONE})::date<=${b.date}::date
 and r.amount>0 and p.returned::bigint+r.amount<= -p.amount::bigint
 returning p.*
 ), posted as (
 insert into transactions(id,account_id,category_id,date,amount,payee,notes,source,linked_id)
 select ${entry},coalesce(r.account_id,p.account_id),p.category_id,${date.toISOString()}::timestamptz at time zone 'UTC',r.amount,coalesce(p.payee,r.person),r.person,${b.action === 'refund' ? 'refund' : 'reimbursement'},p.id
 from request r left join original p on r.original_id=p.id
 where r.original_id is null or p.id is not null returning id
 ), settled as (
 update reimbursements set settlement_id=${entry} where id=(select id from request) and exists(select 1 from posted)
 )
 select id from posted`)
                if (!result.rows.length) return conflict()
            }
        }
        return c.json({ ok: true })
    })
export default app

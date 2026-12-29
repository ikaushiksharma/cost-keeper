import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import { zValidator } from '@hono/zod-validator'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'

import { db } from '@/db/drizzle'
import {
    accounts,
    budgets,
    categories,
    goalPeriods,
    goals,
    merchantRules,
    reimbursements,
    schedules,
    settings,
    transactions,
} from '@/db/schema'
import type { Chunk, SyncReply } from '@/lib/ops'

// Enough for years of entries in one reply, without risking one too big to send.
const MAX_TRANSACTIONS = 8000
const MONTH = 'transactions:'
const monthOf = sql<string>`to_char(${transactions.date},'YYYY-MM')`

const TABLES = {
    accounts,
    categories,
    goals,
    schedules,
    budgets,
    reimbursements,
    merchantRules,
    settings,
}
const tableNames = Object.keys(TABLES) as (keyof typeof TABLES)[]

// A fingerprint of each part of the user's data, worked out by the database.
// It notices every change, whether a device, Telegram, a scheduled payment or a
// cascading delete made it, with nothing to keep up to date.
async function loadVersions(user: string) {
    const tables = tableNames.map((name) => {
        const table = TABLES[name]
        return sql`select ${name}::text as key, md5(coalesce(string_agg(x::text,'|' order by x::text),'')) as version, 0 as size from ${table} x where x.user_id=${user}`
    })
    const { rows } = await db.execute<{
        key: string
        version: string
        size: number
    }>(sql`
        ${sql.join(tables, sql` union all `)}
        union all
        select 'goalPeriods', md5(coalesce(string_agg(p::text,'|' order by p.id),'')), 0
        from goal_periods p join goals g on g.id=p.goal_id where g.user_id=${user}
        union all
        select ${MONTH}::text || to_char(t.date,'YYYY-MM'), md5(string_agg(t::text,'|' order by t.id)), count(*)::int
        from transactions t join accounts a on a.id=t.account_id where a.user_id=${user}
        group by to_char(t.date,'YYYY-MM')
    `)
    return rows
}

function loadTable(user: string, key: string): Promise<unknown[]> {
    if (key === 'goalPeriods')
        return db
            .select()
            .from(goalPeriods)
            .where(
                inArray(
                    goalPeriods.goalId,
                    db
                        .select({ id: goals.id })
                        .from(goals)
                        .where(eq(goals.userId, user))
                )
            )
    const table = TABLES[key as keyof typeof TABLES]
    return db.select().from(table).where(eq(table.userId, user))
}

async function loadMonths(user: string, months: string[]) {
    const byMonth = new Map<string, unknown[]>(months.map((m) => [m, []]))
    if (!months.length) return byMonth
    const rows = await db
        .select({ month: monthOf, row: transactions })
        .from(transactions)
        .innerJoin(accounts, eq(accounts.id, transactions.accountId))
        .where(and(eq(accounts.userId, user), inArray(monthOf, months)))
    for (const { month, row } of rows) byMonth.get(month)?.push(row)
    return byMonth
}

export default new Hono().post(
    '/',
    clerkMiddleware(),
    zValidator(
        'json',
        z.object({
            // The version of each part the device already has.
            known: z.record(z.string(), z.string()),
        })
    ),
    async (c) => {
        const user = getAuth(c)?.userId
        if (!user) return c.json({ error: 'Unauthorized.' }, 401)
        const { known } = c.req.valid('json')

        const versions = await loadVersions(user)
        const stale = versions.filter((v) => known[v.key] !== v.version)
        const tables = stale.filter((v) => !v.key.startsWith(MONTH))
        const months = stale
            .filter((v) => v.key.startsWith(MONTH))
            .sort((a, b) => b.key.localeCompare(a.key))
        let size = 0
        const sending = months.filter((month, index) => {
            size += month.size
            return index === 0 || size <= MAX_TRANSACTIONS
        })

        const [byMonth, ...rows] = await Promise.all([
            loadMonths(
                user,
                sending.map((v) => v.key.slice(MONTH.length))
            ),
            ...tables.map((v) => loadTable(user, v.key)),
        ])
        const changed: Chunk[] = [
            ...tables.map(({ key, version }, index) => ({
                key,
                version,
                rows: rows[index],
            })),
            ...sending.map(({ key, version }) => ({
                key,
                version,
                rows: byMonth.get(key.slice(MONTH.length)) ?? [],
            })),
        ]
        const reply: SyncReply = {
            keys: versions.map((v) => v.key),
            changed,
            more: sending.length < months.length,
            automation: !!process.env.CRON_SECRET,
        }
        return c.json(reply)
    }
)

import { and, eq, lte, sql } from 'drizzle-orm'
import { db } from '@/db/drizzle'
import { schedules } from '@/db/schema'
import { nextDue, occurrences, type Schedule } from './planning'
import { today } from './days'
import { rowIds } from './ops'

// Advance the pointer and write the ledger together. Only one caller can
// claim a revision, including a race between manual confirmation and cron.
export async function advance(
    rule: Schedule,
    days: string[],
    amount: number | null,
    nextId = rowIds()
) {
    const next = nextDue(rule, days[days.length - 1])
    const ended = !!rule.until && next > rule.until
    const revision = nextId()
    const entries =
        amount === null ? [] : days.map((day) => ({ id: nextId(), day }))
    const result = await db.execute(sql`
 with claimed as (
 update schedules set revision=${revision},due=${next},paused=${ended}
 where id=${rule.id} and user_id=${rule.userId} and revision=${rule.revision} and not paused returning *
 ), inserted as (
 insert into transactions(id,date,amount,payee,account_id,category_id,source)
 select e.id, (e.day::timestamp at time zone 'Asia/Kolkata') at time zone 'UTC',
 ${amount}::int,c.name,c.account_id,c.category_id,'recurring'
 from claimed c cross join jsonb_to_recordset(${JSON.stringify(entries)}::jsonb) as e(id text,day text)
 )
 select id from claimed`)
    return result.rows.length === 1
}

export async function postDue() {
    const now = today()
    const rules = await db
        .select()
        .from(schedules)
        .where(
            and(
                eq(schedules.automatic, true),
                eq(schedules.paused, false),
                lte(schedules.due, now)
            )
        )
    let posted = 0
    for (let i = 0; i < rules.length; i += 10) {
        await Promise.all(
            rules.slice(i, i + 10).map(async (rule) => {
                const days = occurrences(rule, now)
                if (days.length && (await advance(rule, days, rule.amount)))
                    posted += days.length
            })
        )
    }
    return posted
}

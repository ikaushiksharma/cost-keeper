import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import { and, eq, lt, sql } from 'drizzle-orm'
import { createMiddleware } from 'hono/factory'

import { db } from '@/db/drizzle'
import { appliedOps } from '@/db/schema'
import { OP_HEADERS } from './ops'

const UNIQUE_VIOLATION = '23505'
const signIn = clerkMiddleware()

function isDuplicate(error: unknown): boolean {
    if (!(error instanceof Error)) return false
    return (
        ('code' in error && error.code === UNIQUE_VIOLATION) ||
        isDuplicate(error.cause)
    )
}

// Runs a change queued on a device once, however often it is sent. A device
// resends when it never got the answer, which doesn't mean nothing was saved.
export const once = createMiddleware(async (c, next) => {
    const op = c.req.header(OP_HEADERS.id)
    if (!op) return next()
    if (op.length > 64) return c.json({ error: 'Invalid change.' }, 400)

    const blocked = await signIn(c, async () => {})
    if (blocked) return blocked
    const user = getAuth(c)?.userId
    // Someone else may have signed in on this browser since the change was made.
    if (!user || user !== c.req.header(OP_HEADERS.user))
        return c.json({ error: 'Unauthorized.' }, 401)

    const id = `${user}:${op}`
    const [claimed] = await db
        .insert(appliedOps)
        .values({ id })
        .onConflictDoNothing()
        .returning()
    if (!claimed) {
        const [earlier] = await db
            .select()
            .from(appliedOps)
            .where(eq(appliedOps.id, id))
        if (earlier?.done) return c.json({ ok: true })
        // The first attempt is still running, unless it stopped halfway.
        const [abandoned] = await db
            .update(appliedOps)
            .set({ created: sql`now()` })
            .where(
                and(
                    eq(appliedOps.id, id),
                    eq(appliedOps.done, false),
                    lt(appliedOps.created, sql`now() - interval '1 minute'`)
                )
            )
            .returning()
        if (!abandoned)
            return c.json({ error: 'Still saving this change.' }, 503)
    }

    await next()

    // Rows are named after the change, so one that exists is one it added.
    if (!claimed && isDuplicate(c.error)) c.res = Response.json({ ok: true })

    // A refused change saved nothing, so it may be tried again.
    if (c.res.ok)
        await db
            .update(appliedOps)
            .set({ done: true })
            .where(eq(appliedOps.id, id))
    else await db.delete(appliedOps).where(eq(appliedOps.id, id))
})

// Devices send changes long before this, or have lost them.
export const forgetOldChanges = () =>
    db
        .delete(appliedOps)
        .where(lt(appliedOps.created, sql`now() - interval '90 days'`))

import { db } from '@/db/drizzle'
import { accounts, categories, settings } from '@/db/schema'
import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import { settingsRequest } from '@/lib/requests'
import { zValidator } from '@hono/zod-validator'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { ownsRows } from '@/lib/ownership'
import { upsertSettings } from '@/lib/settings'
import { DEFAULT_SETTINGS } from '@/lib/settings-defaults'

const app = new Hono()
    .get('/', clerkMiddleware(), async (ctx) => {
        const auth = getAuth(ctx)

        if (!auth?.userId) {
            return ctx.json({ error: 'Unauthorized.' }, 401)
        }

        const data = await db
            .select({
                dateTimeMode: settings.dateTimeMode,
                defaultAccountId: settings.defaultAccountId,
                defaultCategoryId: settings.defaultCategoryId,
            })
            .from(settings)
            .where(eq(settings.userId, auth.userId))

        // Users who never saved a setting have no row yet.
        return ctx.json({ data: data[0] ?? DEFAULT_SETTINGS })
    })
    .patch(
        '/',
        clerkMiddleware(),
        zValidator('json', settingsRequest),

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
                    values.defaultAccountId
                )) ||
                !(await ownsRows(
                    categories,
                    auth.userId,
                    values.defaultCategoryId
                ))
            ) {
                return ctx.json(
                    { error: 'Account or category not found.' },
                    404
                )
            }

            await upsertSettings(auth.userId, values)

            return ctx.json({ success: true })
        }
    )

export default app

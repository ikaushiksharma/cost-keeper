import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import { zValidator } from '@hono/zod-validator'
import { and, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { db } from '@/db/drizzle'
import { categories, merchantRules } from '@/db/schema'
import { ownsRows } from '@/lib/ownership'
import { answer, understand } from '@/lib/answers'
import { scan, drafts } from '@/lib/automation'
import { prepare, postEntries } from '@/lib/capture'

const app = new Hono()
    .use('*', clerkMiddleware())
    .get('/rules', async (c) => {
        const user = getAuth(c)?.userId
        if (!user) return c.json({ error: 'Unauthorized' }, 401)
        return c.json({
            data: await db
                .select()
                .from(merchantRules)
                .where(eq(merchantRules.userId, user))
                .orderBy(merchantRules.pattern),
        })
    })
    .post(
        '/rules',
        zValidator(
            'json',
            z.object({
                pattern: z.string().trim().min(1).max(80).toLowerCase(),
                exact: z.boolean(),
                categoryId: z.string().min(1),
            })
        ),
        async (c) => {
            const user = getAuth(c)?.userId
            if (!user) return c.json({ error: 'Unauthorized' }, 401)
            const fields = c.req.valid('json')
            if (!(await ownsRows(categories, user, fields.categoryId)))
                return c.json({ error: 'Choose your own category.' }, 400)
            await db
                .insert(merchantRules)
                .values({
                    ...fields,
                    userId: user,
                    id: JSON.stringify([user, fields.pattern, fields.exact]),
                })
                .onConflictDoUpdate({
                    target: merchantRules.id,
                    set: { categoryId: fields.categoryId },
                })
            return c.json({ ok: true })
        }
    )
    .post(
        '/remove',
        zValidator('json', z.object({ id: z.string() })),
        async (c) => {
            const user = getAuth(c)?.userId
            if (!user) return c.json({ error: 'Unauthorized' }, 401)
            await db
                .delete(merchantRules)
                .where(
                    and(
                        eq(merchantRules.id, c.req.valid('json').id),
                        eq(merchantRules.userId, user)
                    )
                )
            return c.json({ ok: true })
        }
    )
    .post(
        '/ask',
        zValidator(
            'json',
            z.object({ text: z.string().trim().min(1).max(500) })
        ),
        async (c) => {
            const user = getAuth(c)?.userId
            if (!user) return c.json({ error: 'Unauthorized' }, 401)
            const intent = await understand(c.req.valid('json').text).catch(
                () => null
            )
            if (!intent)
                return c.json(
                    {
                        error: 'Could not interpret the question. Check AI setup or retry.',
                    },
                    422
                )
            return c.json({ data: await answer(user, intent) })
        }
    )
    .post(
        '/preview',
        zValidator(
            'json',
            z.union([
                z.object({ message: z.string().trim().min(1).max(4000) }),
                z.object({ image: scan }),
            ])
        ),
        async (c) => {
            const user = getAuth(c)?.userId
            if (!user) return c.json({ error: 'Unauthorized' }, 401)
            const result = await prepare(user, c.req.valid('json')).catch(
                () => null
            )
            if (!result)
                return c.json(
                    {
                        error: 'No clear entries. Check your accounts, categories and AI setup, then retry.',
                    },
                    422
                )
            return c.json({ data: result.items })
        }
    )
    .post(
        '/confirm',
        zValidator(
            'json',
            z.object({
                rows: drafts,
                source: z.enum(['batch', 'receipt', 'offline']),
            })
        ),
        async (c) => {
            const user = getAuth(c)?.userId
            if (!user) return c.json({ error: 'Unauthorized' }, 401)
            const { rows, source } = c.req.valid('json')
            const saved = await postEntries(user, rows, source)
            if (!saved)
                return c.json(
                    {
                        error: 'Choose an active account and category for every row.',
                    },
                    400
                )
            return c.json({ created: saved.length })
        }
    )
export default app

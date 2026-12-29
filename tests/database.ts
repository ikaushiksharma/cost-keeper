import { mock } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'

// An in-memory Postgres in place of Neon, shared by the test files because
// module mocks are shared too. No network access is needed.
export const pg = new PGlite()
const db = drizzle(pg)

// The production driver batches statements in one transaction.
mock.module('@/db/drizzle', () => ({
    db: Object.assign(db, {
        batch: async (queries: Promise<unknown>[]) => {
            await pg.exec('begin')
            try {
                const results = []
                for (const query of queries) results.push(await query)
                await pg.exec('commit')
                return results
            } catch (error) {
                await pg.exec('rollback')
                throw error
            }
        },
    }),
}))
mock.module('@hono/clerk-auth', () => ({
    clerkMiddleware: () => async (_ctx: unknown, next: () => Promise<void>) =>
        await next(),
    getAuth: () => ({ userId: 'demo' }),
}))

let migrated = false
export async function migrate() {
    if (migrated) return
    migrated = true
    const files = readdirSync('drizzle').filter((f) => f.endsWith('.sql'))
    for (const file of files.sort())
        await pg.exec(readFileSync(`drizzle/${file}`, 'utf8'))
}

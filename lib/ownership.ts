import { db } from '@/db/drizzle'
import type { accounts, categories } from '@/db/schema'
import { and, eq, inArray } from 'drizzle-orm'

// Ids in a request body are only claims. Without this check a signed-in user
// could write to another user's account just by sending its id.
export async function ownsRows(
    table: typeof accounts | typeof categories,
    userId: string,
    ...ids: (string | null | undefined)[]
) {
    const wanted = [...new Set(ids.filter((id) => !!id))] as string[]
    if (wanted.length === 0) return true

    const rows = await db
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.userId, userId), inArray(table.id, wanted)))
    return rows.length === wanted.length
}

import { and, eq, inArray } from 'drizzle-orm'
import { db } from '@/db/drizzle'
import {
    accounts,
    categories,
    settings,
    merchantRules,
    transactions,
} from '@/db/schema'
import { extractEntries } from './gemini'
import { ruleCategory, type Draft, type Scan } from './automation'
import { ownsRows } from './ownership'

type Option = { id: string; name: string }
function match(items: Option[], hint?: string | null) {
    const key = hint?.toLowerCase().trim()
    if (!key) return
    const exact = items.find((i) => i.name.toLowerCase() === key)
    if (exact) return exact.id
    const possible = items.filter((i) => i.name.toLowerCase().includes(key))
    if (possible.length === 1) return possible[0].id
}
export async function prepare(
    user: string,
    input: { message?: string; image?: Scan },
    quick = false
) {
    const [banks, cats, rules, [defaults]] = await Promise.all([
        db
            .select({ id: accounts.id, name: accounts.name })
            .from(accounts)
            .where(
                and(eq(accounts.userId, user), eq(accounts.archived, false))
            ),
        db
            .select({ id: categories.id, name: categories.name })
            .from(categories)
            .where(eq(categories.userId, user)),
        db.select().from(merchantRules).where(eq(merchantRules.userId, user)),
        db.select().from(settings).where(eq(settings.userId, user)),
    ])
    if (!banks.length || !cats.length) return null
    const rows = await extractEntries(
        input,
        cats.map((c) => c.name),
        banks.map((a) => a.name)
    )
    const items = rows.map((r) => ({
        id: crypto.randomUUID(),
        amount: r.amount,
        payee: r.payee,
        date: r.date,
        notes: r.notes || '',
        accountId:
            match(banks, r.accountHint) ||
            banks.find((a) => a.id === defaults?.defaultAccountId)?.id ||
            (quick && banks.length === 1 ? banks[0].id : ''),
        categoryId:
            ruleCategory(r.payee, rules) ||
            match(cats, r.categoryHint) ||
            cats.find((c) => c.id === defaults?.defaultCategoryId)?.id ||
            (quick && cats.length === 1 ? cats[0].id : ''),
    }))
    return { items, banks, cats }
}

// Each draft keeps its identity across retries. A failed response after a
// successful insert can safely be retried without creating a second payment.
export async function postEntries(
    user: string,
    rows: Draft[],
    source: 'batch' | 'receipt' | 'offline' | 'telegram' | 'quick'
) {
    if (rows.some((r) => !r.accountId || !r.categoryId)) return null
    const ids = [...new Set(rows.map((r) => r.accountId))]
    const banks = await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(
            and(
                eq(accounts.userId, user),
                eq(accounts.archived, false),
                inArray(accounts.id, ids)
            )
        )
    if (
        banks.length !== ids.length ||
        !(await ownsRows(categories, user, ...rows.map((r) => r.categoryId)))
    )
        return null
    return db
        .insert(transactions)
        .values(
            rows.map((r) => ({
                ...r,
                id: `capture_${user}_${r.id}`,
                source,
                date: new Date(`${r.date}T12:00:00+05:30`),
            }))
        )
        .onConflictDoNothing()
        .returning({ id: transactions.id })
}

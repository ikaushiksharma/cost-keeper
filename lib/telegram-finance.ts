import { and, eq, or, ne, isNull, inArray, sql } from 'drizzle-orm'
import { addDays, format, parseISO, getDay } from 'date-fns'
import { db } from '@/db/drizzle'
import {
    telegramUsers as links,
    transactions,
    accounts,
    schedules,
} from '@/db/schema'
import { sendMessage } from './telegram'
import {
    answer,
    budgetLines,
    money,
    understand,
    type Question,
} from './answers'
import { prepare, postEntries } from './capture'
import { drafts, type Draft } from './automation'
import { today } from './transaction-day'

const commands: Record<string, Question> = {
    '/today': { metric: 'summary', period: 'today' },
    '/week': { metric: 'summary', period: 'week' },
    '/month': { metric: 'summary', period: 'month' },
    '/summary': { metric: 'summary', period: 'month' },
    '/budget': { metric: 'budget', period: 'month' },
    '/due': { metric: 'due', period: 'month' },
    '/goals': { metric: 'goals', period: 'month' },
    '/recent': { metric: 'recent', period: 'last30' },
    '/available': { metric: 'available', period: 'month' },
}
type Link = typeof links.$inferSelect
async function commit(link: Link, items: Draft[]) {
    const saved = await postEntries(link.userId, items, 'telegram')
    if (!saved)
        return 'Check your accounts, categories and defaults, then try again.'
    const ids = items.map((r) => `capture_${link.userId}_${r.id}`)
    await db
        .update(links)
        .set({ pending: JSON.stringify({ ids, until: Date.now() + 600000 }) })
        .where(and(eq(links.id, link.id), eq(links.userId, link.userId)))
    return (
        'Recorded ' +
        items.length +
        ' · ' +
        money(items.reduce((n, r) => n + r.amount, 0)) +
        '\nUse /undo within 10 minutes to remove this entry or batch.'
    )
}
export async function handleFinance(
    chatId: number,
    text: string,
    messageId: number
) {
    const [user] = await db
        .select()
        .from(links)
        .where(eq(links.telegramId, String(chatId)))
    if (!user) return 'Link your account first with /link.'
    const [command, arg] = text.toLowerCase().split(/\s+/)
    const where = and(eq(links.id, user.id), eq(links.userId, user.userId))
    if (Object.hasOwn(commands, command))
        return answer(user.userId, commands[command])
    if (
        command === '/ask' ||
        /^(how much|what|which|show me|when|how many)\b/i.test(text) ||
        text.endsWith('?')
    ) {
        const input = text.replace(/^\/ask\s*/i, '')
        if (!input) return 'Try /ask How much did I spend on food last month?'
        return answer(user.userId, await understand(input))
    }
    if (command === '/digest') {
        if (
            arg !== 'daily' &&
            arg !== 'weekly' &&
            arg !== 'monthly' &&
            arg !== 'off'
        )
            return 'Use /digest daily, weekly, monthly or off.'
        await db.update(links).set({ digest: arg }).where(where)
        return `Digest · ${arg}`
    }
    if (command === '/reminders') {
        if (arg !== 'on' && arg !== 'off')
            return 'Use /reminders on or /reminders off.'
        await db
            .update(links)
            .set({ reminders: arg === 'on' })
            .where(where)
        return `Payment and budget reminders · ${arg}`
    }
    if (
        command === '/cancel' ||
        command === '/undo' ||
        command === '/confirm'
    ) {
        const pending = user.pending ? JSON.parse(user.pending) : null
        if (!pending || pending.until < Date.now())
            return 'No recent action. Check your history.'
        if (command === '/confirm' && pending.rows)
            return commit(user, drafts.parse(pending.rows))
        if (command === '/undo' && pending.ids) {
            const mine = db
                .select({ id: accounts.id })
                .from(accounts)
                .where(eq(accounts.userId, user.userId))
            const deleted = await db
                .delete(transactions)
                .where(
                    and(
                        inArray(transactions.id, pending.ids as string[]),
                        eq(transactions.source, 'telegram'),
                        inArray(transactions.accountId, mine),
                        eq(transactions.returned, 0),
                        sql`not exists(select 1 from reimbursements where original_id=transactions.id)`
                    )
                )
                .returning({ id: transactions.id })
            await db
                .update(links)
                .set({ pending: null })
                .where(and(where, eq(links.pending, user.pending || '')))
            return (
                'Undone · ' +
                deleted.length +
                ' entries. Linked purchases are kept.'
            )
        }
        if (command === '/cancel' && pending.rows) {
            await db
                .update(links)
                .set({ pending: null })
                .where(and(where, eq(links.pending, user.pending || '')))
            return 'Preview discarded.'
        }
        return 'No matching pending action.'
    }
    if (command.startsWith('/')) return 'Use /help to see commands.'
    const result = await prepare(user.userId, { message: text }, true)
    if (!result || result.items.some((i) => !i.accountId || !i.categoryId))
        return 'Choose a default account and category using /setdefaults or specify them in the message.'
    const { banks, cats, items } = result
    const preview = items
        .map((r) =>
            [
                r.date,
                r.payee,
                money(r.amount),
                banks.find((a) => a.id === r.accountId)?.name,
                cats.find((c) => c.id === r.categoryId)?.name,
            ].join(' · ')
        )
        .join('\n')
    if (preview.length > 3700) return 'Please split this into smaller messages.'
    // Telegram can deliver the same message more than once.
    for (const [i, item] of items.entries()) {
        const digest = await crypto.subtle.digest(
            'SHA-256',
            new TextEncoder().encode([chatId, messageId, i].join(':'))
        )
        const hex = Array.from(new Uint8Array(digest), (n) =>
            n.toString(16).padStart(2, '0')
        ).join('')
        item.id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
    }
    if (items.length === 1) return `${preview}\n${await commit(user, items)}`
    await db
        .update(links)
        .set({
            pending: JSON.stringify({
                rows: items,
                until: Date.now() + 600000,
            }),
        })
        .where(where)
    return (
        preview +
        '\nReview these entries. Use /confirm within 10 minutes or /cancel.'
    )
}

export async function notices(link: Link, now: string) {
    const messages: string[] = []
    const day = parseISO(now)
    if (
        link.digest === 'daily' ||
        (link.digest === 'weekly' && getDay(day) === 1) ||
        (link.digest === 'monthly' && now.endsWith('-01'))
    ) {
        const period =
            link.digest === 'daily'
                ? 'yesterday'
                : link.digest === 'weekly'
                  ? 'last7'
                  : 'previous'
        messages.push(
            await answer(
                link.userId,
                { metric: 'summary', period },
                period === 'last7'
                    ? format(addDays(day, -1), 'yyyy-MM-dd')
                    : now
            )
        )
    }
    if (link.reminders) {
        const due = await db
            .select()
            .from(schedules)
            .where(
                and(
                    eq(schedules.userId, link.userId),
                    eq(schedules.paused, false),
                    sql`${schedules.amount}<0 and ${schedules.due}<=${format(addDays(day, 1), 'yyyy-MM-dd')}::date`
                )
            )
            .orderBy(schedules.due)
        if (due.length)
            messages.push(
                'Payments through tomorrow\n' +
                    due
                        .slice(0, 10)
                        .map(
                            (s) =>
                                s.due +
                                ' · ' +
                                s.name +
                                ' · ' +
                                money(-s.amount)
                        )
                        .join('\n')
            )
        const warnings = await budgetLines(link.userId, now, true)
        if (warnings.length)
            messages.push(`Budgets at 80% or above\n${warnings.join('\n')}`)
    }
    return messages.join('\n\n').slice(0, 4000)
}
export async function deliverNotices(send = sendMessage) {
    const now = today()
    const fresh = or(isNull(links.lastNotice), ne(links.lastNotice, now))
    const users = await db
        .select()
        .from(links)
        .where(
            and(fresh, or(ne(links.digest, 'off'), eq(links.reminders, true)))
        )
    let sent = 0,
        failed = 0
    for (const link of users) {
        try {
            const message = await notices(link, now)
            if (!message) continue
            const current = and(
                eq(links.id, link.id),
                eq(links.userId, link.userId),
                eq(links.digest, link.digest),
                eq(links.reminders, link.reminders)
            )
            const [won] = await db
                .update(links)
                .set({ lastNotice: now })
                .where(and(current, fresh))
                .returning()
            if (!won) continue
            if (await send(Number(link.telegramId), message)) sent++
            else {
                failed++
                await db.update(links).set({ lastNotice: null }).where(current)
            }
        } catch {
            failed++
        }
    }
    return { sent, failed }
}

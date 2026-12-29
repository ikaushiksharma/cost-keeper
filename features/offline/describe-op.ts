import type { Book } from '@/lib/local/book'
import type { Op } from '@/lib/ops'
import { money } from '@/lib/utils'

const NOUNS: Record<string, string> = {
    accounts: 'account',
    categories: 'category',
    transactions: 'transaction',
    goals: 'goal',
}
const ACTIONS: Record<string, string> = {
    'POST /ledger transfer': 'Transfer',
    'POST /ledger adjust': 'Balance adjustment',
    'POST /ledger refund': 'Refund',
    'POST /ledger track': 'Money to get back',
    'POST /ledger cancel': 'Removing money to get back',
    'POST /ledger settle': 'Money you got back',
    'POST /planning save': 'Scheduled payment',
    'POST /planning post': 'Recording a scheduled payment',
    'POST /planning skip': 'Skipping a scheduled payment',
    'POST /planning pause': 'Pausing a scheduled payment',
    'POST /planning resume': 'Resuming a scheduled payment',
    'POST /planning delete': 'Deleting a scheduled payment',
    'POST /planning budget': 'Budget',
    'POST /planning copy': 'Copying budgets',
    'POST /transactions/copy-income': 'Copying last month’s income',
    'POST /transactions/bulk-create': 'Imported transactions',
    'POST /automation/confirm': 'Reviewed entries',
    'POST /automation/rules': 'Merchant rule',
    'POST /automation/remove': 'Deleting a merchant rule',
    'PATCH /settings': 'Settings',
    'PATCH /goals/reorder': 'Order of goals',
}

// A waiting change in a few words, such as 'Lunch, ₹240'.
export function describeOp({ method, path, body }: Op, book: Book | null) {
    const fields = (body ?? {}) as {
        action?: string
        amount?: number
        name?: string
        payee?: string
        person?: string
    }
    const [, table, id, part] = path.split('/')
    const known =
        ACTIONS[[method, path, fields.action].filter(Boolean).join(' ')]
    const row =
        table === 'transactions'
            ? book?.transactions.find((t) => t.id === id)?.payee
            : table === 'accounts' ||
                table === 'categories' ||
                table === 'goals'
              ? book?.[table].find((r) => r.id === id)?.name
              : undefined
    const noun = part ? `${part.replace(/s$/, '')} of a goal` : NOUNS[table]
    const name = fields.name || fields.payee || fields.person || row

    let title: string | undefined | null = known
    if (!title && (method === 'DELETE' || id === 'bulk-delete'))
        title = `Deleting ${row || `a ${noun}`}`
    title ??=
        method === 'PATCH' ? `Changing ${row || name || `a ${noun}`}` : name
    title ??= `New ${noun}`
    if (known && name) title = `${known}: ${name}`
    return fields.amount ? `${title}, ${money(Math.abs(fields.amount))}` : title
}

import { type Draft, type Rule, ruleCategory } from './automation'
import { today } from './days'

type Option = { id: string; name: string }
type Known = {
    accounts: Option[]
    categories: Option[]
    rules: Rule[]
    defaultAccountId?: string | null
    defaultCategoryId?: string | null
}

const AMOUNT = /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(k\b)?/i
const INCOME = /\b(received|salary|earned|credited|cashback|got)\b/i
const FILLER =
    /\b(rs|inr|rupees|spent|paid|received|on|at|for|from|to|in|via|using|today)\b|₹/gi

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// The longest name that appears in the message as whole words.
const mentioned = (options: Option[], message: string) =>
    options
        .filter(({ name }) =>
            new RegExp(`(^|\\W)${escaped(name)}(\\W|$)`, 'i').test(message)
        )
        .sort((a, b) => b.name.length - a.name.length)[0]

// Reads one short entry such as 'Chai 40 from Cash' without Gemini, for when
// there is no internet. It is a starting point to check, never saved as it is.
export function plainEntry(message: string, known: Known): Draft | null {
    const found = message.match(AMOUNT)
    if (!found) return null
    const [text, digits, thousands] = found
    const amount = Number(digits.replaceAll(',', '')) * (thousands ? 1000 : 1)
    if (!amount || amount > 2_000_000) return null

    const account = mentioned(known.accounts, message)
    const named = mentioned(known.categories, message)
    const payee = message
        .replace(text, ' ')
        .replace(account?.name ?? '', ' ')
        .replace(FILLER, ' ')
        .replace(/[\s,.]+/g, ' ')
        .trim()
    return {
        id: crypto.randomUUID(),
        payee: (payee || named?.name || 'Entry').slice(0, 150),
        notes: '',
        date: today(),
        amount: Math.round(amount * 1000) * (INCOME.test(message) ? 1 : -1),
        accountId: account?.id ?? known.defaultAccountId ?? '',
        categoryId:
            ruleCategory(payee, known.rules) ??
            named?.id ??
            known.defaultCategoryId ??
            '',
    }
}

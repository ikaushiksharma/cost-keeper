import { ruleCategory, type Rule } from './automation'
import { format, isValid, parse } from 'date-fns'
import { convertAmountToMilliunits } from './utils'

export type Mapping = Record<string, string | null>
export type ImportRow = {
    date: string
    amount: number
    payee: string
    categoryId: string
    accountId: string
}
type Category = { name: string; id: string }
export const fields = ['date', 'amount', 'debit', 'credit', 'payee', 'category']
export const maxImportRows = 3000

export function initialMapping(headers: string[]): Mapping {
    const used = new Set<string>()
    return Object.fromEntries(
        headers.map((name, i) => {
            const normalized = name
                .replace(/^\uFEFF/, '')
                .trim()
                .toLowerCase()
            const field =
                fields.includes(normalized) && !used.has(normalized)
                    ? normalized
                    : null
            used.add(normalized)
            return [`column_${i}`, field]
        })
    )
}

export function parseMoney(input: string) {
    const clean = input
        .trim()
        .replace(/^(?:₹|INR)\s*/i, '')
        .replace(/^\((.+)\)$/, '-$1')
    if (
        !/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(
            clean
        )
    )
        return null
    const value = convertAmountToMilliunits(Number(clean.replaceAll(',', '')))
    return Math.abs(value) <= 2147483647 ? value : null
}

function parseDay(input: string, monthFirst: boolean) {
    const formats = [
        'yyyy-MM-dd',
        'yyyy-MM-dd HH:mm:ss',
        'yyyy/MM/dd',
        'd-MMM-yyyy',
        'd MMM yyyy',
        ...(monthFirst ? ['M/d/yyyy', 'M-d-yyyy'] : ['d/M/yyyy', 'd-M-yyyy']),
    ]
    for (const pattern of formats) {
        const day = parse(input, pattern, new Date(2000, 0, 1))
        if (isValid(day) && day.getFullYear() >= 1000)
            return format(day, 'yyyy-MM-dd')
    }
    return null
}

export function importKey(row: {
    date: string
    amount: number
    payee: string | null
}) {
    return JSON.stringify([
        row.date,
        row.amount,
        row.payee?.trim().toLowerCase() ?? '',
    ])
}

export function reviewCSV(
    data: string[][],
    mapping: Mapping,
    accountId: string,
    categories: Category[],
    fallback: string,
    monthFirst: boolean,
    rules: Rule[] = []
) {
    const rows: { line: number; value: ImportRow }[] = []
    const issues: string[] = []
    const fieldsByIndex = data[0].map((_, i) => mapping[`column_${i}`])
    const column = (name: string) => fieldsByIndex.indexOf(name)
    const split = column('amount') < 0
    const ready =
        column('date') >= 0 &&
        (split
            ? column('debit') >= 0 || column('credit') >= 0
            : column('debit') < 0 && column('credit') < 0)
    if (!ready) return { ready, rows, issues }
    for (const [index, row] of data.entries()) {
        if (!index || !row.some((cell) => cell.trim())) continue
        const line = index + 1
        const get = (name: string) => row[column(name)]?.trim() ?? ''
        const day = parseDay(get('date'), monthFirst)
        const category = get('category')
        const matches = category
            ? categories.filter(
                  (c) => c.name.trim().toLowerCase() === category.toLowerCase()
              )
            : []
        const categoryId = category
            ? matches.length === 1
                ? matches[0].id
                : null
            : ruleCategory(get('payee'), rules) || fallback
        const debit = parseMoney(get('debit') || '0')
        const credit = parseMoney(get('credit') || '0')
        const amount = split
            ? debit === null || credit === null || (debit && credit)
                ? null
                : Math.abs(credit) - Math.abs(debit)
            : parseMoney(get('amount'))
        let error = ''
        if (row.length !== data[0].length)
            error = 'Column count differs from header'
        else if (!day) error = 'Check the date or date order'
        else if (!amount)
            error = 'Enter one non-zero amount with up to two decimal places'
        else if (!categoryId)
            error = category
                ? `Unknown or ambiguous category “${category}”`
                : 'Choose a default category'
        if (error || !day || !amount || !categoryId) {
            issues.push(`Row ${line} · ${error}`)
            continue
        }
        rows.push({
            line,
            value: {
                date: day,
                amount,
                accountId,
                categoryId,
                payee: get('payee'),
            },
        })
    }
    return { ready, rows, issues }
}

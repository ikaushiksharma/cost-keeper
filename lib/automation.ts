import { z } from 'zod'
import { convertAmountToMilliunits } from './utils'

export type Rule = { pattern: string; exact: boolean; categoryId: string }
export function ruleCategory(payee: string, rules: Rule[]) {
    const name = payee.trim().toLowerCase()
    return rules
        .filter((r) =>
            r.exact ? name === r.pattern : name.includes(r.pattern)
        )
        .sort(
            (a, b) =>
                Number(b.exact) - Number(a.exact) ||
                b.pattern.length - a.pattern.length ||
                a.pattern.localeCompare(b.pattern)
        )[0]?.categoryId
}
export const draft = z.object({
    id: z.uuid(),
    payee: z.string().trim().min(1).max(150),
    notes: z.string().trim().max(500),
    date: z.iso.date(),
    amount: z
        .int()
        .min(-2147483647)
        .max(2147483647)
        .refine((n) => n !== 0),
    categoryId: z.string().max(150),
    accountId: z.string().max(150),
})
export type Draft = z.infer<typeof draft>
export const drafts = z
    .array(draft)
    .min(1)
    .max(25)
    .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length)
export const extracted = z
    .array(
        z.object({
            amount: z
                .number()
                .finite()
                .transform(convertAmountToMilliunits)
                .pipe(draft.shape.amount),
            date: z.iso.date(),
            payee: z.string().trim().min(1).max(150),
            notes: z.string().max(500).nullish(),
            accountHint: z.string().max(150).nullish(),
            categoryHint: z.string().max(150).nullish(),
        })
    )
    .min(1)
    .max(25)
export const imageType = z.enum(['image/jpeg', 'image/png', 'image/webp'])
export const scan = z.object({
    mimeType: imageType,
    data: z.string().min(16).max(4000000).base64(),
})
export type Scan = z.infer<typeof scan>

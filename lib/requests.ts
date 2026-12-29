import { z } from 'zod'

import { accountTypes } from '@/lib/account-types'
import { drafts } from '@/lib/automation'
import { maxImportRows } from '@/lib/csv-import'
import { today } from '@/lib/days'

// What each change to the data must look like. The server checks requests with
// these, and so does the copy of the ledger on the device, so a change made
// offline isn't refused later for something that could have been said at once.

const id = z.string().min(1).max(128)
const amount = z.int().positive().max(2147483647)
const signedAmount = z
    .int()
    .min(-2147483647)
    .max(2147483647)
    .refine((n) => n !== 0)
const month = z.string().regex(/^20\d\d-(0[1-9]|1[012])$/)

export const idsRequest = z.object({ ids: z.array(z.string()) })

const name = z.string().trim().min(1, 'Enter a name')
const optionalText = z.string().nullable().optional()

export const accountRequest = z.object({
    name,
    excludeFromHome: z.boolean().optional(),
    opening: z.int32().optional(),
    type: z.enum(accountTypes).optional(),
    archived: z.boolean().optional(),
})

export const categoryRequest = z.object({
    name,
    icon: z.string().max(8).nullable().optional(),
    color: z
        .string()
        .regex(/^#[a-f0-9]{6}$/i)
        .nullable()
        .optional(),
})

export const settingsRequest = z.object({
    dateTimeMode: z.boolean().optional(),
    defaultAccountId: z.string().nullable().optional(),
    defaultCategoryId: z.string().nullable().optional(),
})

// Goal links are only written by the goals API, which checks the goal belongs
// to the user. Generic writes must not be able to attach rows to any goal.
export const transactionRequest = z.object({
    date: z.coerce.date<Date>(),
    amount: z.int32(),
    payee: optionalText,
    notes: optionalText,
    accountId: z.string(),
    categoryId: z.string(),
})

export const importRequest = z
    .array(transactionRequest)
    .min(1)
    .max(maxImportRows)

export const importMatchesRequest = z.object({
    accountId: z.string().min(1),
    days: z.array(z.iso.date()).min(1).max(maxImportRows),
})

export const copyIncomeRequest = z.object({
    ids: z.array(z.string().min(1)).min(1),
    month: z.string().regex(/^\d{4}-\d{2}$/),
})

export const ruleRequest = z.object({
    pattern: z.string().trim().min(1).max(80).toLowerCase(),
    exact: z.boolean(),
    categoryId: z.string().min(1),
})

export const confirmRequest = z.object({
    rows: drafts,
    source: z.enum(['batch', 'receipt']),
})

const goalStatus = z.enum(['active', 'paused', 'archived'])
export type GoalStatus = z.infer<typeof goalStatus>
const goalDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use yyyy-MM-dd')

export const goalPeriodRequest = z
    .object({
        startsOn: goalDay,
        endsOn: goalDay,
        // Milliunits, always positive.
        targetAmount: z.number().int().positive(),
        // Signed milliunits carried in from the previous period.
        carryIn: z.number().int().optional(),
        label: z.string().trim().max(60).nullable().optional(),
    })
    .refine((p) => p.endsOn >= p.startsOn, {
        message: 'End date must be on or after the start date',
        path: ['endsOn'],
    })

const goalFields = z.object({
    name: z.string().trim().min(1).max(80),
    kind: z.enum(['save', 'payoff', 'allowance']),
    cadence: z.enum(['month', 'quarter', 'half_year', 'year', 'custom']),
    carryOver: z.enum(['none', 'surplus', 'shortfall', 'both']).optional(),
    categoryId: z.string().nullable().optional(),
    accountId: z.string().nullable().optional(),
    notes: z.string().max(500).nullable().optional(),
})
export const newGoalRequest = goalFields.extend({ period: goalPeriodRequest })
export const goalRequest = goalFields.extend({ status: goalStatus }).partial()
export const reorderGoalsRequest = z.object({
    ids: z.array(z.string()).min(1).max(500),
})

export const contributionRequest = z.object({
    // Milliunits, entered as a positive number.
    amount: z.number().int().positive().max(2147483647),
    reverse: z.boolean().optional(),
    destination: z.string().min(1).optional(),
    date: z.coerce.date(),
    payee: z.string().trim().max(120).nullable().optional(),
    notes: z.string().max(500).nullable().optional(),
    accountId: z.string().nullable().optional(),
})

const ledgerDay = z.iso.date().refine((day) => day <= today())
export const ledgerRequest = z.discriminatedUnion('action', [
    z.object({
        action: z.literal('transfer'),
        from: id,
        to: id,
        amount,
        date: ledgerDay,
    }),
    z.object({
        action: z.literal('adjust'),
        account: id,
        amount: signedAmount,
        reason: z.string().trim().min(1).max(150),
        date: ledgerDay,
    }),
    z.object({
        action: z.literal('refund'),
        original: id,
        amount,
        date: ledgerDay,
    }),
    z.object({
        action: z.literal('track'),
        original: id.optional(),
        person: z.string().trim().min(1).max(100),
        amount: signedAmount,
    }),
    z.object({ action: z.literal('cancel'), id }),
    z.object({
        action: z.literal('settle'),
        id,
        account: id,
        date: ledgerDay,
    }),
])

const scheduleTarget = z.object({ id, revision: id })
export const planningRequest = z.discriminatedUnion('action', [
    z.object({
        action: z.literal('save'),
        target: scheduleTarget.optional(),
        name: z.string().trim().min(1).max(120),
        amount: amount.or(z.int().negative().min(-2147483647)),
        accountId: id,
        categoryId: id,
        due: z.iso.date(),
        until: z.iso.date().nullable(),
        frequency: z.int().min(1).max(365),
        unit: z.enum(['day', 'week', 'month', 'year']),
        automatic: z.boolean(),
        subscription: z.boolean(),
    }),
    scheduleTarget.extend({
        action: z.enum(['pause', 'resume', 'skip', 'delete', 'post']),
        amount: amount.optional(),
    }),
    z.object({
        action: z.literal('budget'),
        month,
        amount: amount.nullable(),
        categoryId: id.nullable(),
    }),
    z.object({ action: z.literal('copy'), month, roll: z.boolean() }),
])
export { month as monthRequest }

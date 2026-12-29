'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { AmountInput } from '@/components/amount-input'
import { CategoryIcon } from '@/components/category-icon'
import { DayField } from '@/components/day-field'
import { Field, FormError } from '@/components/field'
import { Money } from '@/components/money'
import { Picker } from '@/components/picker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useGetAccounts } from '@/features/accounts/api/use-get-accounts'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { useConfirm } from '@/hooks/use-confirm'
import { ensureOk } from '@/lib/api-error'
import { type Draft, draft } from '@/lib/automation'
import { shortDay, today } from '@/lib/days'
import { client } from '@/lib/hono'
import { cn, convertAmountToMilliunits } from '@/lib/utils'

export type Review = {
    source: 'batch' | 'receipt' | 'offline'
    rows: Draft[]
}

const isReady = (row: Draft) =>
    draft.safeParse(row).success && !!row.accountId && !!row.categoryId

const entries = (count: number) =>
    `${count} ${count === 1 ? 'entry' : 'entries'}`

function useSaveEntries() {
    const cache = useQueryClient()
    return useMutation({
        mutationFn: async (review: Review) => {
            const response = await client.api.automation.confirm.$post({
                json: review,
            })
            await ensureOk(response, 'Check the entries and retry.')
            const result = await response.json()
            if (!('created' in result)) throw Error('Could not save entries.')
            return result.created
        },
        onSuccess: (created, { rows }) => {
            const known = rows.length - created
            toast.success(
                created
                    ? `Saved ${entries(created)}.`
                    : 'Already saved, so nothing was added twice.',
                {
                    description:
                        created && known
                            ? `${entries(known)} had been saved before.`
                            : undefined,
                }
            )
            return Promise.all(
                ['transactions', 'summary'].map((key) =>
                    cache.invalidateQueries({ queryKey: [key] })
                )
            )
        },
    })
}

type EntryProps = {
    row: Draft
    number: number
    open: boolean
    onToggle: () => void
    onChange: (fields: Partial<Draft>) => void
    onRemove: () => void
}

function Entry({
    row,
    number,
    open,
    onToggle,
    onChange,
    onRemove,
}: EntryProps) {
    const accounts = useGetAccounts()
    const categories = useGetCategories()
    // Half-typed amounts such as '12.' only exist as text.
    const [amount, setAmount] = useState(
        row.amount ? String(row.amount / 1000) : ''
    )
    const category = categories.data?.find((c) => c.id === row.categoryId)
    const account = accounts.data?.find((a) => a.id === row.accountId)
    return (
        <li className="rounded-md border">
            <div className="flex items-center gap-1 p-2">
                <button
                    type="button"
                    aria-expanded={open}
                    onClick={onToggle}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-sm p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                    <CategoryIcon {...category} name={row.payee} />
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                            {row.payee || 'No payee'}
                        </span>
                        <span
                            className={cn(
                                'block truncate text-xs',
                                isReady(row)
                                    ? 'text-muted-foreground'
                                    : 'text-expense'
                            )}
                        >
                            {[
                                category?.name ?? 'Choose a category',
                                account?.name ?? 'Choose an account',
                                row.date && shortDay(row.date, today()),
                            ]
                                .filter(Boolean)
                                .join(' · ')}
                        </span>
                    </span>
                    <Money signed value={row.amount} className="text-sm" />
                    <ChevronDown
                        className={cn(
                            'size-4 shrink-0 text-muted-foreground transition-transform',
                            open && 'rotate-180'
                        )}
                    />
                </button>
                <Button
                    type="button"
                    variant="ghost"
                    className="size-8 shrink-0 p-0"
                    aria-label={`Remove entry ${number}`}
                    onClick={onRemove}
                >
                    <Trash2 className="size-4" />
                </Button>
            </div>
            {open && (
                <div className="grid grid-cols-2 gap-3 border-t p-3">
                    <Field label="Payee" className="col-span-2">
                        {(id) => (
                            <Input
                                id={id}
                                maxLength={150}
                                value={row.payee}
                                onChange={(e) =>
                                    onChange({ payee: e.target.value })
                                }
                            />
                        )}
                    </Field>
                    <Field label="Amount" className="col-span-2">
                        {(id) => (
                            <AmountInput
                                id={id}
                                value={amount}
                                onChange={(value) => {
                                    setAmount(value ?? '')
                                    onChange({
                                        amount: convertAmountToMilliunits(
                                            Number(value) || 0
                                        ),
                                    })
                                }}
                            />
                        )}
                    </Field>
                    <Field label="Account">
                        {(id) => (
                            <Picker
                                id={id}
                                value={row.accountId}
                                onChange={(accountId) =>
                                    onChange({ accountId })
                                }
                                options={(accounts.data ?? []).map((a) => ({
                                    value: a.id,
                                    label: a.name,
                                }))}
                            />
                        )}
                    </Field>
                    <Field label="Category">
                        {(id) => (
                            <Picker
                                id={id}
                                value={row.categoryId}
                                onChange={(categoryId) =>
                                    onChange({ categoryId })
                                }
                                options={(categories.data ?? []).map((c) => ({
                                    value: c.id,
                                    label: `${c.icon ?? ''} ${c.name}`,
                                }))}
                            />
                        )}
                    </Field>
                    <Field label="Date">
                        {(id) => (
                            <DayField
                                id={id}
                                value={row.date}
                                onChange={(date) => onChange({ date })}
                            />
                        )}
                    </Field>
                    <Field label="Notes">
                        {(id) => (
                            <Input
                                id={id}
                                maxLength={500}
                                placeholder="Optional"
                                value={row.notes}
                                onChange={(e) =>
                                    onChange({ notes: e.target.value })
                                }
                            />
                        )}
                    </Field>
                </div>
            )}
        </li>
    )
}

type ReviewEntriesProps = {
    initial: Review
    onDiscard: (row: Draft) => void
    onSaved: (rows: Draft[]) => void
}

export function ReviewEntries({
    initial,
    onDiscard,
    onSaved,
}: ReviewEntriesProps) {
    const [rows, setRows] = useState(initial.rows)
    // Only what needs attention starts open, so a long list reads at a glance.
    const [open, setOpen] = useState<string | undefined>(
        () =>
            (initial.rows.length === 1
                ? initial.rows
                : initial.rows.filter((row) => !isReady(row)).slice(0, 1)
            ).map((row) => row.id)[0]
    )
    const save = useSaveEntries()
    const [ConfirmDialog, confirm] = useConfirm(
        'Delete this draft?',
        'It’s only stored on this device, so it can’t be brought back.',
        { confirmLabel: 'Delete', destructive: true }
    )
    const ready = rows.every(isReady)

    return (
        <form
            className="min-w-0 space-y-3"
            onSubmit={(event) => {
                event.preventDefault()
                if (ready)
                    save.mutate(
                        { source: initial.source, rows },
                        { onSuccess: () => onSaved(rows) }
                    )
            }}
        >
            <ConfirmDialog />
            <fieldset disabled={save.isPending} className="min-w-0">
                <ul className="space-y-2">
                    {rows.map((row, i) => (
                        <Entry
                            key={row.id}
                            row={row}
                            number={i + 1}
                            open={open === row.id}
                            onToggle={() =>
                                setOpen(open === row.id ? undefined : row.id)
                            }
                            onChange={(fields) =>
                                setRows(
                                    rows.map((other) =>
                                        other.id === row.id
                                            ? { ...other, ...fields }
                                            : other
                                    )
                                )
                            }
                            onRemove={async () => {
                                if (
                                    initial.source === 'offline' &&
                                    !(await confirm())
                                )
                                    return
                                onDiscard(row)
                                setRows(rows.filter((r) => r.id !== row.id))
                            }}
                        />
                    ))}
                </ul>
            </fieldset>
            <div className="sticky -bottom-5 -mx-5 -mb-5 space-y-2 border-t bg-card px-5 py-4 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6">
                <FormError>{save.error?.message}</FormError>
                {!ready && (
                    <p className="text-sm text-muted-foreground">
                        Each entry needs a payee, amount, account and category.
                    </p>
                )}
                <Button className="w-full" disabled={save.isPending || !ready}>
                    Save {entries(rows.length)}
                </Button>
            </div>
        </form>
    )
}

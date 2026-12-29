'use client'

import { type FormEvent, useState } from 'react'

import { DayField } from '@/components/day-field'
import { Field, FormError } from '@/components/field'
import { MoneyInput } from '@/components/money-input'
import { Picker } from '@/components/picker'
import { Segmented } from '@/components/segmented'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { useGetAccounts } from '@/features/accounts/api/use-get-accounts'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import type { Schedule } from '@/lib/planning'
import { convertAmountToMilliunits } from '@/lib/utils'
import { type PlanRule, useSavePlan } from './use-plan'

type Kind = 'expense' | 'subscription' | 'income'
const kinds = [
    { value: 'expense' as const, label: 'Bill' },
    { value: 'subscription' as const, label: 'Subscription' },
    { value: 'income' as const, label: 'Income' },
]
const units = ['day', 'week', 'month', 'year'] as const

type ScheduleSheetProps = {
    rule: PlanRule | null
    now: string
    // Whether the daily job that records automatic payments is set up.
    configured: boolean
    onClose: () => void
}

export function ScheduleSheet({
    rule,
    now,
    configured,
    onClose,
}: ScheduleSheetProps) {
    const save = useSavePlan()
    const accounts = useGetAccounts()
    const categories = useGetCategories()
    const [kind, setKind] = useState<Kind>(
        rule?.subscription
            ? 'subscription'
            : rule && rule.amount > 0
              ? 'income'
              : 'expense'
    )
    const [form, setForm] = useState({
        name: rule?.name ?? '',
        amount: rule ? String(Math.abs(rule.amount) / 1000) : '',
        accountId: rule?.accountId ?? '',
        categoryId: rule?.categoryId ?? '',
        frequency: String(rule?.frequency ?? 1),
        unit: (rule?.unit ?? 'month') as Schedule['unit'],
        due: rule?.due ?? now,
        until: rule?.until ?? '',
        automatic: rule?.automatic ?? false,
    })
    const set = (fields: Partial<typeof form>) =>
        setForm((previous) => ({ ...previous, ...fields }))

    const amount = convertAmountToMilliunits(Number(form.amount))
    const ready =
        form.name.trim() &&
        amount > 0 &&
        form.accountId &&
        form.categoryId &&
        Number(form.frequency) >= 1

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (!ready) return
        save.mutate(
            {
                ...form,
                action: 'save',
                target: rule
                    ? { id: rule.id, revision: rule.revision }
                    : undefined,
                amount: kind === 'income' ? amount : -amount,
                subscription: kind === 'subscription',
                frequency: Number(form.frequency),
                until: form.until || null,
            },
            { onSuccess: onClose }
        )
    }

    return (
        <Sheet open onOpenChange={onClose}>
            <SheetContent className="space-y-4">
                <SheetHeader>
                    <SheetTitle>
                        {rule ? 'Edit schedule' : 'New schedule'}
                    </SheetTitle>
                    <SheetDescription>
                        {rule
                            ? 'Changes apply from the next due date. Earlier entries stay as they are.'
                            : 'Something you pay or receive again and again.'}
                    </SheetDescription>
                </SheetHeader>
                <form className="space-y-5 pt-2" onSubmit={submit}>
                    <Segmented
                        label="Type"
                        className="flex w-full"
                        value={kind}
                        onChange={setKind}
                        options={kinds}
                    />
                    <Field label="Name">
                        {(id) => (
                            <Input
                                id={id}
                                maxLength={120}
                                value={form.name}
                                onChange={(e) => set({ name: e.target.value })}
                                placeholder={
                                    kind === 'income'
                                        ? 'e.g. Salary'
                                        : kind === 'subscription'
                                          ? 'e.g. Netflix'
                                          : 'e.g. Rent'
                                }
                            />
                        )}
                    </Field>
                    <Field label="Amount">
                        {(id) => (
                            <MoneyInput
                                id={id}
                                value={form.amount}
                                onChange={(value) => set({ amount: value })}
                                className="h-12 text-lg"
                            />
                        )}
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Account">
                            {(id) => (
                                <Picker
                                    id={id}
                                    value={form.accountId}
                                    onChange={(accountId) => set({ accountId })}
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
                                    value={form.categoryId}
                                    onChange={(categoryId) =>
                                        set({ categoryId })
                                    }
                                    options={(categories.data ?? []).map(
                                        (c) => ({
                                            value: c.id,
                                            label: `${c.icon ?? ''} ${c.name}`,
                                        })
                                    )}
                                />
                            )}
                        </Field>
                    </div>
                    <Field label="Repeats every">
                        {(id) => (
                            <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3">
                                <Input
                                    id={id}
                                    type="number"
                                    inputMode="numeric"
                                    min="1"
                                    max="365"
                                    required
                                    value={form.frequency}
                                    onChange={(e) =>
                                        set({ frequency: e.target.value })
                                    }
                                />
                                <Picker
                                    label="Unit"
                                    value={form.unit}
                                    onChange={(unit) => set({ unit })}
                                    options={units.map((unit) => ({
                                        value: unit,
                                        label:
                                            Number(form.frequency) === 1
                                                ? unit
                                                : `${unit}s`,
                                    }))}
                                />
                            </div>
                        )}
                    </Field>
                    <Field label="Next due">
                        {(id) => (
                            <DayField
                                id={id}
                                value={form.due}
                                onChange={(due) => set({ due })}
                            />
                        )}
                    </Field>
                    <Field label="Ends">
                        {(id) => (
                            <DayField
                                id={id}
                                value={form.until}
                                min={form.due}
                                onChange={(until) => set({ until })}
                                emptyLabel="Never"
                            />
                        )}
                    </Field>
                    <div className="flex items-start justify-between gap-4 rounded-md border p-4">
                        <div className="space-y-1">
                            <Label htmlFor="schedule-automatic">
                                Record automatically
                            </Label>
                            <p className="text-xs text-muted-foreground">
                                {form.automatic && !configured
                                    ? 'The daily job isn’t set up on this server yet, so record due payments yourself for now.'
                                    : 'Adds the entry on its due date. No money is moved.'}
                            </p>
                        </div>
                        <Switch
                            id="schedule-automatic"
                            checked={form.automatic}
                            onCheckedChange={(automatic) => set({ automatic })}
                        />
                    </div>
                    <FormError>{save.error?.message}</FormError>
                    <Button
                        className="w-full"
                        size="lg"
                        disabled={save.isPending || !ready}
                    >
                        Save schedule
                    </Button>
                    {accounts.data &&
                        categories.data &&
                        !(accounts.data.length && categories.data.length) && (
                            <p className="text-sm text-muted-foreground">
                                Add an account and a category first.
                            </p>
                        )}
                </form>
            </SheetContent>
        </Sheet>
    )
}

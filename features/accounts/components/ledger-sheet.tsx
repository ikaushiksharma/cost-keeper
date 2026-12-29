'use client'

import { type FormEvent, useState } from 'react'
import { toast } from 'sonner'

import { DayField } from '@/components/day-field'
import { Field, FormError } from '@/components/field'
import { MoneyInput } from '@/components/money-input'
import { Picker } from '@/components/picker'
import { Segmented } from '@/components/segmented'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet'
import { today } from '@/lib/days'
import { convertAmountToMilliunits, money } from '@/lib/utils'
import { useGetAccounts } from '../api/use-get-accounts'
import {
    type LedgerAction,
    type Reimbursement,
    useLedgerAction,
} from '../api/use-ledger'

type Purchase = { id: string; remaining: number; day: string }

export type LedgerTask =
    | { type: 'transfer' }
    | { type: 'adjust' }
    | { type: 'refund'; purchase: Purchase }
    | { type: 'track'; purchase?: Purchase }
    | { type: 'settle'; claim: Reimbursement }

const COPY: Record<
    LedgerTask['type'],
    { title: string; description: string; done: string }
> = {
    transfer: {
        title: 'Transfer money',
        description:
            'Between your own accounts. It doesn’t count as income or spending.',
        done: 'Transfer recorded.',
    },
    adjust: {
        title: 'Adjust balance',
        description:
            'Make an account match your bank. It doesn’t count as income or spending.',
        done: 'Balance adjusted.',
    },
    refund: {
        title: 'Record refund',
        description: 'Money that came back from this purchase.',
        done: 'Refund recorded.',
    },
    track: {
        title: 'Track reimbursement',
        description: 'Balances stay the same until it’s settled.',
        done: 'Reimbursement added.',
    },
    settle: {
        title: 'Mark as settled',
        description: 'Records the payment in the account you choose.',
        done: 'Reimbursement settled.',
    },
}

export function LedgerSheet({
    task,
    onClose,
}: {
    task: LedgerTask
    onClose: () => void
}) {
    // The full list is refetched after every entry, so its balances are current.
    const accounts = useGetAccounts(true).data?.filter((a) => !a.archived) ?? []
    const save = useLedgerAction()
    const purchase = 'purchase' in task ? task.purchase : undefined
    const [form, setForm] = useState({
        account: '',
        to: '',
        amount: '',
        date: today(),
        person: '',
        reason: 'Matched with bank',
        direction: 'receive' as 'receive' | 'pay',
    })
    const set = (fields: Partial<typeof form>) =>
        setForm((previous) => ({ ...previous, ...fields }))

    const copy = COPY[task.type]
    const balance = accounts.find((a) => a.id === form.account)?.balance ?? 0
    const typed = convertAmountToMilliunits(Number(form.amount))
    // People know what the bank says, not by how much the app is off.
    const difference = typed - balance
    const tooMuch = !!purchase && typed > purchase.remaining

    const action = ((): LedgerAction | undefined => {
        const { account, date } = form
        switch (task.type) {
            case 'transfer':
                return account && form.to && typed > 0
                    ? {
                          action: 'transfer',
                          from: account,
                          to: form.to,
                          amount: typed,
                          date,
                      }
                    : undefined
            case 'adjust':
                return account &&
                    form.amount &&
                    difference &&
                    form.reason.trim()
                    ? {
                          action: 'adjust',
                          account,
                          amount: difference,
                          reason: form.reason,
                          date,
                      }
                    : undefined
            case 'refund':
                return typed > 0 && !tooMuch
                    ? {
                          action: 'refund',
                          original: task.purchase.id,
                          amount: typed,
                          date,
                      }
                    : undefined
            case 'track':
                return form.person.trim() && typed > 0 && !tooMuch
                    ? {
                          action: 'track',
                          original: purchase?.id,
                          person: form.person,
                          amount: form.direction === 'pay' ? -typed : typed,
                      }
                    : undefined
            case 'settle':
                return account
                    ? {
                          action: 'settle',
                          id: task.claim.id,
                          account,
                          date,
                      }
                    : undefined
        }
    })()

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (!action) return
        save.mutate(action, {
            onSuccess: () => {
                toast.success(copy.done)
                onClose()
            },
        })
    }

    const accountField = (
        label: string,
        key: 'account' | 'to',
        exclude?: string
    ) => (
        <Field label={label}>
            {(id) => (
                <Picker
                    id={id}
                    placeholder="Choose account"
                    value={form[key]}
                    onChange={(value) =>
                        set({
                            [key]: value,
                            ...(key === 'account' &&
                                value === form.to && { to: '' }),
                        })
                    }
                    options={accounts
                        .filter((a) => a.id !== exclude)
                        .map((a) => ({
                            value: a.id,
                            label: `${a.name} · ${money(a.balance)}`,
                        }))}
                />
            )}
        </Field>
    )

    return (
        <Sheet open onOpenChange={onClose}>
            <SheetContent className="space-y-4">
                <SheetHeader>
                    <SheetTitle>{copy.title}</SheetTitle>
                    <SheetDescription>
                        {task.type === 'settle'
                            ? `${task.claim.person} · ${money(Math.abs(task.claim.amount))}. ${copy.description}`
                            : copy.description}
                    </SheetDescription>
                </SheetHeader>
                <form className="space-y-5 pt-2" onSubmit={submit}>
                    {task.type === 'track' && (
                        <>
                            {!purchase && (
                                <Segmented
                                    label="Direction"
                                    className="flex w-full"
                                    value={form.direction}
                                    onChange={(direction) => set({ direction })}
                                    options={[
                                        {
                                            value: 'receive',
                                            label: 'Owed to me',
                                        },
                                        { value: 'pay', label: 'I owe' },
                                    ]}
                                />
                            )}
                            <Field label="Person">
                                {(id) => (
                                    <Input
                                        id={id}
                                        maxLength={100}
                                        placeholder="e.g. Rohan"
                                        value={form.person}
                                        onChange={(e) =>
                                            set({ person: e.target.value })
                                        }
                                    />
                                )}
                            </Field>
                        </>
                    )}
                    {task.type === 'transfer' && (
                        <>
                            {accountField('From', 'account')}
                            {accountField('To', 'to', form.account)}
                        </>
                    )}
                    {(task.type === 'adjust' || task.type === 'settle') &&
                        accountField('Account', 'account')}
                    {task.type !== 'settle' && (
                        <Field
                            label={
                                task.type === 'adjust'
                                    ? 'Balance it should show'
                                    : 'Amount'
                            }
                            hint={
                                purchase ? (
                                    <span
                                        className={
                                            tooMuch ? 'text-expense' : undefined
                                        }
                                    >
                                        Up to {money(purchase.remaining)}
                                    </span>
                                ) : (
                                    task.type === 'adjust' &&
                                    form.account &&
                                    form.amount &&
                                    (difference
                                        ? `${difference > 0 ? 'Adds' : 'Takes off'} ${money(Math.abs(difference))}.`
                                        : 'It already shows this balance.')
                                )
                            }
                        >
                            {(id) => (
                                <MoneyInput
                                    id={id}
                                    allowNegative={task.type === 'adjust'}
                                    value={form.amount}
                                    onChange={(amount) => set({ amount })}
                                    className="h-12 text-lg"
                                />
                            )}
                        </Field>
                    )}
                    {task.type === 'adjust' && (
                        <Field label="Reason">
                            {(id) => (
                                <Input
                                    id={id}
                                    maxLength={150}
                                    value={form.reason}
                                    onChange={(e) =>
                                        set({ reason: e.target.value })
                                    }
                                />
                            )}
                        </Field>
                    )}
                    {task.type !== 'track' && (
                        <Field label="Date">
                            {(id) => (
                                <DayField
                                    id={id}
                                    value={form.date}
                                    min={
                                        task.type === 'refund'
                                            ? task.purchase.day
                                            : undefined
                                    }
                                    max={today()}
                                    onChange={(date) => set({ date })}
                                />
                            )}
                        </Field>
                    )}
                    <FormError>{save.error?.message}</FormError>
                    <Button
                        className="w-full"
                        size="lg"
                        disabled={!action || save.isPending}
                    >
                        {copy.title}
                    </Button>
                </form>
            </SheetContent>
        </Sheet>
    )
}

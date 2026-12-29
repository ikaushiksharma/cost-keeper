'use client'

import { addMonths, format, parseISO } from 'date-fns'
import { type FormEvent, useState } from 'react'

import { Field, FormError } from '@/components/field'
import { MoneyInput } from '@/components/money-input'
import { Picker } from '@/components/picker'
import { Button } from '@/components/ui/button'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { convertAmountToMilliunits, money } from '@/lib/utils'
import { type Plan, usePlan, useSavePlan } from './use-plan'

// No category means spending as a whole.
export const spentOn = ({ plan }: Plan, categoryId: string | null) =>
    categoryId ? plan.byCategory[categoryId] || 0 : plan.spent

type BudgetDialogProps = {
    data: Plan
    month: string
    limit: Plan['limits'][number] | null
    onClose: () => void
}

export function BudgetDialog({
    data,
    month,
    limit,
    onClose,
}: BudgetDialogProps) {
    const save = useSavePlan()
    const categories = useGetCategories()
    const before = addMonths(parseISO(`${month}-01`), -1)
    const previous = usePlan(
        { month: format(before, 'yyyy-MM') },
        month > '2000-01'
    )

    const taken = new Set(data.limits.map((l) => l.categoryId ?? ''))
    const options = [
        { value: '', label: 'All spending' },
        ...(categories.data ?? []).map((c) => ({
            value: c.id,
            label: `${c.icon ?? ''} ${c.name}`,
        })),
    ].filter(({ value }) => limit || !taken.has(value))
    const [picked, setPicked] = useState<string>()
    const scope = limit
        ? (limit.categoryId ?? '')
        : (picked ?? options[0]?.value ?? '')
    const [amount, setAmount] = useState(
        limit ? String(limit.amount / 1000) : ''
    )
    const spent = previous.data ? spentOn(previous.data, scope || null) : 0

    const submit = (event: FormEvent) => {
        event.preventDefault()
        save.mutate(
            {
                action: 'budget',
                month,
                categoryId: scope || null,
                amount: convertAmountToMilliunits(Number(amount)),
            },
            { onSuccess: onClose }
        )
    }

    return (
        <Dialog open onOpenChange={onClose}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle>
                        {limit ? 'Change limit' : 'Set limit'}
                    </DialogTitle>
                    <DialogDescription>
                        For {format(parseISO(`${month}-01`), 'MMMM yyyy')}.
                        Category limits don’t have to add up to the overall one.
                    </DialogDescription>
                </DialogHeader>
                <form className="space-y-4" onSubmit={submit}>
                    <Field label="Applies to">
                        {(id) => (
                            <Picker
                                id={id}
                                disabled={!!limit}
                                value={scope}
                                onChange={setPicked}
                                options={options}
                            />
                        )}
                    </Field>
                    <Field label="Monthly limit">
                        {(id) => (
                            <MoneyInput
                                id={id}
                                value={amount}
                                onChange={setAmount}
                                className="h-12 text-lg"
                            />
                        )}
                    </Field>
                    {spent > 0 && (
                        <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="h-auto min-h-9 w-full whitespace-normal py-2 font-normal"
                            onClick={() =>
                                setAmount(String(Math.ceil(spent / 1000)))
                            }
                        >
                            Use {format(before, 'MMMM')}’s spending,{' '}
                            {money(spent)}
                        </Button>
                    )}
                    <FormError>{save.error?.message}</FormError>
                    <Button
                        className="w-full"
                        disabled={
                            save.isPending || !options.length || !Number(amount)
                        }
                    >
                        Save limit
                    </Button>
                </form>
            </DialogContent>
        </Dialog>
    )
}

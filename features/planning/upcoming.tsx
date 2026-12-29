'use client'

import { CalendarCheck } from 'lucide-react'
import { type FormEvent, type ReactNode, useState } from 'react'
import { toast } from 'sonner'

import { CategoryIcon } from '@/components/category-icon'
import { EmptyState } from '@/components/empty-state'
import { Field } from '@/components/field'
import { ListCard } from '@/components/list-card'
import { Money } from '@/components/money'
import { MoneyInput } from '@/components/money-input'
import { Button } from '@/components/ui/button'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { dueLabel } from '@/lib/days'
import { cn, convertAmountToMilliunits } from '@/lib/utils'
import { type Plan, type PlanRule, useSavePlan } from './use-plan'

// Bills rarely match to the rupee, so recording one offers its amount to edit.
function RecordPayment({ rule }: { rule: PlanRule }) {
    const [open, setOpen] = useState(false)
    const [amount, setAmount] = useState('')
    const save = useSavePlan()
    const target = { id: rule.id, revision: rule.revision }

    // Awaited, because the row is gone by the time this resolves and callbacks
    // passed to mutate() don't run for a component that has unmounted.
    const run = async (
        action: { action: 'post'; amount: number } | { action: 'skip' },
        message: string
    ) => {
        try {
            await save.mutateAsync({ ...target, ...action })
        } catch {
            return // useSavePlan has shown the reason.
        }
        toast.success(message)
        setOpen(false)
    }
    const submit = (event: FormEvent) => {
        event.preventDefault()
        const value = convertAmountToMilliunits(Number(amount))
        if (value > 0)
            run({ action: 'post', amount: value }, `${rule.name} recorded.`)
    }

    return (
        <Popover
            open={open}
            onOpenChange={(next) => {
                if (next) setAmount(String(Math.abs(rule.amount) / 1000))
                setOpen(next)
            }}
        >
            <PopoverTrigger asChild>
                <Button size="sm" variant="outline" className="h-8">
                    Record
                </Button>
            </PopoverTrigger>
            <PopoverContent align="end" aria-label={`Record ${rule.name}`}>
                <form className="space-y-3" onSubmit={submit}>
                    <Field label={`Amount for ${rule.name}`}>
                        {(id) => (
                            <MoneyInput
                                id={id}
                                value={amount}
                                onChange={setAmount}
                            />
                        )}
                    </Field>
                    <div className="grid grid-cols-2 gap-2">
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={save.isPending}
                            onClick={() =>
                                run(
                                    { action: 'skip' },
                                    `${rule.name} skipped this time.`
                                )
                            }
                        >
                            Skip once
                        </Button>
                        <Button
                            size="sm"
                            disabled={save.isPending || !Number(amount)}
                        >
                            {rule.amount > 0 ? 'Mark received' : 'Mark paid'}
                        </Button>
                    </div>
                </form>
            </PopoverContent>
        </Popover>
    )
}

type UpcomingProps = {
    data: Plan
    limit?: number
    actions?: ReactNode
    className?: string
}

export function Upcoming({ data, limit, actions, className }: UpcomingProps) {
    const categories = useGetCategories()
    const items = data.plan.upcoming
    const shown = items.slice(0, limit)
    return (
        <ListCard
            title="Coming up"
            count={items.length}
            actions={actions}
            className={className}
        >
            {!items.length ? (
                <EmptyState
                    icon={CalendarCheck}
                    title="Nothing due"
                    description="Bills and income you schedule show up here before they’re due."
                />
            ) : (
                <ul className="-my-1 max-h-[22rem] divide-y overflow-y-auto overscroll-contain">
                    {shown.map((item) => {
                        const rule = data.rules.find(
                            (entry) => entry.rule.id === item.id
                        )?.rule
                        const category = categories.data?.find(
                            (c) => c.id === rule?.categoryId
                        )
                        const due = item.day <= data.now
                        return (
                            <li
                                key={item.id + item.day}
                                className="flex items-center gap-3 py-2.5"
                            >
                                <CategoryIcon {...category} name={item.name} />
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-medium">
                                        {item.name}
                                    </p>
                                    <p
                                        className={cn(
                                            'text-xs',
                                            due
                                                ? 'font-medium text-expense'
                                                : 'text-muted-foreground'
                                        )}
                                    >
                                        {dueLabel(item.day, data.now)}
                                    </p>
                                </div>
                                <Money
                                    signed
                                    value={item.amount}
                                    className="text-sm"
                                />
                                {/* Missed dates are recorded one at a time, oldest first. */}
                                {due && rule?.due === item.day && (
                                    <RecordPayment rule={rule} />
                                )}
                            </li>
                        )
                    })}
                </ul>
            )}
        </ListCard>
    )
}

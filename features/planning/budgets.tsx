'use client'

import { addMonths, format, parseISO } from 'date-fns'
import { MoreHorizontal, PiggyBank, Plus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { ListCard } from '@/components/list-card'
import { LoadError } from '@/components/load-error'
import { MonthPicker } from '@/components/month-picker'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { BudgetDialog } from './budget-dialog'
import { LimitRow, monthElapsed, useLimits } from './limits'
import { type Plan, usePlan, useSavePlan } from './use-plan'

type Limit = Plan['limits'][number]

export function Budgets({
    current,
    className,
}: {
    current: Plan
    className?: string
}) {
    const [month, setMonth] = useState(current.month)
    // null picks a new category, undefined keeps the dialog closed.
    const [editing, setEditing] = useState<Limit | null>()
    const save = useSavePlan()
    const isCurrent = month === current.month
    const other = usePlan({ month }, !isCurrent)
    const data = isCurrent ? current : other.data

    const elapsed = isCurrent ? monthElapsed(current) : undefined
    const previous = format(addMonths(parseISO(`${month}-01`), -1), 'MMMM')

    const copy = (roll: boolean) =>
        save.mutate(
            { action: 'copy', month, roll },
            {
                onSuccess: () =>
                    toast.success(`Copied ${previous}’s limits.`, {
                        description: 'Limits already set here were kept.',
                    }),
            }
        )
    const remove = ({ categoryId, amount }: Limit, name: string) => {
        const change = { action: 'budget' as const, month, categoryId }
        save.mutate(
            { ...change, amount: null },
            {
                onSuccess: () =>
                    toast.success(`${name} limit removed.`, {
                        action: {
                            label: 'Undo',
                            onClick: () => save.mutate({ ...change, amount }),
                        },
                    }),
            }
        )
    }

    const rows = useLimits(data)

    return (
        <>
            {data && editing !== undefined && (
                <BudgetDialog
                    data={data}
                    month={month}
                    limit={editing}
                    onClose={() => setEditing(undefined)}
                />
            )}
            <ListCard
                title="Budgets"
                className={className}
                actions={
                    <>
                        <MonthPicker
                            label="Budget month"
                            className="max-sm:grow"
                            value={month}
                            onChange={setMonth}
                        />
                        {!!rows?.length && (
                            <div className="flex gap-2 max-sm:grow">
                                <Button
                                    size="sm"
                                    className="flex-1"
                                    onClick={() => setEditing(null)}
                                >
                                    <Plus className="size-4" /> Set limit
                                </Button>
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            className="w-9 px-0"
                                            aria-label="More budget actions"
                                        >
                                            <MoreHorizontal className="size-4" />
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                        <DropdownMenuItem
                                            onSelect={() => copy(false)}
                                        >
                                            Copy {previous}’s limits
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                            onSelect={() => copy(true)}
                                        >
                                            Copy and add what was left
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </div>
                        )}
                    </>
                }
            >
                {!rows ? (
                    other.isError ? (
                        <LoadError label="budgets" query={other} />
                    ) : (
                        <Skeleton className="h-40" />
                    )
                ) : !rows.length ? (
                    <EmptyState
                        icon={PiggyBank}
                        title={`No limits for ${format(parseISO(`${month}-01`), 'MMMM')}`}
                        description="Set one for all spending or a single category, and see if you’re on pace."
                        action={
                            <div className="flex flex-wrap justify-center gap-2">
                                <Button
                                    size="sm"
                                    onClick={() => setEditing(null)}
                                >
                                    <Plus className="size-4" /> Set limit
                                </Button>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={save.isPending}
                                    onClick={() => copy(false)}
                                >
                                    Copy {previous}’s limits
                                </Button>
                            </div>
                        }
                    />
                ) : (
                    <ul className="divide-y">
                        {rows.map((row) => (
                            <LimitRow
                                key={row.limit.id}
                                row={row}
                                elapsed={elapsed}
                            >
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button
                                            variant="ghost"
                                            className="size-8 shrink-0 p-0"
                                            aria-label={`Actions for ${row.name} limit`}
                                        >
                                            <MoreHorizontal className="size-4" />
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                        <DropdownMenuItem
                                            onSelect={() =>
                                                setEditing(row.limit)
                                            }
                                        >
                                            Change limit
                                        </DropdownMenuItem>
                                        <DropdownMenuItem
                                            className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                                            onSelect={() =>
                                                remove(row.limit, row.name)
                                            }
                                        >
                                            Remove limit
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </LimitRow>
                        ))}
                    </ul>
                )}
                {!!rows?.length && isCurrent && (
                    <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span
                            aria-hidden
                            className="h-3 w-0.5 rounded-full bg-brand"
                        />
                        Where even spending would be today. Goals aren’t
                        counted.
                    </p>
                )}
            </ListCard>
        </>
    )
}

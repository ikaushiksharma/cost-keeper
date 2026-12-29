'use client'

import { addMonths, format, parseISO } from 'date-fns'
import { MoreHorizontal, PiggyBank, Plus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { CategoryIcon } from '@/components/category-icon'
import { EmptyState } from '@/components/empty-state'
import { ListCard } from '@/components/list-card'
import { LoadError } from '@/components/load-error'
import { Meter } from '@/components/meter'
import { MonthPicker } from '@/components/month-picker'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { monthEnd } from '@/lib/planning'
import { cn, money } from '@/lib/utils'
import { BudgetDialog, spentOn } from './budget-dialog'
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
    const categories = useGetCategories()
    const save = useSavePlan()
    const isCurrent = month === current.month
    const other = usePlan({ month }, !isCurrent)
    const data = isCurrent ? current : other.data

    const day = Number(current.now.slice(-2))
    const elapsed = isCurrent
        ? day / Number(monthEnd(month).slice(-2))
        : undefined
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

    const rows = data?.limits
        .map((limit) => {
            const category = categories.data?.find(
                (c) => c.id === limit.categoryId
            )
            const used = spentOn(data, limit.categoryId)
            return {
                limit,
                category,
                used,
                ratio: used / limit.amount,
                name: limit.categoryId
                    ? (category?.name ?? 'Category')
                    : 'All spending',
            }
        })
        .sort(
            (a, b) =>
                Number(!!a.limit.categoryId) - Number(!!b.limit.categoryId) ||
                b.ratio - a.ratio
        )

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
                        {rows.map(({ limit, category, used, ratio, name }) => {
                            const over = used > limit.amount
                            const fast =
                                !over && !!elapsed && ratio > elapsed + 0.03
                            return (
                                <li
                                    key={limit.id}
                                    className="flex items-center gap-3 py-3.5 first:pt-0 last:pb-0"
                                >
                                    <CategoryIcon
                                        {...category}
                                        name={name}
                                        icon={
                                            limit.categoryId
                                                ? category?.icon || undefined
                                                : '💰'
                                        }
                                    />
                                    <div className="min-w-0 flex-1 space-y-2">
                                        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                                            <span className="text-sm font-medium [overflow-wrap:anywhere]">
                                                {name}
                                            </span>
                                            <span className="font-mono text-sm tabular-nums">
                                                {money(used)}{' '}
                                                <span className="text-muted-foreground">
                                                    of {money(limit.amount)}
                                                </span>
                                            </span>
                                        </div>
                                        <Meter
                                            label={`${name} budget used`}
                                            ratio={ratio}
                                            pace={elapsed}
                                            fill={
                                                over
                                                    ? 'bg-expense'
                                                    : 'bg-foreground'
                                            }
                                        />
                                        <p
                                            className={cn(
                                                'flex justify-between gap-3 text-xs text-muted-foreground',
                                                over && 'text-expense'
                                            )}
                                        >
                                            <span>
                                                {over
                                                    ? `${money(used - limit.amount)} over`
                                                    : `${money(limit.amount - used)} left`}
                                                {fast &&
                                                    ' · spending faster than planned'}
                                            </span>
                                            <span className="tabular-nums">
                                                {Math.floor(ratio * 100)}% used
                                            </span>
                                        </p>
                                    </div>
                                    <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                            <Button
                                                variant="ghost"
                                                className="size-8 shrink-0 p-0"
                                                aria-label={`Actions for ${name} limit`}
                                            >
                                                <MoreHorizontal className="size-4" />
                                            </Button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent align="end">
                                            <DropdownMenuItem
                                                onSelect={() =>
                                                    setEditing(limit)
                                                }
                                            >
                                                Change limit
                                            </DropdownMenuItem>
                                            <DropdownMenuItem
                                                className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                                                onSelect={() =>
                                                    remove(limit, name)
                                                }
                                            >
                                                Remove limit
                                            </DropdownMenuItem>
                                        </DropdownMenuContent>
                                    </DropdownMenu>
                                </li>
                            )
                        })}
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

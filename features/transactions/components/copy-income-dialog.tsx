'use client'

import {
    endOfMonth,
    format,
    getDate,
    setDate,
    startOfMonth,
    subMonths,
} from 'date-fns'
import {
    ArrowRight,
    CheckSquare,
    CopyCheck,
    Loader2,
    Square,
    Repeat,
} from 'lucide-react'
import { useEffect, useState } from 'react'

import { badgeVariants } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { useBulkCreateTransactions } from '@/features/transactions/api/use-bulk-create-transactions'
import { useGetLastMonthIncome } from '@/features/transactions/api/use-get-last-month-income'
import { convertAmountToMilliunits, formatCurrency } from '@/lib/utils'

type Props = {
    open: boolean
    onOpenChange: (open: boolean) => void
}

function getSuggestedDate(originalDate: string | Date): Date {
    const now = new Date()
    const day = getDate(new Date(originalDate))
    const thisMonthSameDay = setDate(startOfMonth(now), day)
    const lastDayOfMonth = endOfMonth(now)
    return thisMonthSameDay > lastDayOfMonth ? lastDayOfMonth : thisMonthSameDay
}

export const CopyIncomeDialog = ({ open, onOpenChange }: Props) => {
    const now = new Date()
    const lastMonth = subMonths(now, 1)
    const lastMonthLabel = format(lastMonth, 'MMMM yyyy')
    const thisMonthLabel = format(now, 'MMMM yyyy')

    const incomeQuery = useGetLastMonthIncome(open)
    const bulkCreate = useBulkCreateTransactions()

    const [selected, setSelected] = useState<Set<string>>(new Set())

    // Select all by default when data loads
    useEffect(() => {
        if (incomeQuery.data) {
            setSelected(new Set(incomeQuery.data.map((t) => t.id)))
        }
    }, [incomeQuery.data])

    const toggleItem = (id: string) => {
        setSelected((prev) => {
            const next = new Set(prev)
            if (next.has(id)) next.delete(id)
            else next.add(id)
            return next
        })
    }

    const allSelected =
        incomeQuery?.data?.length &&
        selected.size === (incomeQuery?.data?.length || 0)

    const toggleAll = () => {
        if (allSelected) {
            setSelected(new Set())
        } else {
            setSelected(new Set(incomeQuery.data?.map((t) => t.id) ?? []))
        }
    }

    const handleConfirm = () => {
        const toCreate =
            incomeQuery.data
                ?.filter((t) => selected.has(t.id))
                .map((t) => ({
                    date: getSuggestedDate(t.date),
                    payee: t.payee,
                    notes: t.notes,
                    amount: convertAmountToMilliunits(t.amount),
                    accountId: t.accountId,
                    categoryId: t.categoryId,
                })) ?? []

        bulkCreate.mutate(toCreate, {
            onSuccess: () => {
                onOpenChange(false)
            },
        })
    }

    const isEmpty = !incomeQuery.isLoading && incomeQuery.data?.length === 0

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] flex-col overflow-y-auto rounded-lg p-4 sm:p-6">
                <DialogHeader className="shrink-0 text-left">
                    <div className="flex items-center gap-2 pr-6">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-income/10">
                            <Repeat className="size-4 text-income" />
                        </div>
                        <DialogTitle className="leading-tight">
                            Copy last month&apos;s income
                        </DialogTitle>
                    </div>
                    <DialogDescription className="pt-1">
                        Re-create your income entries from{' '}
                        <span className="whitespace-nowrap font-medium text-foreground">
                            {lastMonthLabel}
                        </span>{' '}
                        into{' '}
                        <span className="whitespace-nowrap font-medium text-foreground">
                            {thisMonthLabel}
                        </span>
                        . Dates are shifted to the same day of this month.
                    </DialogDescription>
                </DialogHeader>

                <div className="min-h-24 max-h-[336px] overflow-y-auto overscroll-contain p-1">
                    {incomeQuery.isLoading ? (
                        <div className="space-y-3 py-2">
                            {Array.from({ length: 3 }).map((_, i) => (
                                <div
                                    // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length loading placeholders with no identity.
                                    key={i}
                                    className="flex items-center gap-3 rounded-lg border p-3"
                                >
                                    <Skeleton className="size-4 rounded" />
                                    <div className="min-w-0 flex-1 space-y-1.5">
                                        <Skeleton className="h-4 w-32 max-w-full" />
                                        <Skeleton className="h-3 w-20 max-w-full" />
                                    </div>
                                    <Skeleton className="h-5 w-16 rounded-full" />
                                </div>
                            ))}
                        </div>
                    ) : isEmpty ? (
                        <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-muted-foreground">
                            <CopyCheck className="size-10 opacity-30" />
                            <p className="text-sm">
                                No income recorded in {lastMonthLabel}.
                            </p>
                        </div>
                    ) : (
                        <>
                            {/* Select all toggle */}
                            <button
                                type="button"
                                onClick={toggleAll}
                                className="mb-2 flex w-full items-center gap-2 rounded-md px-1 py-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                            >
                                {allSelected ? (
                                    <CheckSquare className="size-4 text-income" />
                                ) : (
                                    <Square className="size-4" />
                                )}
                                {allSelected ? 'Deselect all' : 'Select all'}
                                <span className="ml-auto text-xs">
                                    {selected.size} / {incomeQuery.data?.length}{' '}
                                    selected
                                </span>
                            </button>
                            <Separator className="mb-3" />

                            <div className="space-y-2">
                                {incomeQuery.data?.map((t) => {
                                    const suggestedDate = getSuggestedDate(
                                        t.date
                                    )
                                    const isSelected = selected.has(t.id)
                                    return (
                                        <label
                                            key={t.id}
                                            htmlFor={`income-${t.id}`}
                                            className={`grid cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 rounded-lg border px-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] py-2.5 text-left transition-colors ${
                                                isSelected
                                                    ? 'border-income/30 bg-income/5'
                                                    : 'border-border hover:bg-muted/40'
                                            }`}
                                        >
                                            <Checkbox
                                                id={`income-${t.id}`}
                                                checked={isSelected}
                                                onCheckedChange={() =>
                                                    toggleItem(t.id)
                                                }
                                                className="mt-0.5 self-start sm:mt-0 sm:self-center data-[state=checked]:border-income data-[state=checked]:bg-income data-[state=checked]:text-brand-foreground"
                                            />
                                            <span className="space-y-1 [overflow-wrap:anywhere]">
                                                <span className="block text-sm font-medium leading-snug">
                                                    {t.payee ||
                                                        t.category ||
                                                        'Unknown'}
                                                </span>
                                                <span className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                                                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                                        {format(
                                                            new Date(t.date),
                                                            'MMM d'
                                                        )}
                                                        <ArrowRight className="size-3" />
                                                        <span className="font-medium text-foreground">
                                                            {format(
                                                                suggestedDate,
                                                                'MMM d'
                                                            )}
                                                        </span>
                                                    </span>
                                                    {t.account && (
                                                        <span>{t.account}</span>
                                                    )}
                                                </span>
                                            </span>
                                            <span
                                                className={badgeVariants({
                                                    variant: 'outline',
                                                    className:
                                                        'col-start-2 justify-self-start border-transparent bg-income/10 font-mono tabular-nums text-income sm:col-start-3',
                                                })}
                                            >
                                                +{formatCurrency(t.amount)}
                                            </span>
                                        </label>
                                    )
                                })}
                            </div>
                        </>
                    )}
                </div>

                <DialogFooter className="shrink-0 gap-2 sm:gap-0">
                    <Button
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        disabled={bulkCreate.isPending}
                    >
                        Cancel
                    </Button>
                    <Button
                        onClick={handleConfirm}
                        disabled={
                            selected.size === 0 ||
                            bulkCreate.isPending ||
                            isEmpty
                        }
                        variant="brand"
                    >
                        {bulkCreate.isPending ? (
                            <>
                                <Loader2 className="mr-2 size-4 animate-spin" />
                                Copying
                            </>
                        ) : (
                            <>
                                <CopyCheck className="mr-2 size-4" />
                                Copy {selected.size > 0 ? selected.size : ''}{' '}
                                {selected.size === 1
                                    ? 'transaction'
                                    : 'transactions'}
                            </>
                        )}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

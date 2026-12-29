'use client'

import { format, parseISO } from 'date-fns'
import { Trash2, X } from 'lucide-react'
import Link from 'next/link'
import { Fragment, useState } from 'react'

import { AccountColumn } from '@/app/(dashboard)/transactions/account-column'
import { Actions } from '@/app/(dashboard)/transactions/actions'
import { CategoryColumn } from '@/app/(dashboard)/transactions/category-column'
import { CategoryIcon } from '@/components/category-icon'
import { Money } from '@/components/money'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { useConfirm } from '@/hooks/use-confirm'
import { dayOf } from '@/lib/days'
import { money } from '@/lib/utils'
import { useBulkDeleteTransactions } from '../api/use-bulk-delete-transactions'
import type { ledgerPage } from '../api/use-get-transactions'
import { useOpenTransaction } from '../hooks/use-open-transaction'
import { SOURCE_LABELS } from '../sources'

export type Row = Awaited<ReturnType<typeof ledgerPage>>['data'][number]

const LINKED = [
    'transfer',
    'adjustment',
    'reimbursement',
    'refund',
    'goal-offset',
]

// Entries tied to another one are changed from where they were made.
const locked = (row: Row) =>
    !!(
        row.hasClaim ||
        row.linkedId ||
        row.returned ||
        LINKED.includes(row.source)
    )

function status(row: Row) {
    if (row.returned)
        return `${money(row.returned)} refunded, ${money(-row.amount - row.returned)} net`
    if (row.hasClaim) return 'Waiting to be paid back'
}

function TransactionRow({
    row,
    showDay,
    selected,
    onSelect,
}: {
    row: Row
    showDay: boolean
    selected: boolean
    onSelect?: (selected: boolean) => void
}) {
    const { onOpen } = useOpenTransaction()
    const isLocked = locked(row)
    const day = dayOf(row.date)
    const title = row.payee || row.category || SOURCE_LABELS[row.source]
    const note = status(row)
    return (
        <tr
            className="border-b transition-colors last:border-0 hover:bg-muted/40 data-[state=selected]:bg-brand-soft"
            data-state={selected ? 'selected' : 'idle'}
        >
            {onSelect && (
                <td className="pl-1">
                    <Checkbox
                        className="block"
                        aria-label="Select row"
                        checked={selected}
                        onCheckedChange={(checked) => onSelect(!!checked)}
                    />
                </td>
            )}
            <td className="py-2.5 pr-3">
                <div className="flex items-center gap-3">
                    <CategoryIcon
                        name={row.category || title}
                        icon={row.icon}
                        color={row.color}
                        // Phones need the room for the name.
                        className={onSelect && 'max-sm:hidden'}
                    />
                    <div className="min-w-0">
                        {isLocked ? (
                            <p className="truncate font-medium">{title}</p>
                        ) : (
                            <button
                                type="button"
                                className="block max-w-full truncate rounded-sm text-left font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                onClick={() => onOpen(row.id)}
                            >
                                {title}
                            </button>
                        )}
                        <p className="truncate text-xs text-muted-foreground md:hidden">
                            {row.category ||
                                (LINKED.includes(row.source)
                                    ? SOURCE_LABELS[row.source]
                                    : 'Uncategorized')}
                            {' · '}
                            {row.account}
                        </p>
                        {(showDay || note || row.notes || row.goal) && (
                            <p className="truncate text-xs text-muted-foreground">
                                {showDay && format(parseISO(day), 'd MMM yyyy')}
                                {showDay &&
                                    (note || row.notes || row.goal) &&
                                    ' · '}
                                {row.goal && (
                                    <>
                                        <Link
                                            className="font-medium text-brand underline-offset-4 hover:underline"
                                            href={`/goals/${row.goalId}`}
                                        >
                                            {row.goal}
                                        </Link>
                                        {(note || row.notes) && ' · '}
                                    </>
                                )}
                                {[note, row.notes].filter(Boolean).join(' · ')}
                            </p>
                        )}
                    </div>
                </div>
            </td>
            <td className="hidden pr-3 md:table-cell">
                {LINKED.includes(row.source) && !row.category ? (
                    <span className="text-muted-foreground">
                        {SOURCE_LABELS[row.source]}
                    </span>
                ) : (
                    <CategoryColumn {...row} />
                )}
            </td>
            <td className="hidden truncate pr-3 md:table-cell">
                <AccountColumn {...row} />
            </td>
            <td className="text-right">
                <Money
                    signed
                    value={row.amount}
                    className="text-[13px] font-medium sm:text-sm"
                />
            </td>
            <td className="text-right">
                <Actions id={row.id} row={row} locked={isLocked} day={day} />
            </td>
        </tr>
    )
}

function SelectionBar({ rows, onClear }: { rows: Row[]; onClear: () => void }) {
    const remove = useBulkDeleteTransactions()
    const [ConfirmDialog, confirm] = useConfirm(
        `Delete ${rows.length} ${rows.length === 1 ? 'transaction' : 'transactions'}?`,
        'Transfers, refunds and reimbursements linked to them are removed too.',
        { destructive: true, confirmLabel: 'Delete' }
    )
    return (
        <>
            <ConfirmDialog />
            <div className="sticky bottom-20 z-30 mx-auto mt-3 flex w-fit max-w-full items-center gap-2 rounded-lg border bg-popover p-1.5 pl-4 text-sm shadow-lg animate-in fade-in-0 slide-in-from-bottom-2 lg:bottom-6">
                <span className="tabular-nums">
                    <span className="font-medium">{rows.length} selected</span>
                    <span className="ml-2 hidden text-muted-foreground sm:inline">
                        {money(rows.reduce((sum, r) => sum + r.amount, 0))}
                    </span>
                </span>
                <Button
                    size="sm"
                    variant="destructive-ghost"
                    disabled={remove.isPending}
                    onClick={async () => {
                        if (await confirm())
                            remove.mutate(
                                { ids: rows.map((r) => r.id) },
                                { onSuccess: onClear }
                            )
                    }}
                >
                    <Trash2 className="size-4" /> Delete
                </Button>
                <Button
                    size="sm"
                    variant="ghost"
                    className="w-9 px-0"
                    aria-label="Clear selection"
                    onClick={onClear}
                >
                    <X className="size-4" />
                </Button>
            </div>
        </>
    )
}

type TransactionRowsProps = {
    rows: Row[]
    // Day headings only make sense while the list is in date order.
    grouped?: boolean
    selectable?: boolean
}

export function TransactionRows({
    rows,
    grouped = true,
    selectable = false,
}: TransactionRowsProps) {
    const [ids, setIds] = useState<string[]>([])
    const selected = rows.filter((row) => ids.includes(row.id))
    return (
        <>
            <table className="w-full table-fixed text-sm">
                <colgroup>
                    {selectable && <col className="w-9" />}
                    <col />
                    <col className="hidden w-[20%] md:table-column" />
                    <col className="hidden w-[20%] md:table-column" />
                    <col className="w-[6.5rem] sm:w-36" />
                    <col className="w-10" />
                </colgroup>
                <thead
                    className={
                        selectable
                            ? 'border-b text-left text-xs text-muted-foreground'
                            : 'sr-only'
                    }
                >
                    <tr>
                        {selectable && (
                            <th className="h-10 pl-1">
                                <Checkbox
                                    className="block"
                                    aria-label={`Select all ${rows.length} loaded`}
                                    checked={
                                        selected.length === rows.length ||
                                        (selected.length > 0 && 'indeterminate')
                                    }
                                    onCheckedChange={(checked) =>
                                        setIds(
                                            checked ? rows.map((r) => r.id) : []
                                        )
                                    }
                                />
                            </th>
                        )}
                        <th className="font-medium">Transaction</th>
                        <th className="hidden font-medium md:table-cell">
                            Category
                        </th>
                        <th className="hidden font-medium md:table-cell">
                            Account
                        </th>
                        <th className="text-right font-medium">Amount</th>
                        <th>
                            <span className="sr-only">Actions</span>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row, i) => {
                        const day = dayOf(row.date)
                        const heading =
                            grouped && (!i || day !== dayOf(rows[i - 1].date))
                        return (
                            <Fragment key={row.id}>
                                {heading && (
                                    <tr>
                                        <th
                                            scope="rowgroup"
                                            colSpan={selectable ? 2 : 1}
                                            className="whitespace-nowrap pb-1.5 pt-5 text-left text-xs font-medium text-muted-foreground"
                                        >
                                            {format(
                                                parseISO(day),
                                                'EEE, d MMM yyyy'
                                            )}
                                        </th>
                                        {/* Stands under the two columns phones don't show. */}
                                        <td
                                            colSpan={2}
                                            className="hidden md:table-cell"
                                        />
                                        <td className="pb-1.5 pt-5 text-right text-xs text-muted-foreground">
                                            {selectable && (
                                                <Money value={row.dayNet} />
                                            )}
                                        </td>
                                        <td />
                                    </tr>
                                )}
                                <TransactionRow
                                    row={row}
                                    showDay={!grouped}
                                    selected={ids.includes(row.id)}
                                    onSelect={
                                        selectable
                                            ? (checked) =>
                                                  setIds(
                                                      checked
                                                          ? [...ids, row.id]
                                                          : ids.filter(
                                                                (id) =>
                                                                    id !==
                                                                    row.id
                                                            )
                                                  )
                                            : undefined
                                    }
                                />
                            </Fragment>
                        )
                    })}
                </tbody>
            </table>
            {selected.length > 0 && (
                <SelectionBar rows={selected} onClear={() => setIds([])} />
            )}
        </>
    )
}

export const TransactionRowsSkeleton = ({ rows = 6 }: { rows?: number }) => (
    <div role="status" aria-label="Loading transactions" className="space-y-1">
        {Array.from({ length: rows }, (_, i) => (
            <div
                // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length loading placeholders with no identity.
                key={i}
                className="flex animate-pulse items-center gap-3 py-2.5"
            >
                <span className="size-9 rounded-full bg-muted" />
                <span className="h-4 w-40 rounded bg-muted" />
                <span className="ml-auto h-4 w-20 rounded bg-muted" />
            </div>
        ))}
    </div>
)

import { useState } from 'react'
import type { Row } from '@/features/transactions/components/transaction-rows'
import { LedgerSheet } from '@/features/accounts/components/ledger-sheet'
import { Handshake, MoreHorizontal, Pencil, Trash2, Undo2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useDeleteTransaction } from '@/features/transactions/api/use-delete-transaction'
import { useOpenTransaction } from '@/features/transactions/hooks/use-open-transaction'
import { useConfirm } from '@/hooks/use-confirm'

type ActionsProps = {
    id: string
    row?: Row
    locked?: boolean
    day?: string
}

export const Actions = ({ id, row, locked, day }: ActionsProps) => {
    const remaining = row ? -row.amount - (row.returned || 0) : 0
    const eligible =
        row &&
        remaining > 0 &&
        !row.goalId &&
        !['transfer', 'adjustment', 'goal-offset', 'reimbursement'].includes(
            row.source
        )
    const [mode, setMode] = useState<'refund' | 'track'>()
    const deleteMutation = useDeleteTransaction(id)
    const { onOpen } = useOpenTransaction()

    const [ConfirmDialog, confirm] = useConfirm(
        'Delete this transaction?',
        'Linked transfers, refunds and reimbursement records for a deleted purchase will also be removed.',
        { confirmLabel: 'Delete', destructive: true }
    )

    const handleDelete = async () => {
        const ok = await confirm()

        if (ok) {
            deleteMutation.mutate()
        }
    }

    return (
        <>
            <ConfirmDialog />
            {mode && (
                <LedgerSheet
                    task={{
                        type: mode,
                        purchase: { id, remaining, day: day ?? '' },
                    }}
                    onClose={() => setMode(undefined)}
                />
            )}
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button
                        variant="ghost"
                        className="size-8 p-0"
                        aria-label="Row actions"
                    >
                        <MoreHorizontal className="size-4" />
                    </Button>
                </DropdownMenuTrigger>

                <DropdownMenuContent align="end">
                    {eligible && (
                        <>
                            <DropdownMenuItem
                                onSelect={() => setMode('refund')}
                            >
                                <Undo2 className="size-4 mr-2" />
                                Record refund
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setMode('track')}>
                                <Handshake className="size-4 mr-2" />
                                Track reimbursement
                            </DropdownMenuItem>
                        </>
                    )}
                    {!locked && (
                        <DropdownMenuItem
                            disabled={deleteMutation.isPending}
                            onClick={() => onOpen(id)}
                        >
                            <Pencil className="size-4 mr-2" />
                            Edit
                        </DropdownMenuItem>
                    )}

                    <DropdownMenuItem
                        disabled={deleteMutation.isPending}
                        onClick={handleDelete}
                        className="text-destructive focus:text-destructive focus:bg-destructive/10"
                    >
                        <Trash2 className="size-4 mr-2" />
                        Delete
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </>
    )
}

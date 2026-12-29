'use client'

import { Handshake, MoreHorizontal, Plus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { CategoryIcon } from '@/components/category-icon'
import { Disclosure } from '@/components/disclosure'
import { EmptyState } from '@/components/empty-state'
import { ListCard } from '@/components/list-card'
import { LoadError } from '@/components/load-error'
import { Money } from '@/components/money'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { useConfirm } from '@/hooks/use-confirm'
import {
    type Reimbursement,
    useLedgerAction,
    useReimbursements,
} from '../api/use-ledger'
import { LedgerSheet, type LedgerTask } from './ledger-sheet'

function Claim({
    claim,
    onSettle,
}: {
    claim: Reimbursement
    onSettle: () => void
}) {
    const save = useLedgerAction()
    const [ConfirmDialog, confirm] = useConfirm(
        `Stop tracking ${claim.person}?`,
        'Use this if it won’t be paid back. The original purchase stays as it is.',
        { confirmLabel: 'Remove', destructive: true }
    )
    const owed = claim.amount > 0
    return (
        <li className="flex items-center gap-3 py-2.5">
            <ConfirmDialog />
            <CategoryIcon name={claim.person} className="max-[359px]:hidden" />
            <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{claim.person}</p>
                <p className="truncate text-xs text-muted-foreground">
                    {[owed ? 'Owes you' : 'You owe', claim.payee]
                        .filter(Boolean)
                        .join(' · ')}
                </p>
            </div>
            <Money
                value={Math.abs(claim.amount)}
                className={`text-sm ${owed ? 'text-income' : 'text-expense'}`}
            />
            <Button
                size="sm"
                variant="outline"
                className="h-8"
                onClick={onSettle}
            >
                Settle
            </Button>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button
                        variant="ghost"
                        className="-ml-1 size-8 shrink-0 p-0"
                        aria-label={`Actions for ${claim.person}`}
                    >
                        <MoreHorizontal className="size-4" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    <DropdownMenuItem
                        className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                        disabled={save.isPending}
                        onSelect={async () => {
                            if (await confirm())
                                save.mutate(
                                    { action: 'cancel', id: claim.id },
                                    {
                                        onError: (error) =>
                                            toast.error(error.message),
                                    }
                                )
                        }}
                    >
                        Remove
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </li>
    )
}

export function Reimbursements({ className }: { className?: string }) {
    const [task, setTask] = useState<LedgerTask>()
    const query = useReimbursements()
    const open = query.data?.filter((claim) => !claim.settled) ?? []
    const settled = query.data?.filter((claim) => claim.settled) ?? []
    const track = (
        <Button
            size="sm"
            variant="outline"
            onClick={() => setTask({ type: 'track' })}
        >
            <Plus className="size-4" /> Track
        </Button>
    )
    return (
        <ListCard
            title="Reimbursements"
            count={query.data && open.length}
            className={className}
            actions={open.length > 0 && track}
        >
            {task && (
                <LedgerSheet task={task} onClose={() => setTask(undefined)} />
            )}
            {(query.isError || query.isPaused) && (
                <LoadError query={query} label="reimbursements" />
            )}
            {query.isLoading && <Skeleton className="h-24" />}
            {open.length > 0 && (
                <ul className="-my-1 max-h-60 divide-y overflow-y-auto overscroll-contain">
                    {open.map((claim) => (
                        <Claim
                            key={claim.id}
                            claim={claim}
                            onSettle={() => setTask({ type: 'settle', claim })}
                        />
                    ))}
                </ul>
            )}
            {query.data && !open.length && (
                <EmptyState
                    icon={Handshake}
                    title="All settled up"
                    description="Paid for someone, or borrowed? Track it here until it’s paid back."
                    className="py-2"
                    action={track}
                />
            )}
            {settled.length > 0 && (
                <Disclosure
                    summary={`${settled.length} settled`}
                    className="mt-3"
                >
                    <ul className="space-y-2">
                        {settled.map((claim) => (
                            <li
                                key={claim.id}
                                className="flex justify-between gap-3 text-muted-foreground"
                            >
                                <span className="truncate">
                                    {[claim.person, claim.payee]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </span>
                                <Money value={Math.abs(claim.amount)} />
                            </li>
                        ))}
                    </ul>
                </Disclosure>
            )}
        </ListCard>
    )
}

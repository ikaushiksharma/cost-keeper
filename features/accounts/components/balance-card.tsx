'use client'

import { ArrowLeftRight, Scale } from 'lucide-react'
import { useState } from 'react'

import { Money, MoneyCounter } from '@/components/money'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { useGetAccounts } from '../api/use-get-accounts'
import { LedgerSheet, type LedgerTask } from './ledger-sheet'

type Accounts = NonNullable<ReturnType<typeof useGetAccounts>['data']>

export function BalanceCard({
    accounts,
    className,
}: {
    accounts: Accounts
    className?: string
}) {
    const [task, setTask] = useState<LedgerTask>()
    // An archived account is history, not money you have or owe today.
    const open = accounts.filter((account) => !account.archived)
    const sum = (pick: (balance: number) => number) =>
        open.reduce((total, a) => total + pick(a.balance), 0)
    const have = sum((balance) => Math.max(0, balance))
    const owe = -sum((balance) => Math.min(0, balance))

    return (
        <Card
            className={cn(
                'flex flex-col justify-between gap-6 p-5 lg:p-6',
                className
            )}
        >
            {task && (
                <LedgerSheet task={task} onClose={() => setTask(undefined)} />
            )}
            <div>
                <h2 className="text-sm font-medium text-muted-foreground">
                    Combined balance
                </h2>
                <div className="mt-3 text-4xl">
                    <MoneyCounter value={have - owe} />
                </div>
                {owe > 0 && (
                    <p className="mt-2 text-sm text-muted-foreground">
                        You have <Money value={have} className="text-income" />{' '}
                        and owe <Money value={owe} className="text-expense" />
                    </p>
                )}
            </div>
            <div className="flex flex-wrap gap-2">
                <Button
                    size="sm"
                    disabled={open.length < 2}
                    onClick={() => setTask({ type: 'transfer' })}
                >
                    <ArrowLeftRight className="size-4" /> Transfer
                </Button>
                <Button
                    size="sm"
                    variant="outline"
                    disabled={!open.length}
                    onClick={() => setTask({ type: 'adjust' })}
                >
                    <Scale className="size-4" /> Adjust balance
                </Button>
            </div>
        </Card>
    )
}

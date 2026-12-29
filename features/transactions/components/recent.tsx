'use client'

import { ReceiptText } from 'lucide-react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'

import { EmptyState } from '@/components/empty-state'
import { ListCard } from '@/components/list-card'
import { LoadError } from '@/components/load-error'
import { Button } from '@/components/ui/button'
import { useGetTransactions } from '../api/use-get-transactions'
import { TransactionRows, TransactionRowsSkeleton } from './transaction-rows'

export function Recent() {
    const query = useGetTransactions({ home: '1' })
    const params = useSearchParams()
    const rows = query.data?.pages[0].data.slice(0, 5)
    return (
        <ListCard
            title="Recent transactions"
            actions={
                <Button asChild size="sm" variant="outline">
                    <Link
                        href={`/transactions?${new URLSearchParams([...params, ['home', '1']])}`}
                    >
                        View all
                    </Link>
                </Button>
            }
        >
            {(query.isError || query.isPaused) && (
                <LoadError label="transactions" query={query} />
            )}
            {rows?.length ? (
                <div className="-mt-4">
                    <TransactionRows rows={rows} />
                </div>
            ) : rows ? (
                <EmptyState
                    icon={ReceiptText}
                    title="No activity in this period"
                    description="Type something like “Chai 40” at the top to add your first entry."
                />
            ) : (
                query.isLoading && <TransactionRowsSkeleton rows={5} />
            )}
        </ListCard>
    )
}

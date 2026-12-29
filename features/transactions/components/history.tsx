'use client'

import { Plus, ReceiptText, SearchX } from 'lucide-react'

import { EmptyState } from '@/components/empty-state'
import { LoadError } from '@/components/load-error'
import { Picker } from '@/components/picker'
import { SearchInput } from '@/components/search-input'
import { Segmented } from '@/components/segmented'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { type Filters, useGetTransactions } from '../api/use-get-transactions'
import { NO_FILTERS, useHistoryFilters } from '../history-filters'
import { useNewTransaction } from '../hooks/use-new-transaction'
import { ActiveFilters } from './active-filters'
import { ExportMenu } from './export-menu'
import { FilterMenu } from './filter-menu'
import { TransactionRows, TransactionRowsSkeleton } from './transaction-rows'

const kinds = [
    { value: '', label: 'All' },
    { value: 'expense', label: 'Expenses' },
    { value: 'income', label: 'Income' },
    { value: 'goal', label: 'Goals' },
]
const sorts = [
    { value: '', label: 'Newest first' },
    { value: 'old', label: 'Oldest first' },
    { value: 'largest', label: 'Largest first' },
    { value: 'smallest', label: 'Smallest first' },
    { value: 'payee', label: 'Payee A to Z' },
]

export function History() {
    const newTransaction = useNewTransaction()
    const [filters, setFilters] = useHistoryFilters()
    const query = useGetTransactions(filters as Filters)
    const rows = query.data?.pages.flatMap((page) => page.data) ?? []
    const filtered = Object.entries(filters).some(
        ([key, value]) => value && key !== 'sort' && key !== 'home'
    )

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
                <SearchInput
                    label="Search transactions"
                    placeholder="Payee, note, #tag, category…"
                    className="min-w-full flex-1 sm:min-w-64"
                    value={filters.q}
                    onChange={(q) => setFilters({ q })}
                />
                <Segmented
                    label="Type"
                    className="flex h-10 w-full sm:w-auto"
                    value={filters.kind}
                    onChange={(kind) => setFilters({ kind })}
                    options={kinds}
                />
                <Picker
                    label="Sort"
                    className="min-w-0 flex-1 sm:w-40 sm:flex-none"
                    value={filters.sort}
                    onChange={(sort) => setFilters({ sort })}
                    options={sorts}
                />
                <FilterMenu
                    filters={filters}
                    setFilters={setFilters}
                    singleAccount={!!query.scope.accountId}
                />
                <ExportMenu scope={query.scope} />
            </div>
            <ActiveFilters filters={filters} setFilters={setFilters} />
            {(query.isError || query.isPaused) && (
                <LoadError label="transactions" query={query} />
            )}
            {query.isLoading && <TransactionRowsSkeleton />}
            {query.isSuccess &&
                !rows.length &&
                (filtered ? (
                    <EmptyState
                        icon={SearchX}
                        title="No matches"
                        description="Try a wider date range, or take a filter off."
                        action={
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setFilters(NO_FILTERS)}
                            >
                                Clear filters
                            </Button>
                        }
                    />
                ) : (
                    <EmptyState
                        icon={ReceiptText}
                        title="Nothing in this period"
                        description="Pick a wider date range above, or add an entry."
                        action={
                            <Button size="sm" onClick={newTransaction.onOpen}>
                                <Plus className="size-4" /> Add transaction
                            </Button>
                        }
                    />
                ))}
            {rows.length > 0 && (
                <div
                    className={cn(
                        'transition-opacity',
                        query.isPlaceholderData && 'opacity-60'
                    )}
                >
                    <TransactionRows
                        // A new search starts with nothing selected.
                        key={JSON.stringify(query.queryKey)}
                        selectable
                        rows={rows}
                        grouped={!filters.sort || filters.sort === 'old'}
                    />
                </div>
            )}
            {query.hasNextPage && (
                <Button
                    variant="outline"
                    className="w-full"
                    disabled={query.isFetchingNextPage}
                    onClick={() => query.fetchNextPage()}
                >
                    {query.isFetchingNextPage ? 'Loading…' : 'Load more'}
                </Button>
            )}
        </div>
    )
}

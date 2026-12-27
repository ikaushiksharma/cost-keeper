'use client'

import { LoadError } from '@/components/load-error'
import { ArrowLeftRight, Plus, Repeat } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import type { ParseResult } from 'papaparse'
import { maxImportRows } from '@/lib/csv-import'
import { DataTable } from '@/components/data-table'
import { EmptyState } from '@/components/empty-state'
import { ListCard, ListCardSkeleton } from '@/components/list-card'
import { Button } from '@/components/ui/button'
import { useBulkCreateTransactions } from '@/features/transactions/api/use-bulk-create-transactions'
import { useBulkDeleteTransactions } from '@/features/transactions/api/use-bulk-delete-transactions'
import { useGetTransactions } from '@/features/transactions/api/use-get-transactions'
import { CopyIncomeDialog } from '@/features/transactions/components/copy-income-dialog'
import { useNewTransaction } from '@/features/transactions/hooks/use-new-transaction'

import { columns } from './columns'
import { ImportCard } from './import-card'
import { UploadButton } from './upload-button'

enum VARIANTS {
    LIST = 'LIST',
    IMPORT = 'IMPORT',
}

const TransactionsPage = () => {
    const [variant, setVariant] = useState<VARIANTS>(VARIANTS.LIST)
    const [importResults, setImportResults] = useState<string[][]>([])
    const [copyIncomeOpen, setCopyIncomeOpen] = useState(false)
    const newTransaction = useNewTransaction()
    const createTransactions = useBulkCreateTransactions()
    const deleteTransactions = useBulkDeleteTransactions()
    const transactionsQuery = useGetTransactions()

    const transactions = useMemo(() => {
        return transactionsQuery.data?.pages.flatMap((page) => page.data) || []
    }, [transactionsQuery.data])

    const onUpload = (results: ParseResult<string[]>) => {
        if (
            results.data.length < 2 ||
            results.errors.some((e) => e.type === 'Quotes')
        ) {
            toast.error('Choose a CSV with a header and correctly quoted rows.')
            return
        }
        const rows = results.data.slice()
        while (
            rows.length &&
            rows[rows.length - 1].every((cell) => !cell.trim())
        )
            rows.pop()
        if (rows.length < 2 || rows.length > maxImportRows + 1)
            return toast.error(
                `Choose a CSV with 1 to ${maxImportRows} rows plus a header.`
            )
        createTransactions.reset()
        setImportResults(rows)
        setVariant(VARIANTS.IMPORT)
    }

    const onCancelImport = () => {
        setImportResults([])
        setVariant(VARIANTS.LIST)
    }

    const isDisabled =
        transactionsQuery.isLoading || deleteTransactions.isPending
    if (
        (transactionsQuery.isError || transactionsQuery.isPaused) &&
        !transactionsQuery.data
    )
        return <LoadError label="transactions" query={transactionsQuery} />
    if (transactionsQuery.isLoading) {
        return <ListCardSkeleton />
    }

    if (variant === VARIANTS.IMPORT) {
        return (
            <ImportCard
                data={importResults}
                onCancel={onCancelImport}
                pending={createTransactions.isPending}
                error={createTransactions.error?.message}
                onSubmit={(rows) =>
                    createTransactions.mutate(
                        rows.map((row) => ({
                            ...row,
                            date: new Date(`${row.date}T00:00:00+05:30`),
                        })),
                        {
                            onSuccess: onCancelImport,
                        }
                    )
                }
            />
        )
    }
    return (
        <>
            <CopyIncomeDialog
                open={copyIncomeOpen}
                onOpenChange={setCopyIncomeOpen}
            />
            <ListCard
                title="All transactions"
                actions={
                    <>
                        <UploadButton onUpload={onUpload} />
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setCopyIncomeOpen(true)}
                        >
                            <Repeat className="size-4" />
                            Copy last month&apos;s income
                        </Button>
                        <Button size="sm" onClick={newTransaction.onOpen}>
                            <Plus className="size-4" /> Add transaction
                        </Button>
                    </>
                }
            >
                {(transactionsQuery.isError || transactionsQuery.isPaused) && (
                    <LoadError label="transactions" query={transactionsQuery} />
                )}
                <DataTable
                    key={JSON.stringify(transactionsQuery.queryKey)}
                    filterKey="payee"
                    filterPlaceholder="Search by payee"
                    columns={columns}
                    data={transactions}
                    onDelete={(row, onSuccess) => {
                        const ids = row.map((r) => r.original.id)

                        deleteTransactions.mutate({ ids }, { onSuccess })
                    }}
                    disabled={isDisabled}
                    amountKey="amount"
                    fetchNextPage={transactionsQuery.fetchNextPage}
                    hasNextPage={
                        transactionsQuery.hasNextPage &&
                        !transactionsQuery.isFetchNextPageError
                    }
                    isFetchingNextPage={transactionsQuery.isFetchingNextPage}
                    emptyState={
                        <EmptyState
                            icon={ArrowLeftRight}
                            title="No transactions in this period"
                            description="Add one by hand, import a CSV from your bank, or change the date range above."
                            action={
                                <Button
                                    size="sm"
                                    onClick={newTransaction.onOpen}
                                >
                                    <Plus className="size-4" /> Add transaction
                                </Button>
                            }
                        />
                    }
                />
            </ListCard>
        </>
    )
}

export default TransactionsPage

'use client'

import { Plus, Repeat } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import type { ParseResult } from 'papaparse'
import { maxImportRows } from '@/lib/csv-import'
import { ListCard } from '@/components/list-card'
import { Button } from '@/components/ui/button'
import { useBulkCreateTransactions } from '@/features/transactions/api/use-bulk-create-transactions'
import { CopyIncomeDialog } from '@/features/transactions/components/copy-income-dialog'
import { useNewTransaction } from '@/features/transactions/hooks/use-new-transaction'

import { History } from '@/features/transactions/components/history'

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
                    <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
                        <UploadButton onUpload={onUpload} />
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setCopyIncomeOpen(true)}
                        >
                            <Repeat className="size-4" />
                            <span>
                                Copy{' '}
                                <span className="max-sm:sr-only">
                                    last month&apos;s{' '}
                                </span>
                                income
                            </span>
                        </Button>
                        <Button
                            size="sm"
                            className="col-span-2"
                            onClick={newTransaction.onOpen}
                        >
                            <Plus className="size-4" /> Add transaction
                        </Button>
                    </div>
                }
            >
                <History />
            </ListCard>
        </>
    )
}

export default TransactionsPage

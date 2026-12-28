import { useRules } from '@/features/automation/rules'
import { useNewAccount } from '@/features/accounts/hooks/use-new-account'
import { useNewCategory } from '@/features/categories/hooks/use-new-category'
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { LoadError } from '@/components/load-error'
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
    CardDescription,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { useGetAccounts } from '@/features/accounts/api/use-get-accounts'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { client } from '@/lib/hono'
import {
    initialMapping,
    reviewCSV,
    importKey,
    maxImportRows,
    type ImportRow,
} from '@/lib/csv-import'
import { convertAmountFromMilliunits, formatCurrency } from '@/lib/utils'
import { ImportTable } from './import-table'

type Props = {
    data: string[][]
    onCancel: () => void
    onSubmit: (rows: ImportRow[]) => void
    error?: string
    pending: boolean
}

const selectClass = 'mt-1 block w-full rounded-md border bg-card p-2 text-sm'

export function ImportCard({
    data,
    onCancel,
    onSubmit,
    pending,
    error,
}: Props) {
    const newAccount = useNewAccount()
    const newCategory = useNewCategory()
    const rules = useRules()
    const accounts = useGetAccounts()
    const categories = useGetCategories()
    const [accountId, setAccount] = useState('')
    const [fallback, setFallback] = useState('')
    const [monthFirst, setMonthFirst] = useState(false)
    const [mapping, setMapping] = useState(() => initialMapping(data[0]))
    const [included, setIncluded] = useState<number[]>([])
    const { ready, rows, issues } = useMemo(
        () =>
            reviewCSV(
                data,
                mapping,
                accountId,
                categories.data ?? [],
                fallback,
                monthFirst,
                rules.data
            ),
        [
            data,
            mapping,
            accountId,
            categories.data,
            fallback,
            monthFirst,
            rules.data,
        ]
    )
    const days = [...new Set(rows.map((row) => row.value.date))]
    const matches = useQuery({
        queryKey: ['transactions', 'import-matches', accountId, days],
        staleTime: 0,
        enabled: !!accountId && !!days.length,
        queryFn: async () => {
            const response = await client.api.transactions[
                'import-matches'
            ].$post({ json: { accountId, days } })
            if (!response.ok) throw new Error('Could not check for duplicates')
            return (await response.json()).data
        },
    })
    const seen = new Set(matches.data?.map(importKey))
    const duplicates: typeof rows = []
    const values: ImportRow[] = []
    for (const row of rows) {
        const key = importKey(row.value)
        if (seen.has(key)) {
            duplicates.push(row)
            if (!included.includes(row.line)) continue
        }
        seen.add(key)
        values.push(row.value)
    }
    const skipped = issues.length + rows.length - values.length
    const canImport =
        accountId &&
        accounts.isSuccess &&
        categories.isSuccess &&
        matches.isSuccess &&
        !matches.isFetching &&
        values.length > 0 &&
        values.length <= maxImportRows
    return (
        <Card>
            <CardHeader>
                <CardTitle>Review CSV import</CardTitle>
                <CardDescription>
                    Map the date and either a signed amount or separate debit
                    and credit columns. Negative amounts are expenses. Category
                    names must match an existing category.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                <fieldset disabled={pending} className="min-w-0 space-y-4">
                    <div className="grid gap-3 text-sm sm:grid-cols-3">
                        <label>
                            Account
                            <select
                                className={selectClass}
                                value={accountId}
                                onChange={(e) => {
                                    setAccount(e.target.value)
                                    setIncluded([])
                                }}
                            >
                                <option value="">Choose account</option>
                                {accounts.data?.map((a) => (
                                    <option key={a.id} value={a.id}>
                                        {a.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label>
                            Default for blank categories
                            <select
                                className={selectClass}
                                value={fallback}
                                onChange={(e) => {
                                    setFallback(e.target.value)
                                    setIncluded([])
                                }}
                            >
                                <option value="">
                                    Skip uncategorized rows
                                </option>
                                {categories.data?.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label>
                            Numeric date order
                            <select
                                className={selectClass}
                                value={monthFirst ? 'month' : 'day'}
                                onChange={(e) => {
                                    setMonthFirst(e.target.value === 'month')
                                    setIncluded([])
                                }}
                            >
                                <option value="day">
                                    Day first (31/12/2026)
                                </option>
                                <option value="month">
                                    Month first (12/31/2026)
                                </option>
                            </select>
                        </label>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={newAccount.onOpen}
                        >
                            New account
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={newCategory.onOpen}
                        >
                            New category
                        </Button>
                    </div>
                    {(accounts.isError || accounts.isPaused) && (
                        <LoadError label="accounts" query={accounts} />
                    )}
                    {(categories.isError || categories.isPaused) && (
                        <LoadError label="categories" query={categories} />
                    )}
                    <p className="text-xs text-muted-foreground">
                        Preview of the first {Math.min(5, data.length - 1)}{' '}
                        rows. ISO dates are recognized automatically. Imports
                        use calendar dates only.
                    </p>
                    <ImportTable
                        headers={data[0]}
                        body={data.slice(1, 6)}
                        selectedColumns={mapping}
                        onTableHeadSelectChange={(i, value) => {
                            setMapping({
                                ...mapping,
                                [`column_${i}`]:
                                    value === 'skip' ? null : value,
                            })
                            setIncluded([])
                        }}
                    />
                    {!ready && (
                        <p role="status">
                            Choose Date and either Amount or Debit/Credit. Skip
                            unused columns.
                        </p>
                    )}
                    {issues.length > 0 && (
                        <details className="text-sm" open>
                            <summary className="cursor-pointer text-expense">
                                {issues.length} invalid rows will be skipped
                            </summary>
                            <ul className="max-h-40 overflow-auto break-words">
                                {issues.map((issue) => (
                                    <li key={issue}>{issue}</li>
                                ))}
                            </ul>
                        </details>
                    )}
                    {matches.isFetching && (
                        <p role="status">Checking for duplicates…</p>
                    )}
                    {(matches.isError || matches.isPaused) && (
                        <LoadError
                            label="potential duplicates"
                            query={matches}
                        />
                    )}
                    {duplicates.length > 0 && (
                        <div className="space-y-2 text-sm">
                            <p>
                                Possible duplicates match the date, payee and
                                amount in this file or account. Check any you
                                want to include.
                            </p>
                            <div className="max-h-48 space-y-2 overflow-auto">
                                {duplicates.map(({ line, value }) => (
                                    <label
                                        key={line}
                                        className="flex items-baseline gap-2 break-words"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={included.includes(line)}
                                            onChange={(e) =>
                                                setIncluded(
                                                    e.target.checked
                                                        ? [...included, line]
                                                        : included.filter(
                                                              (n) => n !== line
                                                          )
                                                )
                                            }
                                        />
                                        Row {line} · {value.date} ·{' '}
                                        {value.payee || 'No payee'} ·{' '}
                                        {formatCurrency(
                                            convertAmountFromMilliunits(
                                                value.amount
                                            )
                                        )}
                                    </label>
                                ))}
                            </div>
                        </div>
                    )}
                </fieldset>
                {error && (
                    <p role="alert" className="text-sm text-expense">
                        {error}
                    </p>
                )}
                <div className="flex flex-wrap items-center justify-end gap-3">
                    {ready && (
                        <span className="mr-auto text-sm" role="status">
                            {values.length} to import · {skipped} skipped
                        </span>
                    )}
                    <Button
                        variant="ghost"
                        disabled={pending}
                        onClick={onCancel}
                    >
                        Cancel
                    </Button>
                    <Button
                        disabled={!canImport || pending}
                        onClick={() => onSubmit(values)}
                    >
                        {pending ? 'Importing…' : 'Import transactions'}
                    </Button>
                </div>
            </CardContent>
        </Card>
    )
}

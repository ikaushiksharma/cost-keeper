'use client'
import { useUser } from '@clerk/nextjs'
import { CategoryColumn } from '@/app/(dashboard)/transactions/category-column'
import { AccountColumn } from '@/app/(dashboard)/transactions/account-column'
import { Fragment, useState, useEffect } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { unparse } from 'papaparse'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LoadError } from '@/components/load-error'
import { ListCard } from '@/components/list-card'
import { Actions } from '@/app/(dashboard)/transactions/actions'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { useGetAccounts } from '@/features/accounts/api/use-get-accounts'
import { useConfirm } from '@/hooks/use-confirm'
import { APP_TIME_ZONE } from '@/lib/goals'
import { formatCurrency, convertAmountToMilliunits } from '@/lib/utils'
import { useOpenTransaction } from '../hooks/use-open-transaction'
import { useBulkDeleteTransactions } from '../api/use-bulk-delete-transactions'
import { ledgerPage, useGetTransactions } from '../api/use-get-transactions'

export type Row = Awaited<ReturnType<typeof ledgerPage>>['data'][number]
const day = (row: Row) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIME_ZONE }).format(
        new Date(row.date)
    )
const money = (n: number) => formatCurrency(n / 1000)
type Query = ReturnType<typeof useGetTransactions>
const field = 'min-w-0 w-full rounded-md border bg-background px-2 h-10 text-sm'
export function locked(r: Row) {
    return !!(
        r.hasClaim ||
        r.linkedId ||
        r.returned ||
        [
            'transfer',
            'adjustment',
            'reimbursement',
            'refund',
            'goal-offset',
        ].includes(r.source)
    )
}
function Rows({
    rows,
    grouped = true,
    recent = false,
}: {
    rows: Row[]
    grouped?: boolean
    recent?: boolean
}) {
    const { onOpen } = useOpenTransaction()
    const [ids, set] = useState<string[]>([])
    const selected = rows.filter((r) => ids.includes(r.id))
    const remove = useBulkDeleteTransactions()
    const [Dialog, confirm] = useConfirm(
        'Delete selected transactions?',
        'Linked transfers, refunds and reimbursement records for selected purchases will also be removed.',
        { destructive: true, confirmLabel: 'Delete' }
    )
    return (
        <>
            <Dialog />
            {!recent && rows.length > 0 && (
                <div className="flex flex-wrap items-center gap-3 text-sm py-3">
                    <label className="flex gap-2 items-center">
                        <input
                            type="checkbox"
                            checked={selected.length === rows.length}
                            onChange={(e) =>
                                set(
                                    e.target.checked
                                        ? rows.map((r) => r.id)
                                        : []
                                )
                            }
                        />{' '}
                        Select loaded ({rows.length})
                    </label>
                    {!!selected.length && (
                        <>
                            <span>
                                {selected.length} selected ·{' '}
                                {money(
                                    selected.reduce((s, r) => s + r.amount, 0)
                                )}
                            </span>
                            <Button
                                size="sm"
                                variant="destructive"
                                disabled={remove.isPending}
                                onClick={async () => {
                                    if (await confirm())
                                        remove.mutate(
                                            { ids: selected.map((r) => r.id) },
                                            { onSuccess: () => set([]) }
                                        )
                                }}
                            >
                                Delete
                            </Button>
                        </>
                    )}
                </div>
            )}
            <table className="w-full table-fixed text-sm">
                <colgroup>
                    {!recent && <col className="w-7" />}
                    <col />
                    <col className="w-[39%]" />
                    <col className="w-9" />
                </colgroup>
                <tbody>
                    {rows.map((r, i) => (
                        <Fragment key={r.id}>
                            {grouped && (!i || day(r) !== day(rows[i - 1])) && (
                                <tr>
                                    <th
                                        scope="row"
                                        colSpan={recent ? 3 : 4}
                                        className="bg-muted rounded px-2 py-2 text-left text-xs font-medium text-muted-foreground"
                                    >
                                        <span className="float-right">
                                            {!recent &&
                                                money(r.dayNet || r.amount)}
                                        </span>
                                        {new Date(r.date).toLocaleDateString(
                                            'en-IN',
                                            {
                                                weekday: 'short',
                                                day: 'numeric',
                                                month: 'short',
                                                year: 'numeric',
                                                timeZone: APP_TIME_ZONE,
                                            }
                                        )}
                                    </th>
                                </tr>
                            )}
                            <tr
                                className="border-b last:border-none data-[state=selected]:bg-accent"
                                data-state={
                                    ids.includes(r.id) ? 'selected' : 'idle'
                                }
                            >
                                {!recent && (
                                    <td className="w-7">
                                        <input
                                            className="size-4"
                                            aria-label="Select row"
                                            type="checkbox"
                                            checked={ids.includes(r.id)}
                                            onChange={(e) =>
                                                set(
                                                    e.target.checked
                                                        ? [...ids, r.id]
                                                        : ids.filter(
                                                              (id) =>
                                                                  id !== r.id
                                                          )
                                                )
                                            }
                                        />
                                    </td>
                                )}
                                <td className="py-3 pr-2">
                                    <button
                                        type="button"
                                        className="text-left w-full [overflow-wrap:anywhere]"
                                        disabled={locked(r)}
                                        onClick={() => onOpen(r.id)}
                                    >
                                        <span className="block font-medium">
                                            {r.payee ||
                                                r.category ||
                                                'Transaction'}
                                        </span>
                                    </button>
                                    <div
                                        className="text-xs text-muted-foreground border-l-2 pl-1 [overflow-wrap:anywhere]"
                                        style={{
                                            borderColor: r.color || undefined,
                                        }}
                                    >
                                        {r.icon}{' '}
                                        {locked(r) ? (
                                            r.category || r.source
                                        ) : (
                                            <CategoryColumn {...r} />
                                        )}{' '}
                                        · <AccountColumn {...r} />
                                        {!grouped && ` · ${day(r)}`}
                                    </div>
                                    {locked(r) && (
                                        <span className="block text-xs text-muted-foreground">
                                            {r.returned
                                                ? 'Returned ' +
                                                  money(r.returned) +
                                                  ' · Net ' +
                                                  money(-r.amount - r.returned)
                                                : r.hasClaim
                                                  ? 'Reimbursement pending'
                                                  : r.source}
                                        </span>
                                    )}
                                    {r.notes && (
                                        <span className="block truncate text-xs text-muted-foreground">
                                            {r.notes}
                                        </span>
                                    )}
                                    {r.goal && (
                                        <Link
                                            className="text-xs underline"
                                            href={`/goals/${r.goalId}`}
                                        >
                                            {r.goal}
                                        </Link>
                                    )}
                                </td>
                                <td
                                    className={
                                        'text-right w-[39%] font-medium tabular-nums [overflow-wrap:anywhere] ' +
                                        (r.amount > 0 ? 'text-emerald-600' : '')
                                    }
                                >
                                    {money(r.amount)}
                                </td>
                                <td className="w-9 text-right">
                                    <Actions
                                        id={r.id}
                                        row={r}
                                        locked={locked(r)}
                                        day={day(r)}
                                    />
                                </td>
                            </tr>
                        </Fragment>
                    ))}
                </tbody>
            </table>
        </>
    )
}

export function Recent() {
    const q = useGetTransactions({ home: '1' })
    const params = useSearchParams()
    const rows = q.data?.pages[0].data.slice(0, 5)
    return (
        <ListCard
            title="Recent transactions"
            actions={
                <Link
                    className="text-sm underline"
                    href={
                        '/transactions?' +
                        new URLSearchParams([...params, ['home', '1']])
                    }
                >
                    View all
                </Link>
            }
        >
            {q.isError || q.isPaused ? (
                <LoadError label="transactions" query={q} />
            ) : !rows ? (
                'Loading…'
            ) : rows.length ? (
                <Rows rows={rows} recent />
            ) : (
                'No activity in this period.'
            )}
        </ListCard>
    )
}

function Download({ scope }: { scope: Query['scope'] }) {
    const [busy, set] = useState(false)
    async function save(type: string) {
        set(true)
        try {
            const rows: Row[] = []
            let offset: number | null = 0
            while (offset !== null) {
                const page = await ledgerPage(scope, offset, 500)
                rows.push(...page.data)
                offset = page.nextOffset ?? null
            }
            const data = rows.map((r) => ({
                date: day(r),
                payee: r.payee,
                amount: r.amount / 1000,
                category: r.category,
                account: r.account,
                notes: r.notes,
                goal: r.goal,
                linkedId: r.linkedId,
                source: r.source,
                id: r.id,
                timestamp: r.date,
            }))
            if (!data.length) return toast.error('No matching transactions.')
            const csv = type === 'csv'
            const blob = new Blob(
                [
                    csv
                        ? unparse(data, { escapeFormulae: true })
                        : JSON.stringify(data, null, 2),
                ],
                { type: csv ? 'text/csv;charset=utf-8' : 'application/json' }
            )
            const a = document.createElement('a')
            a.href = URL.createObjectURL(blob)
            a.download = `transactions.${type}`
            a.click()
            setTimeout(() => URL.revokeObjectURL(a.href), 1000)
        } catch {
            toast.error('Export failed. Please retry.')
        } finally {
            set(false)
        }
    }
    return (
        <div className="flex gap-2">
            {['csv', 'json'].map((t) => (
                <Button
                    key={t}
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => save(t)}
                >
                    Export {t.toUpperCase()}
                </Button>
            ))}
        </div>
    )
}

type Search = Parameters<typeof ledgerPage>[0]
function Presets({
    filters,
    apply,
}: {
    filters: Search
    apply: (s: Search) => void
}) {
    const { user } = useUser()
    const key = `history-filters-${user?.id}`
    const [saved, setSaved] = useState<{ name: string; filters: Search }[]>([])
    useEffect(() => {
        try {
            setSaved(JSON.parse(localStorage.getItem(key) || '[]'))
        } catch {
            setSaved([])
        }
    }, [key])
    function store(items: typeof saved) {
        try {
            localStorage.setItem(key, JSON.stringify(items))
            setSaved(items)
        } catch {
            toast.error('Could not save on this device.')
        }
    }
    if (!user) return null
    return (
        <div className="flex gap-2 flex-wrap items-center">
            <Button
                variant="outline"
                size="sm"
                onClick={() => {
                    const name = prompt(
                        'Name these filters on this device. They apply to the selected period.'
                    )?.trim()
                    if (name)
                        store([
                            ...saved.filter((s) => s.name !== name),
                            { name, filters },
                        ])
                }}
            >
                Save filters
            </Button>
            {saved.map((s) => (
                <div key={s.name} className="rounded border text-sm">
                    <button
                        type="button"
                        className="p-2"
                        onClick={() => apply(s.filters)}
                    >
                        {s.name}
                    </button>
                    <button
                        type="button"
                        className="p-2"
                        aria-label={`Forget ${s.name}`}
                        onClick={() =>
                            store(saved.filter((item) => item !== s))
                        }
                    >
                        ×
                    </button>
                </div>
            ))}
        </div>
    )
}
export function History() {
    const params = useSearchParams()
    const categories = useGetCategories()
    const accounts = useGetAccounts(true)
    const [filters, set] = useState<Parameters<typeof ledgerPage>[0]>({
        kind:
            params.get('kind') === 'flow'
                ? 'flow'
                : params.get('kind') === 'expense'
                  ? 'expense'
                  : '',
        categories: params.get('categories') || '',
        home: params.get('home') || '',
    })
    const q = useGetTransactions(
        params.get('accountId') ? { ...filters, accounts: '' } : filters
    )
    const rows = q.data?.pages.flatMap((p) => p.data) ?? []
    const update = (key: string, value: string) =>
        set({ ...filters, [key]: value })
    return (
        <div className="space-y-3">
            <Input
                type="search"
                maxLength={200}
                placeholder="Search payee, notes, #tags, category or account"
                value={filters.q || ''}
                onChange={(e) => update('q', e.target.value)}
            />
            <div className="grid gap-2 grid-cols-2 sm:grid-cols-4">
                <select
                    aria-label="Type"
                    className={field}
                    value={filters.kind || ''}
                    onChange={(e) => update('kind', e.target.value)}
                >
                    <option value="">All types</option>
                    <option value="flow">Report entries</option>
                    <option value="income">Income</option>
                    <option value="expense">Expenses</option>
                    <option value="goal">Goal activity</option>
                </select>
                <select
                    aria-label="Sort"
                    className={field}
                    value={filters.sort || ''}
                    onChange={(e) => update('sort', e.target.value)}
                >
                    <option value="">Newest first</option>
                    <option value="old">Oldest first</option>
                    <option value="largest">Largest first</option>
                    <option value="smallest">Smallest first</option>
                    <option value="payee">Payee A–Z</option>
                </select>
                {(['min', 'max'] as const).map((k) => (
                    <Input
                        key={k}
                        type="number"
                        min="0"
                        step=".001"
                        placeholder={k === 'min' ? 'Min ₹' : 'Max ₹'}
                        aria-label={k}
                        value={filters[k] ? Number(filters[k]) / 1000 : ''}
                        onChange={(e) =>
                            update(
                                k,
                                e.target.value
                                    ? String(
                                          convertAmountToMilliunits(
                                              Math.abs(+e.target.value)
                                          )
                                      )
                                    : ''
                            )
                        }
                    />
                ))}
            </div>
            <details
                open={
                    !!filters.categories ||
                    !!filters.accounts ||
                    !!filters.source
                }
            >
                <summary className="cursor-pointer text-sm">
                    Categories, accounts and source
                </summary>
                <div className="grid gap-3 sm:grid-cols-3 py-3 text-sm">
                    {(['categories', 'accounts'] as const).map((k) => (
                        <fieldset
                            key={k}
                            disabled={k === 'accounts' && !!q.scope.accountId}
                            className="max-h-40 overflow-auto"
                        >
                            <legend className="font-medium capitalize">
                                {k}
                            </legend>
                            {k === 'accounts' && q.scope.accountId
                                ? 'Choose all accounts above to select several.'
                                : (k === 'categories'
                                      ? [
                                            {
                                                name: 'Uncategorized',
                                                id: 'none',
                                            },
                                            ...(categories.data || []),
                                        ]
                                      : accounts.data || []
                                  ).map((item) => {
                                      const selected =
                                          filters[k]
                                              ?.split(',')
                                              .filter(Boolean) || []
                                      return (
                                          <label
                                              className="flex gap-2 py-1"
                                              key={item.id}
                                          >
                                              <input
                                                  type="checkbox"
                                                  checked={selected.includes(
                                                      item.id
                                                  )}
                                                  onChange={(e) =>
                                                      update(
                                                          k,
                                                          (e.target.checked
                                                              ? [
                                                                    ...selected,
                                                                    item.id,
                                                                ]
                                                              : selected.filter(
                                                                    (id) =>
                                                                        id !==
                                                                        item.id
                                                                )
                                                          ).join(',')
                                                      )
                                                  }
                                              />
                                              {item.name}
                                          </label>
                                      )
                                  })}
                        </fieldset>
                    ))}
                    <select
                        className={field}
                        aria-label="Source"
                        value={filters.source || ''}
                        onChange={(e) => update('source', e.target.value)}
                    >
                        <option value="">All sources</option>
                        {[
                            'manual',
                            'quick',
                            'csv',
                            'copy',
                            'telegram',
                            'goals',
                            'recurring',
                            'receipt',
                            'offline',
                            'batch',
                            'transfer',
                            'refund',
                            'reimbursement',
                            'adjustment',
                            'goal-offset',
                            'legacy',
                        ].map((s) => (
                            <option key={s}>{s}</option>
                        ))}
                    </select>
                </div>
            </details>
            <div className="flex flex-wrap items-center gap-2">
                {filters.home && (
                    <span className="text-sm">
                        Overview accounts only · includes allowance spending
                    </span>
                )}
                <Button size="sm" variant="ghost" onClick={() => set({})}>
                    Clear filters
                </Button>
                <Presets filters={filters} apply={set} />
                <Download scope={q.scope} />
            </div>
            {q.isLoading ? 'Loading transactions…' : null}
            {(q.isError || q.isPaused) && (
                <LoadError label="transactions" query={q} />
            )}
            {q.isSuccess && !rows.length && (
                <p className="py-8 text-center text-muted-foreground">
                    No matches. Try another date range or clear filters.
                </p>
            )}
            <Rows
                key={JSON.stringify(q.queryKey)}
                rows={rows}
                grouped={!filters.sort || filters.sort === 'old'}
            />
            {q.hasNextPage && (
                <Button
                    variant="outline"
                    className="w-full"
                    disabled={q.isFetchingNextPage}
                    onClick={() => q.fetchNextPage()}
                >
                    Load more
                </Button>
            )}
        </div>
    )
}

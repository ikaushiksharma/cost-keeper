'use client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType } from 'hono'
import { useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeftRight, Scale } from 'lucide-react'
import { client } from '@/lib/hono'
import { ensureOk } from '@/lib/api-error'
import { APP_TIME_ZONE } from '@/lib/goals'
import { convertAmountToMilliunits } from '@/lib/utils'
import { field, money } from '@/features/planning/plan'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LoadError } from '@/components/load-error'
import {
    Dialog,
    DialogContent,
    DialogTitle,
    DialogDescription,
} from '@/components/ui/dialog'
import { useGetAccounts } from '../api/use-get-accounts'

type Action = InferRequestType<typeof client.api.ledger.$post>['json']
function useLedgerAction() {
    const cache = useQueryClient()
    return useMutation({
        mutationFn: async (json: Action) => {
            const response = await client.api.ledger.$post({ json })
            await ensureOk(response, 'Check the amount, date and accounts.')
        },
        onSuccess: async () => {
            await Promise.all(
                ['transactions', 'accounts', 'summary', 'transaction'].map(
                    (key) => cache.invalidateQueries({ queryKey: [key] })
                )
            )
            toast.success('Ledger updated.')
        },
    })
}
const titles = {
    transfer: 'Transfer money',
    adjust: 'Adjust balance',
    refund: 'Record refund',
    track: 'Track reimbursement',
    settle: 'Mark as settled',
}
type FormProps = {
    mode: keyof typeof titles
    close: () => void
    original?: string
    max?: number
    claim?: string
    earliest?: string
}
export function LedgerForm({
    mode,
    close,
    original,
    max,
    claim,
    earliest,
}: FormProps) {
    const { data = [] } = useGetAccounts()
    const save = useLedgerAction()
    const [from, choose] = useState('')
    const now = new Intl.DateTimeFormat('en-CA', {
        timeZone: APP_TIME_ZONE,
    }).format(new Date())
    const pick = (name: string, label: string) => (
        <label>
            {label}
            <select
                required
                className={field}
                name={name}
                defaultValue=""
                onChange={(e) => {
                    if (name === 'from') choose(e.target.value)
                }}
            >
                <option value="">Choose account</option>
                {data
                    .filter((a) => name !== 'to' || a.id !== from)
                    .map((a) => (
                        <option key={a.id} value={a.id}>
                            {a.name}
                        </option>
                    ))}
            </select>
        </label>
    )
    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open) close()
            }}
        >
            <DialogContent className="w-[calc(100%-2rem)] max-h-[85dvh] overflow-auto rounded-lg p-5">
                <DialogTitle>{titles[mode]}</DialogTitle>
                <DialogDescription>
                    {original
                        ? `Remaining on this expense · ${money(max || 0)}`
                        : mode === 'track'
                          ? 'Tracking leaves balances unchanged until settlement.'
                          : mode === 'settle'
                            ? 'This will record the payment in the selected account.'
                            : 'Updates your records only. Excluded from income and spending.'}
                </DialogDescription>
                <form
                    className="grid gap-4 text-sm min-w-0 [&>label]:min-w-0"
                    onSubmit={(e) => {
                        e.preventDefault()
                        const form = new FormData(e.currentTarget)
                        const read = (k: string) => String(form.get(k) || '')
                        const date = read('date'),
                            account = read('account')
                        const amount = convertAmountToMilliunits(
                            Number(read('amount'))
                        )
                        const action: Action =
                            mode === 'transfer'
                                ? {
                                      action: mode,
                                      from,
                                      to: read('to'),
                                      amount,
                                      date,
                                  }
                                : mode === 'adjust'
                                  ? {
                                        action: mode,
                                        account,
                                        amount,
                                        date,
                                        reason: read('reason'),
                                    }
                                  : mode === 'settle'
                                    ? {
                                          action: mode,
                                          id: claim || '',
                                          date,
                                          account,
                                      }
                                    : mode === 'refund'
                                      ? {
                                            action: mode,
                                            original: original || '',
                                            amount,
                                            date,
                                        }
                                      : {
                                            action: 'track',
                                            original,
                                            person: read('person'),
                                            amount:
                                                read('direction') === 'pay'
                                                    ? -amount
                                                    : amount,
                                        }
                        save.mutate(action, { onSuccess: close })
                    }}
                >
                    {mode === 'transfer' && (
                        <>
                            {pick('from', 'From')}
                            {pick('to', 'To')}
                        </>
                    )}
                    {(mode === 'settle' || mode === 'adjust') &&
                        pick('account', 'Account')}
                    {mode === 'track' && (
                        <>
                            {!original && (
                                <label>
                                    Direction
                                    <select className={field} name="direction">
                                        <option value="receive">
                                            Owed to me
                                        </option>
                                        <option value="pay">I owe</option>
                                    </select>
                                </label>
                            )}
                            <label>
                                Person
                                <input
                                    required
                                    name="person"
                                    className={field}
                                    maxLength={100}
                                />
                            </label>
                        </>
                    )}
                    {mode !== 'settle' && (
                        <label>
                            {mode === 'adjust'
                                ? 'Change ₹ (use − to subtract)'
                                : 'Amount ₹'}
                            <input
                                name="amount"
                                type="number"
                                required
                                step=".001"
                                min={mode === 'adjust' ? -2147483.647 : 0.001}
                                max={(max ?? 2147483647) / 1000}
                                className={field}
                            />
                        </label>
                    )}
                    {mode === 'adjust' && (
                        <label>
                            Reason
                            <input
                                required
                                className={field}
                                name="reason"
                                maxLength={150}
                            />
                        </label>
                    )}
                    {mode !== 'track' && (
                        <label>
                            Date
                            <input
                                name="date"
                                type="date"
                                required
                                min={earliest}
                                max={now}
                                defaultValue={now}
                                className={field}
                            />
                        </label>
                    )}
                    {save.error && (
                        <p role="alert" className="text-expense">
                            {save.error.message}
                        </p>
                    )}
                    <Button disabled={save.isPending}>{titles[mode]}</Button>
                </form>
            </DialogContent>
        </Dialog>
    )
}

export function LedgerTools() {
    const accounts = useGetAccounts(true)
    const [mode, show] = useState<FormProps['mode']>()
    const [claim, setClaim] = useState('')
    const save = useLedgerAction()
    const q = useQuery({
        queryKey: ['transactions', 'claims'],
        queryFn: async () => {
            const r = await client.api.ledger.$get()
            if (!r.ok) throw Error('Reimbursements unavailable')
            return (await r.json()).data
        },
    })
    const open = q.data?.filter((r) => !r.settled) || []
    return (
        <>
            {mode && (
                <LedgerForm
                    mode={mode}
                    claim={claim}
                    close={() => show(undefined)}
                />
            )}
            <Card className="p-4 sm:p-6 space-y-4">
                <div className="flex flex-wrap gap-3 items-center justify-between">
                    <div>
                        <div className="text-sm text-muted-foreground">
                            Combined balance · all accounts
                        </div>
                        <p className="text-2xl font-semibold tabular-nums">
                            {money(
                                accounts.data?.reduce(
                                    (sum, a) => sum + a.balance,
                                    0
                                ) || 0
                            )}
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Button size="sm" onClick={() => show('transfer')}>
                            <ArrowLeftRight className="size-4" />
                            Transfer
                        </Button>
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => show('adjust')}
                        >
                            <Scale className="size-4" />
                            Adjust balance
                        </Button>
                    </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                    <h2 className="font-medium">Reimbursements</h2>
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={() => show('track')}
                    >
                        Track reimbursement
                    </Button>
                </div>
                {q.isError || q.isPaused ? (
                    <LoadError query={q} label="reimbursements" />
                ) : q.isLoading ? (
                    'Loading…'
                ) : (
                    <>
                        <p className="text-sm text-muted-foreground">
                            Owed to me{' '}
                            {money(
                                open.reduce(
                                    (s, r) => s + Math.max(0, r.amount),
                                    0
                                )
                            )}{' '}
                            · I owe{' '}
                            {money(
                                -open.reduce(
                                    (s, r) => s + Math.min(0, r.amount),
                                    0
                                )
                            )}
                        </p>
                        {open.map((r) => (
                            <div
                                key={r.id}
                                className="flex flex-wrap gap-2 items-center text-sm"
                            >
                                <span className="mr-auto break-all">
                                    {r.person} · {r.payee || 'Reimbursement'} ·{' '}
                                    {money(r.amount)}
                                </span>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                        setClaim(r.id)
                                        show('settle')
                                    }}
                                >
                                    Settle
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={save.isPending}
                                    onClick={() => {
                                        if (
                                            confirm(
                                                'Remove this outstanding item?'
                                            )
                                        )
                                            save.mutate(
                                                { action: 'cancel', id: r.id },
                                                {
                                                    onError: (e) =>
                                                        toast.error(e.message),
                                                }
                                            )
                                    }}
                                >
                                    Remove
                                </Button>
                            </div>
                        ))}
                        {!!q.data?.some((r) => r.settled) && (
                            <details className="text-sm">
                                <summary className="cursor-pointer">
                                    Settled
                                </summary>
                                {q.data
                                    .filter((r) => r.settled)
                                    .map((r) => (
                                        <p
                                            className="mt-2 break-all"
                                            key={r.id}
                                        >
                                            {r.person} · {r.payee}{' '}
                                            {money(r.amount)}
                                        </p>
                                    ))}
                            </details>
                        )}
                    </>
                )}
            </Card>
        </>
    )
}

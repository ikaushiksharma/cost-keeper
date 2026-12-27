import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
    Dialog,
    DialogContent,
    DialogTitle,
    DialogDescription,
} from '@/components/ui/dialog'
import { ListCard } from '@/components/list-card'
import { useGetAccounts } from '@/features/accounts/api/use-get-accounts'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { convertAmountToMilliunits } from '@/lib/utils'
import type { Schedule } from '@/lib/planning'
import { type Plan, field, money, useSave } from './plan'

function Editor({
    rule,
    now,
    close,
    configured,
}: {
    rule: Schedule | null
    now: string
    configured: boolean
    close: () => void
}) {
    const save = useSave()
    const accounts = useGetAccounts()
    const categories = useGetCategories()
    const [auto, setAuto] = useState(!!rule?.automatic)
    const [kind, set] = useState(
        rule?.subscription
            ? 'subscription'
            : rule && rule.amount > 0
              ? 'income'
              : 'expense'
    )
    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open) close()
            }}
        >
            <DialogContent className="w-[calc(100%-2rem)] max-h-[85dvh] overflow-y-auto rounded-lg p-4 sm:p-6">
                <DialogTitle>
                    {rule ? 'Edit schedule' : 'New schedule'}
                </DialogTitle>
                <DialogDescription>
                    Changes apply from the next due date. Earlier entries stay
                    in history. Resuming an automatic schedule skips dates
                    before today.
                </DialogDescription>
                <form
                    className="grid grid-cols-2 gap-3 text-sm [&>label]:min-w-0"
                    onSubmit={(e) => {
                        e.preventDefault()
                        const form = new FormData(e.currentTarget)
                        const get = (key: string) => String(form.get(key) || '')
                        save.mutate(
                            {
                                action: 'save',
                                target: rule
                                    ? { id: rule.id, revision: rule.revision }
                                    : undefined,
                                name: get('name'),
                                amount:
                                    convertAmountToMilliunits(+get('amount')) *
                                    (kind === 'income' ? 1 : -1),
                                subscription: kind === 'subscription',
                                automatic: get('mode') === 'auto',
                                frequency: +get('frequency'),
                                unit: get('unit') as Schedule['unit'],
                                due: get('due'),
                                until: get('until') || null,
                                categoryId: get('category'),
                                accountId: get('account'),
                            },
                            { onSuccess: close }
                        )
                    }}
                >
                    <label className="col-span-2">
                        Name
                        <input
                            className={field}
                            name="name"
                            required
                            maxLength={120}
                            defaultValue={rule?.name}
                            placeholder="Rent, salary, streaming…"
                        />
                    </label>
                    <label>
                        Type
                        <select
                            className={field}
                            value={kind}
                            onChange={(e) => set(e.target.value)}
                        >
                            <option value="expense">Expense</option>
                            <option value="income">Income</option>
                            <option value="subscription">Subscription</option>
                        </select>
                    </label>
                    <label>
                        Amount ₹
                        <input
                            name="amount"
                            type="number"
                            required
                            min=".01"
                            max="2147483.64"
                            step=".01"
                            className={field}
                            defaultValue={
                                rule ? Math.abs(rule.amount) / 1000 : ''
                            }
                        />
                    </label>
                    {(
                        [
                            ['account', accounts, rule?.accountId],
                            ['category', categories, rule?.categoryId],
                        ] as const
                    ).map(([key, q, value]) => (
                        <label key={key} className="capitalize">
                            {key}
                            <select
                                key={q.data?.length}
                                required
                                className={field}
                                name={key}
                                defaultValue={value || ''}
                            >
                                <option value="">Select…</option>
                                {q.data?.map((o) => (
                                    <option key={o.id} value={o.id}>
                                        {o.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                    ))}
                    <label>
                        Every
                        <input
                            className={field}
                            name="frequency"
                            type="number"
                            required
                            min="1"
                            max="365"
                            defaultValue={rule?.frequency || 1}
                        />
                    </label>
                    <label>
                        Interval
                        <select
                            className={field}
                            name="unit"
                            defaultValue={rule?.unit || 'month'}
                        >
                            {['day', 'week', 'month', 'year'].map((unit) => (
                                <option key={unit} value={unit}>
                                    {unit}(s)
                                </option>
                            ))}
                        </select>
                    </label>
                    <label>
                        Next due
                        <input
                            className={field}
                            type="date"
                            name="due"
                            min="2000-01-01"
                            max="2099-12-31"
                            required
                            defaultValue={rule?.due || now}
                        />
                    </label>
                    <label>
                        End (optional)
                        <input
                            className={field}
                            type="date"
                            name="until"
                            defaultValue={rule?.until || ''}
                        />
                    </label>
                    <label className="col-span-2">
                        Recording
                        <select
                            className={field}
                            name="mode"
                            value={auto ? 'auto' : 'confirm'}
                            onChange={(e) => setAuto(e.target.value === 'auto')}
                        >
                            <option value="confirm">Confirm each time</option>
                            <option value="auto">
                                Automatic · daily processing
                            </option>
                        </select>
                    </label>
                    <p className="col-span-2 text-xs text-muted-foreground">
                        {auto &&
                            !configured &&
                            'The scheduled job is not configured here. Record due entries manually until enabled. '}
                        Automatic processing records all missed dates from the
                        next due date. This only updates your ledger.
                    </p>
                    {save.error && (
                        <p role="alert" className="col-span-2 text-expense">
                            {save.error.message}
                        </p>
                    )}
                    <Button
                        disabled={
                            save.isPending ||
                            !accounts.data?.length ||
                            !categories.data?.length
                        }
                        className="col-span-2"
                    >
                        Save schedule
                    </Button>
                    {(!accounts.data?.length || !categories.data?.length) && (
                        <p className="col-span-2">
                            An account and category are required.
                        </p>
                    )}
                </form>
            </DialogContent>
        </Dialog>
    )
}

export function Schedules({ data }: { data: Plan }) {
    const [editing, edit] = useState<Schedule | null | undefined>(undefined)
    const [subscriptions, filter] = useState(false)
    const save = useSave()
    const rows = data.rules.filter(
        ({ rule }) => !subscriptions || rule.subscription
    )
    const active = data.rules.filter(
        ({ rule: r }) => r.subscription && !r.paused
    )
    const monthly = active.reduce(
        (total, { rule: r }) =>
            total -
            (r.amount *
                { day: 365 / 12, week: 52 / 12, month: 1, year: 1 / 12 }[
                    r.unit
                ]) /
                r.frequency,
        0
    )
    return (
        <>
            {editing !== undefined && (
                <Editor
                    configured={data.automationConfigured}
                    now={data.now}
                    rule={editing}
                    close={() => edit(undefined)}
                />
            )}
            <ListCard
                title="Recurring transactions"
                actions={
                    <Button size="sm" onClick={() => edit(null)}>
                        New schedule
                    </Button>
                }
            >
                <label className="flex items-center gap-2 text-sm">
                    <input
                        type="checkbox"
                        checked={subscriptions}
                        onChange={(e) => filter(e.target.checked)}
                    />
                    Subscriptions only · {active.length} active · ≈{' '}
                    {money(monthly)}/mo
                </label>
                {!rows.length && (
                    <p className="py-6 text-sm text-muted-foreground">
                        Add a repeating bill, subscription or income to see
                        upcoming dates.
                    </p>
                )}
                {rows.map(({ rule: r, account }) => {
                    const target = { id: r.id, revision: r.revision }
                    const ended = r.until && r.due > r.until
                    const due = !r.paused && r.due <= data.now
                    return (
                        <div
                            key={r.id}
                            className="mt-4 pt-4 border-t space-y-2 text-sm"
                        >
                            <div className="flex flex-wrap justify-between gap-2 font-medium">
                                <span className="[overflow-wrap:anywhere]">
                                    {r.name}{' '}
                                    {r.subscription ? '· Subscription' : ''}
                                </span>
                                <span>{money(r.amount)}</span>
                            </div>
                            <p className="text-muted-foreground [overflow-wrap:anywhere]">
                                {account} · Every {r.frequency} {r.unit}
                                {r.frequency > 1 ? 's' : ''} ·{' '}
                                {r.automatic ? 'Automatic' : 'Confirm'} ·{' '}
                                {ended
                                    ? 'Ended'
                                    : r.paused
                                      ? 'Paused'
                                      : (due ? 'Due ' : 'Next ') + r.due}
                            </p>
                            <div className="flex flex-wrap gap-2">
                                {due && (
                                    <form
                                        className="flex gap-2"
                                        onSubmit={(e) => {
                                            e.preventDefault()
                                            save.mutate({
                                                ...target,
                                                action: 'post',
                                                amount: convertAmountToMilliunits(
                                                    Number(
                                                        new FormData(
                                                            e.currentTarget
                                                        ).get('amount')
                                                    )
                                                ),
                                            })
                                        }}
                                    >
                                        <input
                                            aria-label={`Confirm amount for ${r.name}`}
                                            defaultValue={
                                                Math.abs(r.amount) / 1000
                                            }
                                            key={r.revision}
                                            className="w-28 rounded-md border bg-background px-2"
                                            type="number"
                                            min=".01"
                                            required
                                            step=".01"
                                            name="amount"
                                        />
                                        <Button
                                            size="sm"
                                            disabled={save.isPending}
                                        >
                                            Record
                                        </Button>
                                    </form>
                                )}
                                {!r.paused && (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        disabled={save.isPending}
                                        onClick={() =>
                                            save.mutate({
                                                ...target,
                                                action: 'skip',
                                            })
                                        }
                                    >
                                        Skip once
                                    </Button>
                                )}
                                {!ended && (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        disabled={save.isPending}
                                        onClick={() =>
                                            save.mutate({
                                                ...target,
                                                action: r.paused
                                                    ? 'resume'
                                                    : 'pause',
                                            })
                                        }
                                    >
                                        {r.paused ? 'Resume' : 'Pause'}
                                    </Button>
                                )}
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => edit(r)}
                                >
                                    Edit
                                </Button>
                                <Button
                                    variant="destructive-ghost"
                                    size="sm"
                                    disabled={save.isPending}
                                    onClick={() => {
                                        if (
                                            confirm(
                                                'Remove this schedule? Existing transactions stay in history.'
                                            )
                                        )
                                            save.mutate({
                                                ...target,
                                                action: 'delete',
                                            })
                                    }}
                                >
                                    Remove
                                </Button>
                            </div>
                        </div>
                    )
                })}
            </ListCard>
        </>
    )
}

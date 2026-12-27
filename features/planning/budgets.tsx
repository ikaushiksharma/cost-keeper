import { toast } from 'sonner'
import { useState } from 'react'
import { format, subMonths, parseISO } from 'date-fns'
import { ListCard } from '@/components/list-card'
import { Button } from '@/components/ui/button'
import { LoadError } from '@/components/load-error'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { monthEnd } from '@/lib/planning'
import { convertAmountToMilliunits } from '@/lib/utils'
import { type Plan, field, money, usePlan, useSave } from './plan'

function spent(p: Plan, category: string) {
    return category ? p.plan.byCategory[category] || 0 : p.plan.spent
}

export function Budgets({ current }: { current: Plan }) {
    const [selected, pick] = useState('')
    const month = selected || current.month
    const [category, set] = useState('')
    const [roll, toggle] = useState(false)
    const save = useSave()
    const categories = useGetCategories()
    const other = usePlan({ month }, month !== current.month)
    const data = month === current.month ? current : other.data
    const previous = usePlan(
        { month: format(subMonths(parseISO(`${month}-01`), 1), 'yyyy-MM') },
        month > '2000-01'
    )
    if (!data && (other.isError || other.isPaused))
        return <LoadError label="budgets" query={other} />
    const limit = data?.limits.find((l) => l.categoryId === (category || null))
    const suggestion = previous.data ? spent(previous.data, category) : 0
    const elapsed =
        month < current.month
            ? 100
            : month > current.month
              ? 0
              : Math.round(
                    (100 * Number(current.now.slice(-2))) /
                        Number(monthEnd(month).slice(-2))
                )
    return (
        <ListCard
            title="Monthly budgets"
            actions={
                <input
                    type="month"
                    aria-label="Budget month"
                    className={field}
                    min="2000-01"
                    max="2099-12"
                    value={month}
                    onChange={(e) => {
                        if (e.target.validity.valid && e.target.value)
                            pick(e.target.value)
                    }}
                />
            }
        >
            {data ? (
                <div className="space-y-4 text-sm">
                    <form
                        className="grid grid-cols-2 gap-2"
                        onSubmit={(e) => {
                            e.preventDefault()
                            save.mutate({
                                action: 'budget',
                                month,
                                categoryId: category || null,
                                amount: convertAmountToMilliunits(
                                    Number(
                                        new FormData(e.currentTarget).get(
                                            'amount'
                                        )
                                    )
                                ),
                            })
                        }}
                    >
                        <label className="min-w-0">
                            Scope
                            <select
                                className={field}
                                value={category}
                                onChange={(e) => set(e.target.value)}
                            >
                                <option value="">All spending</option>
                                {categories.data?.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.icon} {c.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="min-w-0">
                            Limit ₹
                            <input
                                key={[category, month, limit?.amount].join('/')}
                                name="amount"
                                required
                                className={field}
                                min=".01"
                                max="2147483.64"
                                type="number"
                                step=".01"
                                defaultValue={limit ? limit.amount / 1000 : ''}
                            />
                        </label>
                        {suggestion > 0 && (
                            <button
                                type="button"
                                className="col-span-2 text-left text-xs text-muted-foreground underline"
                                onClick={(e) => {
                                    const input =
                                        e.currentTarget.form?.elements.namedItem(
                                            'amount'
                                        ) as HTMLInputElement
                                    input.value = String(
                                        Math.ceil(suggestion / 1000)
                                    )
                                }}
                            >
                                Use previous month’s spending ·{' '}
                                {money(suggestion)} rounded up
                            </button>
                        )}
                        <Button
                            size="sm"
                            className="col-span-2"
                            disabled={save.isPending}
                        >
                            {limit ? 'Update limit' : 'Set limit'}
                        </Button>
                    </form>
                    <div className="flex flex-wrap items-center gap-3">
                        <Button
                            size="sm"
                            variant="outline"
                            disabled={save.isPending || month === '2000-01'}
                            onClick={() =>
                                save.mutate(
                                    { action: 'copy', month, roll },
                                    {
                                        onSuccess: () => {
                                            toast.success(
                                                'Copied missing limits. Existing budgets kept.'
                                            )
                                        },
                                    }
                                )
                            }
                        >
                            Copy previous month
                        </Button>
                        <label className="flex items-center gap-2">
                            <input
                                type="checkbox"
                                checked={roll}
                                onChange={(e) => toggle(e.target.checked)}
                            />
                            Roll unused funds into copied limits
                        </label>
                    </div>
                    <p className="text-xs text-muted-foreground">
                        {elapsed}% of month elapsed · Spending excludes goals.
                        Overall and category limits are independent.
                    </p>
                    {data.limits.map((l) => {
                        const name =
                            categories.data?.find((c) => c.id === l.categoryId)
                                ?.name ||
                            (!l.categoryId ? 'All spending' : 'Category')
                        const used = spent(data, l.categoryId || '')
                        const percent = Math.floor((100 * used) / l.amount)
                        return (
                            <div key={l.id} className="space-y-1 border-t pt-3">
                                <div className="flex flex-wrap justify-between gap-2">
                                    <button
                                        type="button"
                                        className="font-medium underline [overflow-wrap:anywhere]"
                                        onClick={() => set(l.categoryId || '')}
                                    >
                                        {name}
                                    </button>
                                    <span>
                                        {money(used)} / {money(l.amount)}
                                    </span>
                                </div>
                                <progress
                                    aria-label={name}
                                    className={`w-full h-2 ${percent >= 100 ? 'accent-red-500' : percent >= 80 ? 'accent-amber-500' : 'accent-emerald-500'}`}
                                    max={100}
                                    value={Math.min(100, percent)}
                                />
                                <div className="flex flex-wrap justify-between gap-2 text-xs">
                                    <span
                                        className={
                                            percent >= 100 ? 'text-expense' : ''
                                        }
                                    >
                                        {percent}% used ·{' '}
                                        {used > l.amount
                                            ? `${money(used - l.amount)} over budget`
                                            : used === l.amount
                                              ? 'Limit reached'
                                              : percent >= 80
                                                ? 'Near limit'
                                                : `${money(l.amount - used)} left`}
                                    </span>
                                    <button
                                        type="button"
                                        disabled={save.isPending}
                                        onClick={() => {
                                            if (confirm('Remove this limit?'))
                                                save.mutate({
                                                    action: 'budget',
                                                    month,
                                                    categoryId: l.categoryId,
                                                    amount: null,
                                                })
                                        }}
                                    >
                                        Remove limit
                                    </button>
                                </div>
                            </div>
                        )
                    })}
                </div>
            ) : (
                'Loading…'
            )}
        </ListCard>
    )
}

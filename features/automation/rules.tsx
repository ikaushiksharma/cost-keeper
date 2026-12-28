'use client'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { client } from '@/lib/hono'
import { ensureOk } from '@/lib/api-error'
import { Button } from '@/components/ui/button'
import { ListCard } from '@/components/list-card'
import { LoadError } from '@/components/load-error'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { field } from '@/features/planning/plan'

export function useRules() {
    return useQuery({
        queryKey: ['merchant-rules'],
        queryFn: async () => {
            const r = await client.api.automation.rules.$get()
            if (!r.ok) throw Error('Rules unavailable.')
            return (await r.json()).data
        },
    })
}
export function MerchantRules() {
    const categories = useGetCategories()
    const rules = useRules()
    const cache = useQueryClient()
    const action = useMutation({
        mutationFn: async (
            input:
                | { pattern: string; exact: boolean; categoryId: string }
                | { id: string }
        ) => {
            const r =
                'id' in input
                    ? await client.api.automation.remove.$post({ json: input })
                    : await client.api.automation.rules.$post({ json: input })
            await ensureOk(r, 'Could not save this rule.')
        },
        onSuccess: () =>
            cache.invalidateQueries({ queryKey: ['merchant-rules'] }),
    })
    return (
        <ListCard title="Merchant rules">
            <p className="text-sm text-muted-foreground">
                Automatically categorize Quick Entry, receipts, Telegram and CSV
                rows without a category. Exact names win, then the longest
                match. Reuse a pattern to update it.
            </p>
            <form
                className="grid gap-3 mt-4 text-sm"
                onSubmit={(e) => {
                    e.preventDefault()
                    const form = e.currentTarget
                    const d = new FormData(form)
                    action.mutate(
                        {
                            pattern: String(d.get('pattern')),
                            categoryId: String(d.get('category')),
                            exact: d.get('match') === 'exact',
                        },
                        { onSuccess: () => form.reset() }
                    )
                }}
            >
                <div className="grid grid-cols-[7rem_1fr] gap-2">
                    <label>
                        Match
                        <select name="match" className={field}>
                            <option value="contains">Contains</option>
                            <option value="exact">Exact</option>
                        </select>
                    </label>
                    <label className="min-w-0">
                        Merchant
                        <input
                            required
                            maxLength={80}
                            className={field}
                            name="pattern"
                            placeholder="e.g. Swiggy"
                        />
                    </label>
                </div>
                <label>
                    Category
                    <select
                        name="category"
                        required
                        className={field}
                        defaultValue=""
                    >
                        <option value="">Choose category</option>
                        {categories.data?.map((c) => (
                            <option key={c.id} value={c.id}>
                                {c.name}
                            </option>
                        ))}
                    </select>
                </label>
                <Button disabled={action.isPending} size="sm">
                    Save rule
                </Button>
            </form>
            {action.error && (
                <p role="alert" className="text-expense">
                    {action.error.message}
                </p>
            )}
            {rules.isError && <LoadError label="rules" query={rules} />}
            {rules.data?.map((r) => (
                <div
                    className="mt-3 flex gap-2 items-center text-sm border-t pt-3"
                    key={r.id}
                >
                    <span className="mr-auto break-all">
                        {r.exact ? 'Exact' : 'Contains'} “{r.pattern}” →{' '}
                        {
                            categories.data?.find((c) => c.id === r.categoryId)
                                ?.name
                        }
                    </span>
                    <Button
                        variant="ghost"
                        size="sm"
                        disabled={action.isPending}
                        onClick={() => action.mutate({ id: r.id })}
                    >
                        Remove
                    </Button>
                </div>
            ))}
        </ListCard>
    )
}

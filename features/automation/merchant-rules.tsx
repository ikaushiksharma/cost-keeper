'use client'

import { ArrowRight, Plus, Store, X } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { toast } from 'sonner'

import { CategoryIcon } from '@/components/category-icon'
import { EmptyState } from '@/components/empty-state'
import { Field, FormError } from '@/components/field'
import { LoadError } from '@/components/load-error'
import { Picker } from '@/components/picker'
import { Button } from '@/components/ui/button'
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { useRemoveRule, useRules, useSaveRule } from './use-rules'

function RuleForm({ onClose }: { onClose: () => void }) {
    const categories = useGetCategories()
    const save = useSaveRule()
    const [match, setMatch] = useState<'contains' | 'exact'>('contains')
    const [pattern, setPattern] = useState('')
    const [categoryId, setCategoryId] = useState('')
    const submit = (event: FormEvent) => {
        event.preventDefault()
        save.mutate(
            { pattern, categoryId, exact: match === 'exact' },
            { onSuccess: onClose }
        )
    }
    return (
        <form
            className="space-y-4 rounded-md border bg-muted/40 p-4"
            onSubmit={submit}
        >
            <Field label="When the merchant">
                {(id) => (
                    <div className="grid grid-cols-[8rem_minmax(0,1fr)] gap-2">
                        <Picker
                            label="Match"
                            value={match}
                            onChange={setMatch}
                            options={[
                                { value: 'contains', label: 'contains' },
                                { value: 'exact', label: 'is exactly' },
                            ]}
                        />
                        <Input
                            id={id}
                            maxLength={80}
                            placeholder="e.g. Swiggy"
                            value={pattern}
                            onChange={(e) => setPattern(e.target.value)}
                        />
                    </div>
                )}
            </Field>
            <Field label="Use the category">
                {(id) => (
                    <Picker
                        id={id}
                        placeholder="Choose category"
                        value={categoryId}
                        onChange={setCategoryId}
                        options={(categories.data ?? []).map((c) => ({
                            value: c.id,
                            label: `${c.icon ?? ''} ${c.name}`,
                        }))}
                    />
                )}
            </Field>
            <FormError>{save.error?.message}</FormError>
            <div className="flex justify-end gap-2">
                <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={onClose}
                >
                    Cancel
                </Button>
                <Button
                    size="sm"
                    disabled={save.isPending || !pattern.trim() || !categoryId}
                >
                    Save rule
                </Button>
            </div>
        </form>
    )
}

export function MerchantRules() {
    const [adding, setAdding] = useState(false)
    const categories = useGetCategories()
    const rules = useRules()
    const save = useSaveRule()
    const remove = useRemoveRule()
    const add = (
        <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
            <Plus className="size-4" /> Add rule
        </Button>
    )

    return (
        <Card>
            <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
                <div className="space-y-1.5">
                    <CardTitle>Merchant rules</CardTitle>
                    <CardDescription>
                        Sort new entries into categories by merchant. An exact
                        name wins, then the longest match.
                    </CardDescription>
                </div>
                {!adding && !!rules.data?.length && add}
            </CardHeader>
            <CardContent className="space-y-4">
                {adding && <RuleForm onClose={() => setAdding(false)} />}
                {(rules.isError || rules.isPaused) && (
                    <LoadError label="rules" query={rules} />
                )}
                {rules.data?.length === 0 && !adding && (
                    <EmptyState
                        icon={Store}
                        title="No rules yet"
                        description="Send every Swiggy order to Food, for example, without picking it each time."
                        className="py-4"
                        action={add}
                    />
                )}
                {!!rules.data?.length && (
                    <ul className="divide-y border-t">
                        {rules.data.map((rule) => {
                            const category = categories.data?.find(
                                (c) => c.id === rule.categoryId
                            )
                            const { id, ...content } = rule
                            return (
                                <li
                                    key={id}
                                    className="flex items-center gap-3 py-2.5 text-sm last:pb-0"
                                >
                                    <span className="min-w-0 flex-1 truncate">
                                        <span className="text-muted-foreground">
                                            {rule.exact ? 'Is ' : 'Contains '}
                                        </span>
                                        <span className="font-medium">
                                            {rule.pattern}
                                        </span>
                                    </span>
                                    <ArrowRight
                                        aria-label="goes to"
                                        className="size-4 shrink-0 text-muted-foreground"
                                    />
                                    <span className="flex min-w-0 flex-1 items-center gap-2">
                                        <CategoryIcon
                                            {...category}
                                            className="size-7 text-xs"
                                        />
                                        <span className="truncate">
                                            {category?.name}
                                        </span>
                                    </span>
                                    <Button
                                        variant="ghost"
                                        className="size-8 shrink-0 p-0"
                                        aria-label={`Remove rule for ${rule.pattern}`}
                                        disabled={remove.isPending}
                                        onClick={() =>
                                            remove.mutate(id, {
                                                onSuccess: () =>
                                                    toast.success(
                                                        'Rule removed.',
                                                        {
                                                            action: {
                                                                label: 'Undo',
                                                                onClick: () =>
                                                                    save.mutate(
                                                                        content
                                                                    ),
                                                            },
                                                        }
                                                    ),
                                            })
                                        }
                                    >
                                        <X className="size-4" />
                                    </Button>
                                </li>
                            )
                        })}
                    </ul>
                )}
            </CardContent>
        </Card>
    )
}

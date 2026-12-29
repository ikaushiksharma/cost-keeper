'use client'

import { Bookmark, X } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import { useStore } from '@/features/offline/store'
import { toast } from 'sonner'

import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useGetAccounts } from '@/features/accounts/api/use-get-accounts'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { money } from '@/lib/utils'
import {
    type HistoryFilters,
    idList,
    NO_FILTERS,
    type SetHistoryFilters,
} from '../history-filters'
import { SOURCE_LABELS } from '../sources'

type View = { name: string; filters: Partial<HistoryFilters> }

// Named filter sets, kept on this device for each person who signs in.
function useSavedViews() {
    const { person } = useStore()
    const key = `history-filters-${person?.id}`
    const [views, setViews] = useState<View[]>([])
    useEffect(() => {
        try {
            setViews(JSON.parse(localStorage.getItem(key) || '[]'))
        } catch {
            setViews([])
        }
    }, [key])
    const store = (next: View[]) => {
        try {
            localStorage.setItem(key, JSON.stringify(next))
            setViews(next)
        } catch {
            toast.error('Could not save on this device.')
        }
    }
    return [views, store] as const
}

function SaveView({
    onSave,
    onClose,
}: {
    onSave: (name: string) => void
    onClose: () => void
}) {
    const [name, setName] = useState('')
    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (!name.trim()) return
        onSave(name.trim())
        onClose()
    }
    return (
        <Dialog open onOpenChange={onClose}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle>Save this view</DialogTitle>
                    <DialogDescription>
                        Keeps these filters one tap away on this device. The
                        dates aren’t saved.
                    </DialogDescription>
                </DialogHeader>
                <form className="space-y-4" onSubmit={submit}>
                    <Field label="Name">
                        {(id) => (
                            <Input
                                id={id}
                                maxLength={40}
                                placeholder="e.g. Eating out"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                            />
                        )}
                    </Field>
                    <Button className="w-full" disabled={!name.trim()}>
                        Save view
                    </Button>
                </form>
            </DialogContent>
        </Dialog>
    )
}

const chip =
    'inline-flex h-8 items-center rounded-full border text-xs font-medium'
const chipPart =
    'h-full rounded-full px-3 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

export function ActiveFilters({
    filters,
    setFilters,
}: {
    filters: HistoryFilters
    setFilters: SetHistoryFilters
}) {
    const categories = useGetCategories()
    const accounts = useGetAccounts(true)
    const [views, setViews] = useSavedViews()
    const [saving, setSaving] = useState(false)

    const names = (
        value: string,
        items: { id: string; name: string }[] | undefined
    ) =>
        idList(value)
            .map((id) =>
                id === 'none'
                    ? 'Uncategorized'
                    : items?.find((item) => item.id === id)?.name
            )
            .filter(Boolean)
            .join(', ')
    const { min, max } = filters
    const active = [
        filters.home && {
            label: 'Overview accounts only',
            off: { home: '' },
        },
        // Reports and charts link here with the entries they add up.
        filters.kind === 'flow' && {
            label: 'Counted in reports',
            off: { kind: '' },
        },
        filters.categories && {
            label: names(filters.categories, categories.data),
            off: { categories: '' },
        },
        filters.accounts && {
            label: names(filters.accounts, accounts.data),
            off: { accounts: '' },
        },
        filters.source && {
            label: SOURCE_LABELS[filters.source] ?? filters.source,
            off: { source: '' },
        },
        (min || max) && {
            label:
                min && max
                    ? `${money(Number(min))} to ${money(Number(max))}`
                    : min
                      ? `From ${money(Number(min))}`
                      : `Up to ${money(Number(max))}`,
            off: { min: '', max: '' },
        },
    ].filter((item) => !!item)
    const dirty = Object.values(filters).some(Boolean)

    if (!dirty && !views.length) return null
    return (
        <div className="flex flex-wrap items-center gap-2">
            {active.map(({ label, off }) => (
                <span key={label} className={`${chip} bg-muted pl-3`}>
                    <span className="max-w-60 truncate">{label}</span>
                    <button
                        type="button"
                        aria-label={`Remove filter: ${label}`}
                        className={`${chipPart} px-2`}
                        onClick={() => setFilters(off)}
                    >
                        <X className="size-3.5" />
                    </button>
                </span>
            ))}
            {views.map((view) => (
                <span key={view.name} className={`${chip} bg-card`}>
                    <button
                        type="button"
                        className={`${chipPart} flex items-center gap-1.5 pr-1.5`}
                        onClick={() =>
                            setFilters({ ...NO_FILTERS, ...view.filters })
                        }
                    >
                        <Bookmark className="size-3.5 text-brand" />
                        {view.name}
                    </button>
                    <button
                        type="button"
                        aria-label={`Forget ${view.name}`}
                        className={`${chipPart} px-2`}
                        onClick={() =>
                            setViews(views.filter((other) => other !== view))
                        }
                    >
                        <X className="size-3.5" />
                    </button>
                </span>
            ))}
            {dirty && (
                <>
                    <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 text-xs"
                        onClick={() => setFilters(NO_FILTERS)}
                    >
                        Clear all
                    </Button>
                    <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 text-xs"
                        onClick={() => setSaving(true)}
                    >
                        <Bookmark className="size-3.5" /> Save view
                    </Button>
                </>
            )}
            {saving && (
                <SaveView
                    onClose={() => setSaving(false)}
                    onSave={(name) =>
                        setViews([
                            ...views.filter((view) => view.name !== name),
                            { name, filters },
                        ])
                    }
                />
            )}
        </div>
    )
}

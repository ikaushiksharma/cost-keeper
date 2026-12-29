'use client'

import { ListFilter } from 'lucide-react'
import { useState } from 'react'

import { Field } from '@/components/field'
import { MoneyInput } from '@/components/money-input'
import { Picker } from '@/components/picker'
import { ToggleChips } from '@/components/toggle-chips'
import { Button } from '@/components/ui/button'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import { useGetAccounts } from '@/features/accounts/api/use-get-accounts'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { convertAmountToMilliunits } from '@/lib/utils'
import {
    type HistoryFilters,
    idList,
    type SetHistoryFilters,
} from '../history-filters'
import { SOURCE_LABELS } from '../sources'

type FilterProps = {
    filters: HistoryFilters
    setFilters: SetHistoryFilters
    // The page's own account filter already narrows the list to one.
    singleAccount: boolean
}

function AmountLimit({
    label,
    value,
    onChange,
}: {
    label: string
    value: string
    onChange: (value: string) => void
}) {
    const [text, setText] = useState(value ? String(Number(value) / 1000) : '')
    return (
        <Field label={label}>
            {(id) => (
                <MoneyInput
                    id={id}
                    placeholder="Any"
                    value={text}
                    onChange={(next) => {
                        setText(next)
                        onChange(
                            Number(next)
                                ? String(
                                      convertAmountToMilliunits(Number(next))
                                  )
                                : ''
                        )
                    }}
                />
            )}
        </Field>
    )
}

export function FilterMenu({
    filters,
    setFilters,
    singleAccount,
}: FilterProps) {
    const categories = useGetCategories()
    const accounts = useGetAccounts(true)
    const count = [
        filters.categories,
        filters.accounts,
        filters.source,
        filters.min || filters.max,
    ].filter(Boolean).length

    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button variant="outline">
                    <ListFilter className="size-4" />
                    Filters
                    {count > 0 && (
                        <span className="-mr-1 flex size-5 items-center justify-center rounded-full bg-brand text-[11px] tabular-nums text-brand-foreground">
                            {count}
                        </span>
                    )}
                </Button>
            </PopoverTrigger>
            <PopoverContent
                align="end"
                collisionPadding={16}
                className="max-h-[min(34rem,var(--radix-popover-content-available-height))] w-[min(24rem,calc(100vw-2rem))] space-y-5 overflow-y-auto overscroll-contain"
            >
                <div className="grid grid-cols-2 gap-3">
                    <AmountLimit
                        label="At least"
                        value={filters.min}
                        onChange={(min) => setFilters({ min })}
                    />
                    <AmountLimit
                        label="At most"
                        value={filters.max}
                        onChange={(max) => setFilters({ max })}
                    />
                </div>
                <ToggleChips
                    label="Categories"
                    selected={idList(filters.categories)}
                    onChange={(ids) =>
                        setFilters({ categories: ids.join(',') })
                    }
                    options={[
                        ...(categories.data ?? []).map((c) => ({
                            value: c.id,
                            label: `${c.icon ?? ''} ${c.name}`,
                        })),
                        { value: 'none', label: 'Uncategorized' },
                    ]}
                />
                {!singleAccount && (
                    <ToggleChips
                        label="Accounts"
                        selected={idList(filters.accounts)}
                        onChange={(ids) =>
                            setFilters({ accounts: ids.join(',') })
                        }
                        options={(accounts.data ?? []).map((a) => ({
                            value: a.id,
                            label: a.name,
                        }))}
                    />
                )}
                <Field label="Added by">
                    {(id) => (
                        <Picker
                            id={id}
                            value={filters.source}
                            onChange={(source) => setFilters({ source })}
                            options={[
                                { value: '', label: 'Anything' },
                                ...Object.entries(SOURCE_LABELS).map(
                                    ([value, label]) => ({ value, label })
                                ),
                            ]}
                        />
                    )}
                </Field>
            </PopoverContent>
        </Popover>
    )
}

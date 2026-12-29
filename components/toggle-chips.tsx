import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

type ToggleChipsProps = {
    label: string
    options: { value: string; label: ReactNode }[]
    selected: string[]
    onChange: (selected: string[]) => void
}

export const ToggleChips = ({
    label,
    options,
    selected,
    onChange,
}: ToggleChipsProps) => (
    <fieldset className="min-w-0 space-y-2">
        <legend className="text-sm font-medium">{label}</legend>
        <div className="flex flex-wrap gap-1.5">
            {options.map((option) => {
                const active = selected.includes(option.value)
                return (
                    <button
                        key={option.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                            onChange(
                                active
                                    ? selected.filter(
                                          (value) => value !== option.value
                                      )
                                    : [...selected, option.value]
                            )
                        }
                        className={cn(
                            'min-h-8 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            active
                                ? 'border-brand bg-brand-soft text-brand'
                                : 'bg-card hover:bg-accent'
                        )}
                    >
                        {option.label}
                    </button>
                )
            })}
        </div>
    </fieldset>
)

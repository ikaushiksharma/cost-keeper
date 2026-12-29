'use client'

import type { ReactNode } from 'react'

import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'

export type Option<T extends string = string> = {
    value: T
    label: ReactNode
}

type PickerProps<T extends string> = {
    id?: string
    label?: string
    value: T
    onChange: (value: T) => void
    options: Option<T>[]
    placeholder?: string
    disabled?: boolean
    className?: string
}

// Radix reserves the empty string for "nothing chosen", while the filters here
// use it to mean "all", so an empty option travels under this name instead.
const EMPTY = '__empty'

// A plain "choose one" list. To let people add an option, use components/select.
export function Picker<T extends string>({
    id,
    label,
    value,
    onChange,
    options,
    placeholder = 'Choose…',
    disabled,
    className,
}: PickerProps<T>) {
    const hasEmpty = options.some((option) => !option.value)
    return (
        <Select
            value={value || (hasEmpty ? EMPTY : '')}
            onValueChange={(next) => {
                // Radix also reports '' when the chosen option leaves the list.
                if (next) onChange((next === EMPTY ? '' : next) as T)
            }}
            disabled={disabled}
        >
            <SelectTrigger id={id} aria-label={label} className={className}>
                <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
                {options.map((option) => (
                    <SelectItem
                        key={option.value}
                        value={option.value || EMPTY}
                    >
                        {option.label}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    )
}

'use client'

import { format, parseISO } from 'date-fns'

import { DatePicker } from '@/components/date-picker'
import { Button } from '@/components/ui/button'

type DayFieldProps = {
    id?: string
    value: string
    onChange: (day: string) => void
    min?: string
    max?: string
    disabled?: boolean
    // Set for optional dates. Shown while empty; a chosen date can be cleared.
    emptyLabel?: string
}

// DatePicker for calendar days kept as 'yyyy-MM-dd' strings.
export const DayField = ({
    id,
    value,
    onChange,
    min,
    max,
    disabled,
    emptyLabel,
}: DayFieldProps) => (
    <div className="flex gap-2">
        <DatePicker
            id={id}
            disabled={disabled}
            value={value ? parseISO(value) : undefined}
            min={min ? parseISO(min) : undefined}
            max={max ? parseISO(max) : undefined}
            placeholder={emptyLabel}
            onChange={(date) => {
                if (date) onChange(format(date, 'yyyy-MM-dd'))
            }}
        />
        {emptyLabel && value && (
            <Button type="button" variant="ghost" onClick={() => onChange('')}>
                Clear
            </Button>
        )}
    </div>
)

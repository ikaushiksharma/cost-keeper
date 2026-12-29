import { format } from 'date-fns'
import { CalendarIcon } from 'lucide-react'
import type { SelectSingleEventHandler } from 'react-day-picker'

import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'

type DatePickerProps = {
    id?: string
    value?: Date
    onChange?: SelectSingleEventHandler
    disabled?: boolean
    min?: Date
    max?: Date
    placeholder?: string
}

export const DatePicker = ({
    id,
    value,
    onChange,
    disabled,
    min,
    max,
    placeholder = 'Pick a date',
}: DatePickerProps) => {
    return (
        <Popover modal={true}>
            <PopoverTrigger asChild>
                <Button
                    id={id}
                    type="button"
                    disabled={disabled}
                    variant="outline"
                    className={cn(
                        'w-full justify-start text-left font-normal',
                        !value && 'text-muted-foreground'
                    )}
                >
                    <CalendarIcon className="size-4 mr-2" />
                    {value ? (
                        format(value, 'd MMM yyyy')
                    ) : (
                        <span>{placeholder}</span>
                    )}
                </Button>
            </PopoverTrigger>

            <PopoverContent aria-label="Pick a date">
                <Calendar
                    mode="single"
                    selected={value}
                    onSelect={onChange}
                    disabled={[
                        ...(min ? [{ before: min }] : []),
                        ...(max ? [{ after: max }] : []),
                    ]}
                    defaultMonth={value}
                    initialFocus
                />
            </PopoverContent>
        </Popover>
    )
}

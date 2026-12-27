import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'

type TableHeadSelectProps = {
    columnIndex: number
    selectedColumns: Record<string, string | null>
    onChange: (columnIndex: number, value: string | null) => void
}

import { fields as options } from '@/lib/csv-import'

export const TableHeadSelect = ({
    columnIndex,
    selectedColumns,
    onChange,
}: TableHeadSelectProps) => {
    const currentSelection = selectedColumns[`column_${columnIndex}`]

    return (
        <Select
            value={currentSelection || ''}
            onValueChange={(value) => onChange(columnIndex, value)}
        >
            <SelectTrigger
                aria-label={`Map column ${columnIndex + 1}`}
                className={cn(
                    'focus:ring-offset-0 focus:ring-transparent outline-none border-none bg-transparent capitalize',
                    currentSelection && 'text-brand'
                )}
            >
                <SelectValue placeholder="Skip" />
            </SelectTrigger>

            <SelectContent>
                <SelectItem value="skip">Skip</SelectItem>
                {options.map((option) => {
                    const disabled =
                        Object.values(selectedColumns).includes(option) &&
                        selectedColumns[`column_${columnIndex}`] !== option

                    return (
                        <SelectItem
                            key={option}
                            value={option}
                            disabled={disabled}
                            className="capitalize"
                        >
                            {option}
                        </SelectItem>
                    )
                })}
            </SelectContent>
        </Select>
    )
}

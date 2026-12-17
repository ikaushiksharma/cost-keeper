import { format, parseISO } from 'date-fns'
import type {
    NameType,
    Payload,
    ValueType,
} from 'recharts/types/component/DefaultTooltipContent'

import { formatCurrency } from '@/lib/utils'

type CustomTooltipProps = {
    active?: boolean
    payload?: Payload<ValueType, NameType>[]
    cumulative: boolean
}

export const CustomTooltip = ({
    active,
    payload,
    cumulative,
}: CustomTooltipProps) => {
    const date = payload?.[0]?.payload?.date
    if (!active || !date) return null

    return (
        <div className="space-y-1 rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
            <p className="text-muted-foreground">
                {format(parseISO(date), 'd MMM yyyy')}
            </p>
            {payload?.map(({ dataKey, value }) => (
                <div
                    key={String(dataKey)}
                    className="flex items-center justify-between gap-3"
                >
                    {cumulative
                        ? 'Spent to date'
                        : dataKey === 'income'
                          ? 'Income'
                          : 'Expenses'}
                    <span className="font-mono font-medium">
                        {formatCurrency(Number(value))}
                    </span>
                </div>
            ))}
        </div>
    )
}

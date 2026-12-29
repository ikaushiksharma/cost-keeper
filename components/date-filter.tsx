'use client'

import { format, startOfMonth } from 'date-fns'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

import { DateRangePicker } from '@/components/ui/date-range-picker'

export const DateFilter = () => {
    const pathname = usePathname()
    const router = useRouter()
    const searchParams = useSearchParams()

    const from = searchParams.get('from') || ''
    const to = searchParams.get('to') || ''

    const defaultTo = new Date()
    const defaultFrom = startOfMonth(defaultTo)

    const handleUpdate = ({
        range,
    }: {
        range: { from: Date; to: Date | undefined }
    }) => {
        // Keep the other filters on the page as they are.
        const query = new URLSearchParams(searchParams)
        query.set('from', format(range.from || defaultFrom, 'yyyy-MM-dd'))
        query.set('to', format(range.to || defaultTo, 'yyyy-MM-dd'))
        router.push(`${pathname}?${query}`)
    }

    return (
        <DateRangePicker
            initialDateFrom={from ? new Date(from) : defaultFrom}
            initialDateTo={to ? new Date(to) : defaultTo}
            onUpdate={handleUpdate}
            align="start"
        />
    )
}

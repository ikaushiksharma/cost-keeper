import { useQuery } from '@tanstack/react-query'

import { client } from '@/lib/hono'
import type { report } from '@/lib/reports'

export type Report = ReturnType<typeof report>
export type Period = Report['current']

export const useReport = (query: {
    month?: string
    annual: '0' | '1'
    accountId: string
}) =>
    useQuery({
        queryKey: ['summary', 'reports', query],
        // Keep the last report on screen while the next one loads.
        placeholderData: (previous) => previous,
        queryFn: async () => {
            const response = await client.api.reports.$get({ query })
            if (!response.ok) throw Error('Report unavailable')
            return (await response.json()).data
        },
    })

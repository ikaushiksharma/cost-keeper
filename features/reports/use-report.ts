import { useQuery } from '@tanstack/react-query'
import type { InferResponseType } from 'hono'

import { useAnswerNow } from '@/features/offline/use-answer-now'
import { client } from '@/lib/hono'
import type { report } from '@/lib/reports'

export type Report = ReturnType<typeof report>
export type Period = Report['current']

type Answer = InferResponseType<typeof client.api.reports.$get, 200>

export function useReport(query: {
    month?: string
    annual: '0' | '1'
    accountId: string
}) {
    const answerNow = useAnswerNow()
    return useQuery({
        queryKey: ['summary', 'reports', query],
        // Keep the last report on screen while the next one loads.
        placeholderData: (previous) => previous,
        initialData: () => answerNow<Answer>('/reports', query)?.data,
        queryFn: async () => {
            const response = await client.api.reports.$get({ query })
            if (!response.ok) throw Error('Report unavailable')
            return (await response.json()).data
        },
    })
}

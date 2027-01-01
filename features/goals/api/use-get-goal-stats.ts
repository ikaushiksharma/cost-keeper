import type { InferResponseType } from 'hono'
import { useQuery } from '@tanstack/react-query'

import { useAnswerNow } from '@/features/offline/use-answer-now'
import { client } from '@/lib/hono'

type Answer = InferResponseType<typeof client.api.goals.stats.$get, 200>
import { convertAmountFromMilliunits } from '@/lib/utils'

const toStat = (row: Answer['data'][number]) => ({
    ...row,
    total: convertAmountFromMilliunits(row.total),
})

// Monthly contribution totals per goal; one goal when `goalId` is given.
export const useGetGoalStats = (goalId?: string) => {
    const answerNow = useAnswerNow()
    const filter = goalId ? { goalId } : {}
    return useQuery({
        queryKey: ['goal-stats', { goalId }],
        initialData: () =>
            answerNow<Answer>('/goals/stats', filter)?.data.map(toStat),
        queryFn: async () => {
            const response = await client.api.goals.stats.$get({
                query: filter,
            })
            if (!response.ok) throw new Error('Failed to fetch goal stats.')
            const { data } = await response.json()
            return data.map(toStat)
        },
    })
}

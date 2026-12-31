import type { InferResponseType } from 'hono'
import { useQuery } from '@tanstack/react-query'

import { useAnswerNow } from '@/features/offline/use-answer-now'
import { client } from '@/lib/hono'

type Answer = InferResponseType<typeof client.api.goals.$get, 200>
import { toGoal } from './shared'

export type GoalStatusFilter = 'active' | 'paused' | 'archived' | 'all'

export const useGetGoals = (status: GoalStatusFilter = 'active') => {
    const answerNow = useAnswerNow()
    return useQuery({
        queryKey: ['goals', { status }],
        initialData: () =>
            answerNow<Answer>('/goals', { status })?.data.map(toGoal),
        queryFn: async () => {
            const response = await client.api.goals.$get({ query: { status } })
            if (!response.ok) throw new Error('Failed to fetch goals.')
            const { data } = await response.json()
            return data.map(toGoal)
        },
    })
}

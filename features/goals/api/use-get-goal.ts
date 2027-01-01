import type { InferResponseType } from 'hono'
import { useQuery } from '@tanstack/react-query'

import { useAnswerNow } from '@/features/offline/use-answer-now'
import { client } from '@/lib/hono'

type Answer = InferResponseType<(typeof client.api.goals)[':id']['$get'], 200>
import { toGoal } from './shared'

export const useGetGoal = (id?: string) => {
    const answerNow = useAnswerNow()
    return useQuery({
        enabled: !!id,
        queryKey: ['goal', { id }],
        initialData: () => {
            const answer = id && answerNow<Answer>(`/goals/${id}`)
            return answer ? toGoal(answer.data) : undefined
        },
        queryFn: async () => {
            const response = await client.api.goals[':id'].$get({
                param: { id: id as string },
            })
            if (!response.ok) throw new Error('Failed to fetch goal.')
            const { data } = await response.json()
            return toGoal(data)
        },
    })
}

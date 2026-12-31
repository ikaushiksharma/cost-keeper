import type { InferResponseType } from 'hono'
import { useQuery } from '@tanstack/react-query'

import { useAnswerNow } from '@/features/offline/use-answer-now'
import { client } from '@/lib/hono'

type Answer = InferResponseType<typeof client.api.settings.$get, 200>

export const useGetSettings = () => {
    const answerNow = useAnswerNow()
    const query = useQuery({
        queryKey: ['settings'],
        initialData: () => answerNow<Answer>('/settings')?.data,
        queryFn: async () => {
            const response = await client.api.settings.$get()

            if (!response.ok) throw new Error('Failed to fetch settings.')

            const { data } = await response.json()

            return data
        },
    })

    return query
}

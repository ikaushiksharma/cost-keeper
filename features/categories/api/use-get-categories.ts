import type { InferResponseType } from 'hono'
import { useQuery } from '@tanstack/react-query'

import { useAnswerNow } from '@/features/offline/use-answer-now'
import { client } from '@/lib/hono'

type Answer = InferResponseType<typeof client.api.categories.$get, 200>

export const useGetCategories = () => {
    const answerNow = useAnswerNow()
    const query = useQuery({
        queryKey: ['categories'],
        initialData: () => answerNow<Answer>('/categories')?.data,
        queryFn: async () => {
            const response = await client.api.categories.$get()

            if (!response.ok) throw new Error('Failed to fetch categories.')

            const { data } = await response.json()

            return data
        },
    })

    return query
}

import type { InferResponseType } from 'hono'
import { useQuery } from '@tanstack/react-query'

import { useAnswerNow } from '@/features/offline/use-answer-now'
import { client } from '@/lib/hono'

type Answer = InferResponseType<
    (typeof client.api.categories)[':id']['$get'],
    200
>

export const useGetCategory = (id?: string) => {
    const answerNow = useAnswerNow()
    const query = useQuery({
        enabled: !!id,
        queryKey: ['category', { id }],
        initialData: () =>
            id ? answerNow<Answer>(`/categories/${id}`)?.data : undefined,
        queryFn: async () => {
            const response = await client.api.categories[':id'].$get({
                param: { id },
            })

            if (!response.ok) throw new Error('Failed to fetch category.')

            const { data } = await response.json()

            return data
        },
    })

    return query
}

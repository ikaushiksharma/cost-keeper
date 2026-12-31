import type { InferResponseType } from 'hono'
import { useQuery } from '@tanstack/react-query'

import { useAnswerNow } from '@/features/offline/use-answer-now'
import { client } from '@/lib/hono'

type Answer = InferResponseType<
    (typeof client.api.accounts)[':id']['$get'],
    200
>

export const useGetAccount = (id?: string) => {
    const answerNow = useAnswerNow()
    const query = useQuery({
        enabled: !!id,
        queryKey: ['account', { id }],
        initialData: () =>
            id ? answerNow<Answer>(`/accounts/${id}`)?.data : undefined,
        queryFn: async () => {
            const response = await client.api.accounts[':id'].$get({
                param: { id },
            })

            if (!response.ok) throw new Error('Failed to fetch account.')

            const { data } = await response.json()

            return data
        },
    })

    return query
}

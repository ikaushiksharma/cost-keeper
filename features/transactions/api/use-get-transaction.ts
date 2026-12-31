import type { InferResponseType } from 'hono'
import { useQuery } from '@tanstack/react-query'

import { useAnswerNow } from '@/features/offline/use-answer-now'
import { client } from '@/lib/hono'

type Answer = InferResponseType<
    (typeof client.api.transactions)[':id']['$get'],
    200
>
import { convertAmountFromMilliunits } from '@/lib/utils'

const toTransaction = (data: Answer['data']) => ({
    ...data,
    amount: convertAmountFromMilliunits(data.amount),
})

export const useGetTransaction = (id?: string) => {
    const answerNow = useAnswerNow()
    const query = useQuery({
        enabled: !!id,
        queryKey: ['transaction', { id }],
        initialData: () => {
            const answer = id && answerNow<Answer>(`/transactions/${id}`)
            return answer ? toTransaction(answer.data) : undefined
        },
        queryFn: async () => {
            const response = await client.api.transactions[':id'].$get({
                param: { id },
            })

            if (!response.ok) throw new Error('Failed to fetch transaction.')

            const { data } = await response.json()

            return toTransaction(data)
        },
    })

    return query
}

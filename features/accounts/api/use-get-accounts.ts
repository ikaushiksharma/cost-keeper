import type { InferResponseType } from 'hono'
import { useQuery } from '@tanstack/react-query'

import { useAnswerNow } from '@/features/offline/use-answer-now'
import { client } from '@/lib/hono'

type Answer = InferResponseType<typeof client.api.accounts.$get, 200>

async function fetchAccounts() {
    const response = await client.api.accounts.$get()

    if (!response.ok) throw new Error('Failed to fetch accounts.')

    const { data } = await response.json()

    return data
}
export const useGetAccounts = (all = false) => {
    const answerNow = useAnswerNow()
    const query = useQuery({
        queryKey: all ? ['transactions', 'balances'] : ['accounts'],
        select: (data: Awaited<ReturnType<typeof fetchAccounts>>) =>
            all ? data : data.filter((a) => !a.archived),
        initialData: () => answerNow<Answer>('/accounts')?.data,
        queryFn: fetchAccounts,
    })

    return query
}

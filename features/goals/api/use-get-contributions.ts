import type { InferResponseType } from 'hono'
import { useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'

import { useAnswerNow } from '@/features/offline/use-answer-now'
import { client } from '@/lib/hono'

type Answer = InferResponseType<
    (typeof client.api.goals)[':id']['contributions']['$get'],
    200
>
import { convertAmountFromMilliunits } from '@/lib/utils'

const toContribution = (row: Answer['data'][number]) => ({
    ...row,
    // Positive ledger entries reverse progress.
    amount: -convertAmountFromMilliunits(row.amount),
})

export const useGetContributions = (
    goalId: string | undefined,
    range?: { startsOn: Date; endsOn: Date }
) => {
    const from = range ? format(range.startsOn, 'yyyy-MM-dd') : undefined
    const to = range ? format(range.endsOn, 'yyyy-MM-dd') : undefined

    const answerNow = useAnswerNow()
    return useQuery({
        enabled: !!goalId,
        queryKey: ['goal-contributions', { goalId, from, to }],
        initialData: () =>
            goalId
                ? answerNow<Answer>(`/goals/${goalId}/contributions`, {
                      from,
                      to,
                  })?.data.map(toContribution)
                : undefined,
        queryFn: async () => {
            const response = await client.api.goals[':id'].contributions.$get({
                param: { id: goalId as string },
                query: { from, to },
            })
            if (!response.ok) throw new Error('Failed to fetch contributions.')
            const { data } = await response.json()
            return data.map(toContribution)
        },
    })
}

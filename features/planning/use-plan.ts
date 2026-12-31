import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType, InferResponseType } from 'hono'
import { toast } from 'sonner'

import { ensureOk } from '@/lib/api-error'
import { useAnswerNow } from '@/features/offline/use-answer-now'
import { client } from '@/lib/hono'

type Answer = InferResponseType<typeof client.api.planning.$get, 200>

export function usePlan(
    query: InferRequestType<typeof client.api.planning.$get>['query'] = {},
    enabled = true
) {
    const answerNow = useAnswerNow()
    return useQuery({
        queryKey: ['summary', 'plan', query],
        enabled,
        refetchInterval: 300000,
        initialData: () =>
            enabled ? answerNow<Answer>('/planning', query)?.data : undefined,
        queryFn: async () => {
            const response = await client.api.planning.$get({ query })
            if (!response.ok) throw Error('Plan unavailable')
            return (await response.json()).data
        },
    })
}

export type Plan = NonNullable<ReturnType<typeof usePlan>['data']>
export type PlanRule = Plan['rules'][number]['rule']

export function useSavePlan() {
    const cache = useQueryClient()
    return useMutation({
        mutationFn: async (
            json: InferRequestType<typeof client.api.planning.$post>['json']
        ) => {
            const response = await client.api.planning.$post({ json })
            await ensureOk(
                response,
                'Could not update the plan. Check your inputs.'
            )
        },
        onSettled: () =>
            Promise.all(
                ['summary', 'transactions'].map((key) =>
                    cache.invalidateQueries({ queryKey: [key] })
                )
            ),
        onError: (error) => toast.error(error.message),
    })
}

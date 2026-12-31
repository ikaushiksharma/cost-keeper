import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferResponseType } from 'hono'
import { toast } from 'sonner'

import { ensureOk } from '@/lib/api-error'
import type { Rule } from '@/lib/automation'
import { useAnswerNow } from '@/features/offline/use-answer-now'
import { client } from '@/lib/hono'

const queryKey = ['merchant-rules']

type Rules = InferResponseType<typeof client.api.automation.rules.$get, 200>

export function useRules() {
    const answerNow = useAnswerNow()
    return useQuery({
        queryKey,
        initialData: () => answerNow<Rules>('/automation/rules')?.data,
        queryFn: async () => {
            const response = await client.api.automation.rules.$get()
            if (!response.ok) throw Error('Rules unavailable.')
            return (await response.json()).data
        },
    })
}

export function useSaveRule() {
    const cache = useQueryClient()
    return useMutation({
        mutationFn: async (json: Rule) => {
            const response = await client.api.automation.rules.$post({ json })
            await ensureOk(response, 'Could not save this rule.')
        },
        onSuccess: () => cache.invalidateQueries({ queryKey }),
    })
}

export function useRemoveRule() {
    const cache = useQueryClient()
    return useMutation({
        mutationFn: async (id: string) => {
            const response = await client.api.automation.remove.$post({
                json: { id },
            })
            await ensureOk(response, 'Could not remove this rule.')
        },
        onSuccess: () => cache.invalidateQueries({ queryKey }),
        onError: (error) => toast.error(error.message),
    })
}

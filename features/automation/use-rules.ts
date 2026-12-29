import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { ensureOk } from '@/lib/api-error'
import type { Rule } from '@/lib/automation'
import { client } from '@/lib/hono'

const queryKey = ['merchant-rules']

export const useRules = () =>
    useQuery({
        queryKey,
        queryFn: async () => {
            const response = await client.api.automation.rules.$get()
            if (!response.ok) throw Error('Rules unavailable.')
            return (await response.json()).data
        },
    })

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

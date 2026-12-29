import { ensureOk } from '@/lib/api-error'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType, InferResponseType } from 'hono'
import { toast } from 'sonner'

import { client } from '@/lib/hono'

type ResponseType = InferResponseType<
    (typeof client.api.transactions)['bulk-create']['$post']
>
type RequestType = InferRequestType<
    (typeof client.api.transactions)['bulk-create']['$post']
>['json']

export const useBulkCreateTransactions = () => {
    const queryClient = useQueryClient()

    const mutation = useMutation<ResponseType, Error, RequestType>({
        mutationFn: async (json) => {
            const response = await client.api.transactions['bulk-create'].$post(
                {
                    json,
                }
            )
            await ensureOk(response, 'Failed to create transaction(s).')
            return await response.json()
        },
        onSuccess: (_, rows) => {
            toast.success(
                `Imported ${rows.length} transaction${rows.length === 1 ? '' : 's'}.`
            )
            queryClient.invalidateQueries({ queryKey: ['transactions'] })
            queryClient.invalidateQueries({ queryKey: ['summary'] })
            queryClient.invalidateQueries({ queryKey: ['goals'] })
            queryClient.invalidateQueries({ queryKey: ['goal'] })
            queryClient.invalidateQueries({ queryKey: ['goal-contributions'] })
            queryClient.invalidateQueries({ queryKey: ['goal-stats'] })
        },
    })

    return mutation
}

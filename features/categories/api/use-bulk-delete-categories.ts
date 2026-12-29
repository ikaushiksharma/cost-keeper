import { ensureOk } from '@/lib/api-error'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType, InferResponseType } from 'hono'
import { toast } from 'sonner'

import { client } from '@/lib/hono'

type ResponseType = InferResponseType<
    (typeof client.api.categories)['bulk-delete']['$post']
>
type RequestType = InferRequestType<
    (typeof client.api.categories)['bulk-delete']['$post']
>['json']

export const useBulkDeleteCategories = () => {
    const queryClient = useQueryClient()

    const mutation = useMutation<ResponseType, Error, RequestType>({
        mutationFn: async (json) => {
            const response = await client.api.categories['bulk-delete'].$post({
                json,
            })
            await ensureOk(response, 'Failed to delete categories.')
            return await response.json()
        },
        onSuccess: () => {
            toast.success('Categories deleted.')
            queryClient.invalidateQueries({ queryKey: ['categories'] })
            queryClient.invalidateQueries({ queryKey: ['summary'] })
        },
        onError: (error) => {
            toast.error(error.message)
        },
    })

    return mutation
}

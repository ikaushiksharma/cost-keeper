import { ensureOk } from '@/lib/api-error'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType, InferResponseType } from 'hono'
import { toast } from 'sonner'

import { client } from '@/lib/hono'

type ResponseType = InferResponseType<
    (typeof client.api.accounts)[':id']['$patch']
>
type RequestType = InferRequestType<
    (typeof client.api.accounts)[':id']['$patch']
>['json']

export const useEditAccount = (id?: string) => {
    const queryClient = useQueryClient()

    const mutation = useMutation<ResponseType, Error, RequestType>({
        mutationFn: async (json) => {
            const response = await client.api.accounts[':id'].$patch({
                json,
                param: { id },
            })

            await ensureOk(response, 'Failed to edit account.')
            return await response.json()
        },
        onSuccess: () => {
            toast.success('Account updated.')
            queryClient.invalidateQueries({ queryKey: ['account', { id }] })
            queryClient.invalidateQueries({ queryKey: ['accounts'] })
            queryClient.invalidateQueries({ queryKey: ['transactions'] })
            queryClient.invalidateQueries({ queryKey: ['summary'] })
        },
        onError: (error) => {
            toast.error(error.message)
        },
    })

    return mutation
}

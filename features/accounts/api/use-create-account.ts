import { ensureOk } from '@/lib/api-error'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType, InferResponseType } from 'hono'
import { toast } from 'sonner'

import { client } from '@/lib/hono'

type ResponseType = InferResponseType<typeof client.api.accounts.$post>
type RequestType = InferRequestType<typeof client.api.accounts.$post>['json']

export const useCreateAccount = () => {
    const queryClient = useQueryClient()

    const mutation = useMutation<ResponseType, Error, RequestType>({
        mutationFn: async (json) => {
            const response = await client.api.accounts.$post({ json })
            await ensureOk(response, 'Failed to create account.')
            return await response.json()
        },
        onSuccess: () => {
            toast.success('Account created.')
            queryClient.invalidateQueries({ queryKey: ['accounts'] })
            queryClient.invalidateQueries({
                queryKey: ['transactions', 'balances'],
            })
        },
        onError: (error) => {
            toast.error(error.message)
        },
    })

    return mutation
}

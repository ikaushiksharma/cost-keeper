import { ensureOk } from '@/lib/api-error'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType, InferResponseType } from 'hono'
import { toast } from 'sonner'

import { client } from '@/lib/hono'

type ResponseType = InferResponseType<
    (typeof client.api.transactions)['quick-entry']['$post']
>
type RequestType = InferRequestType<
    (typeof client.api.transactions)['quick-entry']['$post']
>['json']

export const useQuickEntry = () => {
    const queryClient = useQueryClient()

    const mutation = useMutation<ResponseType, Error, RequestType>({
        mutationFn: async (json) => {
            const response = await client.api.transactions['quick-entry'].$post(
                { json }
            )

            await ensureOk(response, 'Failed to create transaction.')
            return await response.json()
        },
        onSuccess: (data) => {
            if ('preview' in data) return
            if ('parsed' in data && data.parsed) {
                const amount = Math.abs(data.parsed.amount / 1000)
                const isExpense = data.parsed.amount < 0
                toast.success(
                    `${isExpense ? 'Expense' : 'Income'} of Rs ${amount.toFixed(2)} added to ${data.parsed.accountName}`,
                    {
                        duration: 10000,
                        action: {
                            label: 'Undo',
                            onClick: async () => {
                                try {
                                    const response =
                                        await client.api.transactions[
                                            ':id'
                                        ].$delete({
                                            param: { id: data.data.id },
                                        })
                                    await ensureOk(
                                        response,
                                        'Could not undo this entry.'
                                    )
                                    await queryClient.invalidateQueries({
                                        queryKey: ['transactions'],
                                    })
                                    await queryClient.invalidateQueries({
                                        queryKey: ['summary'],
                                    })
                                    toast.success('Entry undone.')
                                } catch {
                                    toast.error(
                                        'Could not undo this entry. Check your recent transactions.'
                                    )
                                }
                            },
                        },
                    }
                )
            } else {
                toast.success('Transaction created.')
            }
            queryClient.invalidateQueries({ queryKey: ['transactions'] })
            queryClient.invalidateQueries({ queryKey: ['summary'] })
            queryClient.invalidateQueries({ queryKey: ['goals'] })
            queryClient.invalidateQueries({ queryKey: ['goal'] })
            queryClient.invalidateQueries({ queryKey: ['goal-contributions'] })
            queryClient.invalidateQueries({ queryKey: ['goal-stats'] })
        },
        onError: (error) => {
            toast.error(error.message || 'Failed to create transaction.')
        },
    })

    return mutation
}

import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType } from 'hono'
import { toast } from 'sonner'
import { ensureOk } from '@/lib/api-error'
import { client } from '@/lib/hono'

const copy = client.api.transactions['copy-income'].$post

export function useCopyIncome() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: async (json: InferRequestType<typeof copy>['json']) => {
            const response = await copy({ json })
            await ensureOk(response, 'Could not copy income.')
            const result = await response.json()
            if (!('created' in result))
                throw new Error('Unexpected income response.')
            return result
        },
        onSuccess: ({ created }) => {
            if (created)
                toast.success(
                    `Copied ${created} income ${created === 1 ? 'entry' : 'entries'}.`
                )
            else toast.info('No new income to copy.')
            for (const key of ['summary', 'transactions', 'last-month-income'])
                queryClient.invalidateQueries({ queryKey: [key] })
        },
        onError: (error) => toast.error(error.message),
    })
}

import { ensureOk } from '@/lib/api-error'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType, InferResponseType } from 'hono'
import { toast } from 'sonner'

import { getState } from '@/features/offline/store'
import { client } from '@/lib/hono'
import { readSettings } from '@/lib/local/accounts'
import { plainEntry } from '@/lib/plain-entry'
import { money } from '@/lib/utils'

type ResponseType = InferResponseType<
    (typeof client.api.transactions)['quick-entry']['$post']
>
type RequestType = InferRequestType<
    (typeof client.api.transactions)['quick-entry']['$post']
>['json']

// Reads a simple entry without the internet or the AI, to look over before it is
// saved.
function readHere(message: string) {
    const { book } = getState()
    if (!book) return null
    const entry = plainEntry(message, {
        accounts: book.accounts.filter((a) => !a.archived),
        categories: book.categories,
        rules: book.merchantRules,
        ...readSettings(book),
    })
    return entry && { preview: [entry] }
}

export const useQuickEntry = () => {
    const queryClient = useQueryClient()
    const refresh = () =>
        Promise.all(
            [
                'transactions',
                'accounts',
                'summary',
                'goals',
                'goal',
                'goal-contributions',
                'goal-stats',
            ].map((key) => queryClient.invalidateQueries({ queryKey: [key] }))
        )

    const mutation = useMutation<ResponseType, Error, RequestType>({
        mutationFn: async (json) => {
            const { book, syncError } = getState()
            if (book && (!navigator.onLine || syncError)) {
                const entry = readHere(json.message)
                if (!entry) throw Error('Include an amount, such as Chai 40.')
                return entry
            }
            const response = await client.api.transactions['quick-entry'].$post(
                { json }
            )

            // The AI couldn't read it, and nothing was saved.
            if (response.status === 422) {
                const entry = readHere(json.message)
                if (entry) return entry
            }
            await ensureOk(response, 'Failed to create transaction.')
            return await response.json()
        },
        onSuccess: (data) => {
            if ('preview' in data) return
            if ('parsed' in data && data.parsed) {
                const isExpense = data.parsed.amount < 0
                toast.success(
                    `${isExpense ? 'Expense' : 'Income'} of ${money(Math.abs(data.parsed.amount))} added to ${data.parsed.accountName}`,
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
                                    await refresh()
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
            return refresh()
        },
        onError: (error) => {
            toast.error(error.message || 'Failed to create transaction.')
        },
    })

    return mutation
}

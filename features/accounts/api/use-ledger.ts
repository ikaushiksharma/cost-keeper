import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { InferRequestType, InferResponseType } from 'hono'

import { ensureOk } from '@/lib/api-error'
import { useAnswerNow } from '@/features/offline/use-answer-now'
import { client } from '@/lib/hono'

export type LedgerAction = InferRequestType<
    typeof client.api.ledger.$post
>['json']

// Transfers, adjustments, refunds and reimbursements.
export function useLedgerAction() {
    const cache = useQueryClient()
    return useMutation({
        mutationFn: async (json: LedgerAction) => {
            const response = await client.api.ledger.$post({ json })
            await ensureOk(response, 'Check the amount, date and accounts.')
        },
        onSuccess: () =>
            Promise.all(
                ['transactions', 'accounts', 'summary', 'transaction'].map(
                    (key) => cache.invalidateQueries({ queryKey: [key] })
                )
            ),
    })
}

type Claims = InferResponseType<typeof client.api.ledger.$get, 200>

export function useReimbursements() {
    const answerNow = useAnswerNow()
    return useQuery({
        queryKey: ['transactions', 'claims'],
        initialData: () => answerNow<Claims>('/ledger')?.data,
        queryFn: async () => {
            const response = await client.api.ledger.$get()
            if (!response.ok) throw Error('Reimbursements unavailable')
            return (await response.json()).data
        },
    })
}

export type Reimbursement = NonNullable<
    ReturnType<typeof useReimbursements>['data']
>[number]

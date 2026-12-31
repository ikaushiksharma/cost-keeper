import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query'
import { useSearchParams } from 'next/navigation'
import type { InferRequestType, InferResponseType } from 'hono'

import { useAnswerNow } from '@/features/offline/use-answer-now'
import { client } from '@/lib/hono'

export type Filters = InferRequestType<
    typeof client.api.transactions.$get
>['query']
type Page = InferResponseType<typeof client.api.transactions.$get, 200>

const pageQuery = (filters: Filters, offset: number, limit = 40) => ({
    ...filters,
    limit: String(limit),
    offset: String(offset),
})

export async function ledgerPage(
    filters: Filters,
    offset: number,
    limit?: number
) {
    const response = await client.api.transactions.$get({
        query: pageQuery(filters, offset, limit),
    })
    if (!response.ok) throw Error('Failed to fetch transactions.')
    return response.json()
}
export const useGetTransactions = (filters: Filters = {}) => {
    const params = useSearchParams()
    const answerNow = useAnswerNow()
    const scope = {
        from: params.get('from') || '',
        to: params.get('to') || '',
        accountId: params.get('accountId') || '',
        ...filters,
    }
    const queryKey = ['transactions', scope] as const
    const query = useInfiniteQuery({
        queryKey,
        initialPageParam: 0,
        initialData: () => {
            const page = answerNow<Page>('/transactions', pageQuery(scope, 0))
            return page && { pages: [page], pageParams: [0] }
        },
        queryFn: ({ pageParam }) => ledgerPage(scope, pageParam),
        // Changing a filter keeps the current rows up until the new ones land.
        placeholderData: keepPreviousData,
        getNextPageParam: (last) => last.nextOffset,
    })
    return { ...query, scope, queryKey }
}

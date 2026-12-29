import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query'
import { useSearchParams } from 'next/navigation'
import { client } from '@/lib/hono'
import type { InferRequestType } from 'hono'

export type Filters = InferRequestType<
    typeof client.api.transactions.$get
>['query']
export async function ledgerPage(filters: Filters, offset: number, limit = 40) {
    const response = await client.api.transactions.$get({
        query: { ...filters, limit: String(limit), offset: String(offset) },
    })
    if (!response.ok) throw Error('Failed to fetch transactions.')
    return response.json()
}
export const useGetTransactions = (filters: Filters = {}) => {
    const params = useSearchParams()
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
        queryFn: ({ pageParam }) => ledgerPage(scope, pageParam),
        // Changing a filter keeps the current rows up until the new ones land.
        placeholderData: keepPreviousData,
        getNextPageParam: (last) => last.nextOffset,
    })
    return { ...query, scope, queryKey }
}

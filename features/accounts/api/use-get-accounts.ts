import { useQuery } from '@tanstack/react-query'

import { client } from '@/lib/hono'

async function fetchAccounts() {
    const response = await client.api.accounts.$get()

    if (!response.ok) throw new Error('Failed to fetch accounts.')

    const { data } = await response.json()

    return data
}
export const useGetAccounts = (all = false) => {
    const query = useQuery({
        queryKey: all ? ['transactions', 'balances'] : ['accounts'],
        select: (data: Awaited<ReturnType<typeof fetchAccounts>>) =>
            all ? data : data.filter((a) => !a.archived),
        queryFn: fetchAccounts,
    })

    return query
}

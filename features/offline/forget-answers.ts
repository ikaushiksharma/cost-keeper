import type { QueryClient } from '@tanstack/react-query'

// Empties every answer when someone else signs in, so nobody sees what the last
// person had on the screen. A plain reset would bring back the data that queries
// started from, which is that person's.
export function forgetAnswers(queryClient: QueryClient) {
    queryClient.removeQueries({ type: 'inactive' })
    for (const query of queryClient.getQueryCache().getAll()) {
        query.destroy()
        query.setState({
            data: undefined,
            dataUpdatedAt: 0,
            error: null,
            fetchStatus: 'idle',
            isInvalidated: false,
            status: 'pending',
        })
    }
    return queryClient.refetchQueries({ type: 'active' })
}

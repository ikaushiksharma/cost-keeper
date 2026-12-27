import { Button } from '@/components/ui/button'

type Query = {
    refetch: () => Promise<unknown>
    isFetching: boolean
    isPaused: boolean
    data: unknown
    isFetchNextPageError?: boolean
    fetchNextPage?: () => Promise<unknown>
}

export function LoadError({ query, label }: { query: Query; label: string }) {
    return (
        <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-card p-4 text-sm"
        >
            <p>
                {query.isPaused ? 'You’re offline.' : `Couldn’t load ${label}.`}
                {query.data !== undefined && ' Showing previously loaded data.'}
            </p>
            <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={query.isFetching}
                onClick={() =>
                    query.isFetchNextPageError && query.fetchNextPage
                        ? query.fetchNextPage()
                        : query.refetch()
                }
            >
                {query.isFetching ? 'Retrying…' : 'Retry'}
            </Button>
        </div>
    )
}

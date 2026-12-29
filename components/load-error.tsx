'use client'

import { Button } from '@/components/ui/button'
import { useOnline } from '@/features/offline/use-online'

type Query = {
    refetch: () => Promise<unknown>
    isFetching: boolean
    data: unknown
    isFetchNextPageError?: boolean
    fetchNextPage?: () => Promise<unknown>
}

export function LoadError({ query, label }: { query: Query; label: string }) {
    const online = useOnline()
    return (
        <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-card p-4 text-sm"
        >
            <p>
                {online
                    ? `Couldn’t load ${label}.`
                    : 'You’re offline, and this isn’t on your device yet.'}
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

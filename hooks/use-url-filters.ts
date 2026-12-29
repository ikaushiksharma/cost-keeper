import { useSearchParams } from 'next/navigation'

// Filters kept in the address bar, so opening a row and pressing Back, or
// sharing a link, brings the same view back. Next syncs replaceState with
// useSearchParams without a server round trip.
export function useUrlFilters<K extends string>(keys: readonly K[]) {
    const params = useSearchParams()
    const filters = Object.fromEntries(
        keys.map((key) => [key, params.get(key) ?? ''])
    ) as Record<K, string>

    const setFilters = (changes: Partial<Record<K, string>>) => {
        const next = new URLSearchParams(window.location.search)
        for (const [key, value] of Object.entries<string | undefined>(changes))
            if (value) next.set(key, value)
            else next.delete(key)
        const query = next.toString()
        window.history.replaceState(
            null,
            '',
            query ? `?${query}` : window.location.pathname
        )
    }

    return [filters, setFilters] as const
}

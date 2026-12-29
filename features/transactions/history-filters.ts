import { useUrlFilters } from '@/hooks/use-url-filters'

export const FILTER_KEYS = [
    'q',
    'kind',
    'sort',
    'min',
    'max',
    'categories',
    'accounts',
    'source',
    'home',
] as const

export const useHistoryFilters = () => useUrlFilters(FILTER_KEYS)

export type HistoryFilters = ReturnType<typeof useHistoryFilters>[0]
export type SetHistoryFilters = ReturnType<typeof useHistoryFilters>[1]

export const NO_FILTERS = Object.fromEntries(
    FILTER_KEYS.map((key) => [key, ''])
) as HistoryFilters

// Several ids share one parameter, separated by commas.
export const idList = (value: string) => value.split(',').filter(Boolean)

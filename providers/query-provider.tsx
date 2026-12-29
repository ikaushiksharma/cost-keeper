'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type PropsWithChildren, useEffect } from 'react'

import { getState, subscribe } from '@/features/offline/store'

function makeQueryClient() {
    return new QueryClient({
        defaultOptions: {
            queries: {
                staleTime: 60 * 1000,
                // Answers come from this device, with or without internet.
                networkMode: 'always',
            },
            mutations: { networkMode: 'always' },
        },
    })
}

let browserQueryClient: QueryClient | undefined

function getQueryClient() {
    if (typeof window === 'undefined') {
        return makeQueryClient()
    } else {
        if (!browserQueryClient) browserQueryClient = makeQueryClient()
        return browserQueryClient
    }
}

// Screens work everything out again whenever the data on this device changes,
// from here, another tab or a sync.
function useFreshAnswers(queryClient: QueryClient) {
    useEffect(() => {
        let { book, person } = getState()
        return subscribe(() => {
            const next = getState()
            const wasSomeoneElse = person && person.id !== next.person?.id
            person = next.person
            // Nobody sees what the last person had on the screen.
            if (wasSomeoneElse) void queryClient.resetQueries()
            if (next.book === book) return
            book = next.book
            void queryClient.invalidateQueries({
                predicate: ({ queryKey }) => queryKey[0] !== 'telegram-status',
            })
        })
    }, [queryClient])
}

export const QueryProviders = ({ children }: PropsWithChildren) => {
    const queryClient = getQueryClient()
    useFreshAnswers(queryClient)

    return (
        <QueryClientProvider client={queryClient}>
            {children}
        </QueryClientProvider>
    )
}

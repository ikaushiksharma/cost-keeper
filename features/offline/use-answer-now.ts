import { useSyncExternalStore } from 'react'

import { findRead } from '@/lib/local/api'
import { getState } from './store'

const never = () => () => {}

// What the copy on this device answers, without waiting. Queries start from it,
// so a page or filter opened for the first time draws its data at once instead
// of flashing a placeholder. Undefined until that copy is open, and while React
// takes over the server's HTML, which was made without it.
export function useAnswerNow() {
    const isHydrated = useSyncExternalStore(
        never,
        () => true,
        () => false
    )

    return <T>(path: string, query: object = {}): T | undefined => {
        const { book } = getState()
        const read = findRead('GET', path)
        if (!isHydrated || !book || !read) return
        try {
            // Through JSON, like the answers of the API.
            return JSON.parse(
                JSON.stringify(read(book, { ...query }, undefined))
            )
        } catch {
            // The query itself asks next, and shows what went wrong.
        }
    }
}

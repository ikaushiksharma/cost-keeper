import { canWrite, findRead } from '@/lib/local/api'
import { Refused } from '@/lib/local/change'
import { change, getState, sync, whenOpened } from './store'

export const NO_INTERNET = 'This needs internet. Try again when you’re online.'

// Stands in for fetch in the API client. The copy on this device answers when
// it can, so the screens work the same with and without internet.
export const localFetch: typeof fetch = async (input, init) => {
    const { pathname, searchParams } = new URL(input.toString())
    const method = init?.method ?? 'GET'
    const path = pathname.replace(/^\/api/, '')
    const read = findRead(method, path)
    const isKept = !!read || canWrite(method, path)

    if (isKept) await whenOpened()
    const { book } = getState()
    if (!isKept || !book) return askServer(input, init)

    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    try {
        return Response.json(
            read
                ? read(book, Object.fromEntries(searchParams), body)
                : await change({ method, path, body })
        )
    } catch (error) {
        if (!(error instanceof Refused)) throw error
        return Response.json({ error: error.message }, { status: error.status })
    }
}

async function askServer(input: RequestInfo | URL, init?: RequestInit) {
    try {
        const response = await fetch(input, init)
        // It may have added entries this device doesn't have yet.
        if (init?.method && init.method !== 'GET') void sync()
        return response
    } catch {
        return Response.json({ error: NO_INTERNET }, { status: 503 })
    }
}

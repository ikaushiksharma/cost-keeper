import { createId } from '@paralleldrive/cuid2'

// A change made on a device is kept as the API request that makes it. The
// request is sent when there is internet, with these headers.
export type Op = {
    id: string
    method: string
    // Path below /api, such as '/transactions/abc'.
    path: string
    body?: unknown
    at: string
}

export const OP_HEADERS = { id: 'x-op-id', user: 'x-op-user' } as const

// IDs for the rows a change adds. They come from the change's own ID, so the
// device and the server name them the same and later changes can refer to them.
export function rowIds(op?: string) {
    let count = 0
    return () => {
        if (!op) return createId()
        count++
        return count === 1 ? op : `${op}-${count}`
    }
}

// Part of a user's data: one table, or one month of transactions.
export type Chunk = { key: string; version: string; rows: unknown[] }

export type SyncReply = {
    // Every part the user has. The rest should be forgotten.
    keys: string[]
    // Only the parts that differ from the versions the device already has.
    changed: Chunk[]
    // Some changed parts were left for the next request.
    more: boolean
    // Whether the server adds automatic payments by itself.
    automation: boolean
}

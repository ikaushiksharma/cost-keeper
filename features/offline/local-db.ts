import { type DBSchema, type IDBPDatabase, openDB } from 'idb'

import type { Chunk, Op } from '@/lib/ops'

// A change made here. It stays until a sync brings back data that includes it.
export type Pending = {
    seq: number
    op: Op
    // The server has it, but this device hasn't fetched the result yet.
    sent: boolean
    // Times the server failed on it while otherwise working.
    failures: number
    // Why the server refused it.
    error: string | null
}

// Written once every part of the data has arrived.
type Meta = { automation: boolean; syncedAt: string }

interface Schema extends DBSchema {
    chunks: { key: string; value: Chunk }
    pending: { key: number; value: Omit<Pending, 'seq'> }
    meta: { key: 'meta'; value: Meta }
}

export type LocalDb = IDBPDatabase<Schema>
export type Local = { chunks: Chunk[]; pending: Pending[]; meta?: Meta }

// Each person has their own database, so two sharing a computer never mix.
export const databaseName = (userId: string) => `costkeeper-${userId}`

export function openLocal(userId: string): Promise<LocalDb> {
    return openDB<Schema>(databaseName(userId), 1, {
        upgrade(db) {
            db.createObjectStore('chunks', { keyPath: 'key' })
            db.createObjectStore('pending', { autoIncrement: true })
            db.createObjectStore('meta')
        },
        // Another tab is deleting or upgrading the database, so let go of it.
        blocking(_current, _next, event) {
            if (event.target instanceof IDBDatabase) event.target.close()
        },
    })
}

export async function readLocal(db: LocalDb): Promise<Local> {
    const tx = db.transaction(['chunks', 'pending', 'meta'])
    const [chunks, keys, values, meta] = await Promise.all([
        tx.objectStore('chunks').getAll(),
        tx.objectStore('pending').getAllKeys(),
        tx.objectStore('pending').getAll(),
        tx.objectStore('meta').get('meta'),
    ])
    const pending = values.map((value, i) => ({ seq: keys[i], ...value }))
    return { chunks, pending, meta }
}

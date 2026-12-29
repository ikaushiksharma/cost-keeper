import { deleteDB } from 'idb'
import { useSyncExternalStore } from 'react'

import { applyOp } from '@/lib/local/api'
import { type Book, toBook } from '@/lib/local/book'
import { Refused } from '@/lib/local/change'
import type { Op } from '@/lib/ops'
import {
    databaseName,
    type Local,
    type LocalDb,
    openLocal,
    type Pending,
    readLocal,
} from './local-db'
import { fetchChanges, sendChange, Unreachable } from './server'

// What the screens show is always the last copy from the server with the
// waiting changes made on top. Both parts are kept in IndexedDB, so they
// survive a reload with no internet.

type Person = { id: string; name: string | null }

type State = {
    person: Person | null
    // Empty until everything has arrived once.
    book: Book | null
    pending: Pending[]
    syncedAt: string | null
    syncError: string | null
    // The sign-in has been confirmed, so changes can be sent.
    signedIn: boolean
}

const EMPTY: State = {
    person: null,
    book: null,
    pending: [],
    syncedAt: null,
    syncError: null,
    signedIn: false,
}
const PERSON_KEY = 'ck-person'

let state = EMPTY
let local: LocalDb | null = null
let openId: string | null = null
// What the database holds, so that a change doesn't have to read it all again.
let copy: Local | null = null
const listeners = new Set<() => void>()
const otherTabs =
    typeof BroadcastChannel === 'undefined'
        ? null
        : new BroadcastChannel('costkeeper')

function setState(update: Partial<State>) {
    state = { ...state, ...update }
    for (const listener of listeners) listener()
}

export function subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
        listeners.delete(listener)
    }
}

export const getState = () => state

export const useStore = () =>
    useSyncExternalStore(subscribe, getState, () => EMPTY)

function withPending(saved: Book, pending: Pending[]) {
    let book = saved
    for (const { op, error } of pending) {
        if (error) continue
        try {
            book = applyOp(book, op).book
        } catch (problem) {
            // The data changed underneath this one. The server will refuse it
            // and say why.
            if (!(problem instanceof Refused)) throw problem
        }
    }
    return book
}

function show(userId: string, saved: Local) {
    copy = saved
    const { chunks, pending, meta } = saved
    setState({
        pending,
        syncedAt: meta?.syncedAt ?? null,
        book: meta
            ? withPending(toBook(userId, meta.automation, chunks), pending)
            : null,
    })
}

async function refresh() {
    const db = local
    const userId = openId
    if (!db || !userId) return
    const saved = await readLocal(db)
    // Someone else signed in meanwhile.
    if (db === local) show(userId, saved)
}

async function refreshEverywhere() {
    await refresh()
    otherTabs?.postMessage('changed')
}

function readPerson(): Person | null {
    try {
        return JSON.parse(localStorage.getItem(PERSON_KEY) ?? 'null')
    } catch {
        return null
    }
}

let opening: Promise<void> = Promise.resolve()

// Shows what this device already has. Without a person, that of whoever was
// signed in last. Calls run in order, so a slow first one can't put the last
// person's data over the current person's.
export function openStore(person?: Person): Promise<void> {
    opening = opening.then(() => open(person)).catch(() => {})
    return opening
}

async function open(wanted?: Person) {
    const person = wanted ?? readPerson()
    if (!person) return
    if (openId === person.id) return setState({ person })
    local?.close()
    local = null
    openId = null
    copy = null
    setState({ ...EMPTY, person })
    // Without storage, as in some private windows, everything stays online.
    local = await openLocal(person.id)
    openId = person.id
    localStorage.setItem(PERSON_KEY, JSON.stringify(person))
    await refresh()
}

// Resolves once the device's own copy has been looked for.
export const whenOpened = () => opening

let refreshLogin: () => Promise<unknown> = async () => {}

// Called once the sign-in is confirmed. The login is a short-lived cookie, which
// `renew` brings up to date before it is used.
export async function connect(person: Person, renew: () => Promise<unknown>) {
    refreshLogin = () =>
        renew().catch(() => {
            throw new Unreachable('Can’t reach the server.')
        })
    await openStore(person)
    localStorage.setItem(PERSON_KEY, JSON.stringify(person))
    setState({ signedIn: true })
    await sync()
}

// Makes a change. It shows at once and is sent when possible. Throws Refused if
// it isn't allowed.
export async function change(request: Pick<Op, 'method' | 'path' | 'body'>) {
    const db = local
    const { book } = state
    if (!db || !book) throw new Refused('Your data is still loading.', 503)
    const at = new Date().toISOString()
    const op: Op = { ...request, id: crypto.randomUUID(), at }
    const { reply } = applyOp(book, op)
    const item = { op, sent: false, failures: 0, error: null }
    const seq = await db.add('pending', item)
    if (db === local && copy && openId)
        show(openId, { ...copy, pending: [...copy.pending, { seq, ...item }] })
    otherTabs?.postMessage('changed')
    void sync()
    return reply
}

// For a change the server refused.
export async function discard(seq: number) {
    await local?.delete('pending', seq)
    await refreshEverywhere()
}

export async function tryAgain({ seq, op }: Pending) {
    const fresh = { op, sent: false, failures: 0, error: null }
    await local?.put('pending', fresh, seq)
    await refreshEverywhere()
    void sync()
}

let running: Promise<void> | null = null
let again = false

// Sends waiting changes and fetches what is new. Calls made while one is
// running share the next run.
export function sync(): Promise<void> {
    if (running) {
        again = true
        return running
    }
    running = (async () => {
        do {
            again = false
            // Only one tab sends at a time.
            await navigator.locks.request('costkeeper-sync', syncOnce)
        } while (again)
    })().finally(() => {
        running = null
    })
    return running
}

async function syncOnce() {
    const db = local
    const userId = openId
    if (!db || !userId || !state.signedIn || !navigator.onLine) return
    try {
        await refreshLogin()
        const failed = await sendWaiting(db, userId)
        await receive(db)
        // The server works, so the change is what it fails on.
        if (failed) await keep(db, failed)
        if (db === local) setState({ syncError: null })
    } catch (error) {
        if (db !== local) return
        setState({
            syncError:
                error instanceof Unreachable
                    ? error.message
                    : 'Something went wrong while syncing.',
        })
        if (!(error instanceof Unreachable)) console.error(error)
    }
}

// In the order they were made, because later ones may need earlier ones. Stops
// at one the server fails on, and returns it.
async function sendWaiting(db: LocalDb, userId: string) {
    const { pending } = await readLocal(db)
    for (const { seq, ...item } of pending) {
        if (item.sent || item.error) continue
        const outcome = await sendChange(item, userId)
        const result = { seq, ...item, ...outcome }
        if (outcome.failures > item.failures) return result
        await keep(db, result)
    }
}

async function keep(db: LocalDb, { seq, ...item }: Pending) {
    // Unless it was discarded while it was on its way.
    if (await db.get('pending', seq)) await db.put('pending', item, seq)
    if (db !== local || !copy || !openId) return
    const pending = copy.pending.map((other) =>
        other.seq === seq ? { seq, ...item } : other
    )
    // Only a refusal changes what the screens show.
    if (item.error) show(openId, { ...copy, pending })
    else {
        copy = { ...copy, pending }
        setState({ pending })
    }
}

async function receive(db: LocalDb) {
    const { chunks, pending } = await readLocal(db)
    const known = Object.fromEntries(chunks.map((c) => [c.key, c.version]))
    const included = pending.filter((item) => item.sent)
    let changed = included.length > 0 || !state.book
    for (let more = true; more; ) {
        const reply = await fetchChanges(known)
        const gone = Object.keys(known).filter(
            (key) => !reply.keys.includes(key)
        )
        changed ||= reply.changed.length > 0 || gone.length > 0
        more = reply.more

        const tx = db.transaction(['chunks', 'pending', 'meta'], 'readwrite')
        const saved = tx.objectStore('chunks')
        const work: Promise<unknown>[] = [
            ...reply.changed.map((chunk) => saved.put(chunk)),
            ...gone.map((key) => saved.delete(key)),
        ]
        if (!more) {
            const meta = {
                automation: reply.automation,
                syncedAt: new Date().toISOString(),
            }
            work.push(
                tx.objectStore('meta').put(meta, 'meta'),
                ...included.map(({ seq }) =>
                    tx.objectStore('pending').delete(seq)
                )
            )
            if (db === local) setState({ syncedAt: meta.syncedAt })
        }
        await Promise.all([...work, tx.done])

        for (const { key, version } of reply.changed) known[key] = version
        for (const key of gone) delete known[key]
    }
    if (changed && db === local) await refreshEverywhere()
}

// For signing out. Changes that haven't reached the server are kept, out of
// sight, until the same person signs in here again.
export async function closeStore() {
    await opening
    const userId = openId
    const isWaiting = state.pending.some((item) => !item.sent)
    local?.close()
    local = null
    openId = null
    copy = null
    localStorage.removeItem(PERSON_KEY)
    setState(EMPTY)
    if (userId && !isWaiting) await deleteDB(databaseName(userId))
}

otherTabs?.addEventListener('message', () => void refresh())
if (typeof window !== 'undefined') void openStore()

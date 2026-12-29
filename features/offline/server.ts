import { OP_HEADERS, type Op, type SyncReply } from '@/lib/ops'

import type { Pending } from './local-db'

const TIMEOUT = 30_000
const JSON_TYPE = { 'content-type': 'application/json' }

// The server couldn't be asked. The same request may work later.
export class Unreachable extends Error {}

async function call(path: string, init: RequestInit) {
    let response: Response
    try {
        response = await fetch(`/api${path}`, {
            ...init,
            signal: AbortSignal.timeout(TIMEOUT),
        })
    } catch {
        throw new Unreachable('Can’t reach the server.')
    }
    if (response.status === 401)
        throw new Unreachable('Your sign-in needs refreshing.')
    if ([429, 502, 503, 504].includes(response.status))
        throw new Unreachable('The server is busy.')
    return response
}

export async function fetchChanges(known: Record<string, string>) {
    const response = await call('/sync', {
        method: 'POST',
        headers: JSON_TYPE,
        body: JSON.stringify({ known }),
    })
    if (!response.ok) throw new Unreachable('The server had a problem.')
    return (await response.json()) as SyncReply
}

type Outcome = Pick<Pending, 'sent' | 'failures' | 'error'>
const MAX_FAILURES = 4

export async function sendChange(
    { op, failures }: { op: Op; failures: number },
    userId: string
): Promise<Outcome> {
    const response = await call(op.path, {
        method: op.method,
        headers: {
            ...JSON_TYPE,
            [OP_HEADERS.id]: op.id,
            [OP_HEADERS.user]: userId,
        },
        body: op.body === undefined ? undefined : JSON.stringify(op.body),
    })
    const isGone = op.method === 'DELETE' && response.status === 404
    if (response.ok || isGone) return { sent: true, failures, error: null }
    if (response.status >= 500) {
        const count = failures + 1
        const isHopeless = count >= MAX_FAILURES
        return {
            sent: false,
            failures: count,
            error: isHopeless ? 'The server couldn’t save this.' : null,
        }
    }
    const reply = await response.json().catch(() => null)
    const reason =
        typeof reply?.error === 'string'
            ? reply.error.replace(/^Not found\.$/, 'It was deleted elsewhere.')
            : 'The server didn’t accept this.'
    return { sent: false, failures, error: reason }
}

// fetch resolves even for 4xx/5xx. Reject before React Query runs success callbacks.
export async function ensureOk(response: Response, fallback: string) {
    if (response.ok) return
    const body = await response.json().catch(() => null)
    const message = typeof body?.error === 'string' ? body.error : fallback
    throw new Error(message)
}

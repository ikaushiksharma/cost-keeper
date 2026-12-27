const LINK_CODE_TTL_MS = 10 * 60 * 1000

const encoder = new TextEncoder()

// Web Crypto rather than node:crypto because the API runs on the edge runtime.
// The bot token is the key: only this server and Telegram know it.
function signingKey() {
    const token = process.env.TELEGRAM_BOT_TOKEN
    if (!token) throw new Error('TELEGRAM_BOT_TOKEN is not set')

    return crypto.subtle.importKey(
        'raw',
        encoder.encode(token),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign', 'verify']
    )
}

async function sign(message: string) {
    const signature = await crypto.subtle.sign(
        'HMAC',
        await signingKey(),
        encoder.encode(message)
    )
    return Buffer.from(signature).toString('base64url')
}

async function verify(message: string, signature: string) {
    return crypto.subtle.verify(
        'HMAC',
        await signingKey(),
        Buffer.from(signature, 'base64url'),
        encoder.encode(message)
    )
}

// Telegram echoes this back in a header on every webhook call. It is the only
// proof that an update, and the Telegram user id inside it, is genuine.
export const webhookSecret = () => sign('webhook')

export const isTelegramRequest = (secret: string | undefined) =>
    secret ? verify('webhook', secret) : Promise.resolve(false)

export async function createLinkCode(userId: string) {
    const payload = Buffer.from(
        JSON.stringify({ userId, exp: Date.now() + LINK_CODE_TTL_MS })
    ).toString('base64url')
    return `${payload}.${await sign(`link:${payload}`)}`
}

export async function readLinkCode(
    code: string
): Promise<{ userId: string } | { error: 'invalid' | 'expired' }> {
    const [payload, signature] = code.split('.')
    if (!payload || !signature || !(await verify(`link:${payload}`, signature)))
        return { error: 'invalid' }

    const { userId, exp } = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf-8')
    )
    return exp < Date.now() ? { error: 'expired' } : { userId }
}

import { afterEach, beforeEach, expect, setSystemTime, test } from 'bun:test'
import {
    createLinkCode,
    isTelegramRequest,
    readLinkCode,
    webhookSecret,
} from './telegram-auth'

beforeEach(() => {
    process.env.TELEGRAM_BOT_TOKEN = 'test-token'
})
afterEach(() => setSystemTime())

test('a code issued by the app identifies its user', async () => {
    expect(await readLinkCode(await createLinkCode('user_1'))).toEqual({
        userId: 'user_1',
    })
})

test('a code made without the bot token is refused', async () => {
    const payload = Buffer.from(
        JSON.stringify({ userId: 'victim', exp: Date.now() + 60_000 })
    ).toString('base64url')
    const [, otherSignature] = (await createLinkCode('attacker')).split('.')

    for (const forged of [
        payload,
        `${payload}.`,
        `${payload}.${otherSignature}`,
    ])
        expect(await readLinkCode(forged)).toEqual({ error: 'invalid' })
})

test('a code expires after ten minutes', async () => {
    const code = await createLinkCode('user_1')
    setSystemTime(Date.now() + 11 * 60 * 1000)
    expect(await readLinkCode(code)).toEqual({ error: 'expired' })
})

test('only requests carrying the webhook secret are from Telegram', async () => {
    expect(await isTelegramRequest(await webhookSecret())).toBe(true)
    expect(await isTelegramRequest(undefined)).toBe(false)
    expect(await isTelegramRequest('guess')).toBe(false)
})

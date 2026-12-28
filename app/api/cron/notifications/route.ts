import { deliverNotices } from '@/lib/telegram-finance'
export const maxDuration = 60
export async function GET(request: Request) {
    const secret = process.env.CRON_SECRET
    if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`)
        return new Response(null, { status: 401 })
    if (!process.env.TELEGRAM_BOT_TOKEN) return Response.json({ skipped: true })
    const result = await deliverNotices()
    return Response.json(result, {
        status: result.failed ? 502 : 200,
        headers: { 'Cache-Control': 'no-store' },
    })
}

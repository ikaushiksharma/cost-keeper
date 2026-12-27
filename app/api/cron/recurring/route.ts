import { postDue } from '@/lib/schedule-posting'
export const maxDuration = 60
export async function GET(request: Request) {
    const secret = process.env.CRON_SECRET
    if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`)
        return new Response(null, { status: 401 })
    return Response.json(
        { posted: await postDue() },
        { headers: { 'Cache-Control': 'no-store' } }
    )
}

import { hc } from 'hono/client'

import type { AppType } from '@/app/api/[[...route]]/route'
import { localFetch } from '@/features/offline/local-fetch'

export const client = hc<AppType>(process.env.NEXT_PUBLIC_APP_URL, {
    fetch: localFetch,
})

import { hc } from 'hono/client'

import type { AppType } from '@/app/api/[[...route]]/route'
import { localFetch } from '@/features/offline/local-fetch'

// The site the app was opened from, so that previews and other addresses work.
// Pages are also rendered on the server, where there is no address.
const origin =
    typeof window === 'undefined'
        ? process.env.NEXT_PUBLIC_APP_URL
        : window.location.origin

export const client = hc<AppType>(origin, {
    fetch: localFetch,
})

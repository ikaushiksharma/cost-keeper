/// <reference lib="esnext" />
/// <reference lib="webworker" />
import type { PrecacheEntry, SerwistGlobalConfig, SerwistPlugin } from 'serwist'
import { NetworkFirst, Serwist } from 'serwist'

import { WARM_UP } from '@/features/offline/warm-up'

declare global {
    interface WorkerGlobalScope extends SerwistGlobalConfig {
        __SW_MANIFEST: (PrecacheEntry | string)[] | undefined
    }
}

declare const self: ServiceWorkerGlobalScope

// Keeps the app's own files, so that it opens with no internet. What people
// enter is kept in IndexedDB instead: see features/offline/store.ts.

const manifest = self.__SW_MANIFEST ?? []
const GOAL = '/goals/any'
const PAGES = [
    '/',
    '/transactions',
    '/reports',
    '/planning',
    '/goals',
    GOAL,
    '/accounts',
    '/categories',
    '/settings',
    '/whats-new',
]

// A page only works with the scripts of its own build, so each build has its
// own cache. Next puts the build's ID in the address of this file.
const build = manifest
    .map((entry) => (typeof entry === 'string' ? entry : entry.url))
    .find((url) => url.endsWith('/_buildManifest.js'))
const PAGE_CACHE = `pages:${build}`

// A weak signal is as bad as none, so don't wait long for a newer page.
const PAGE_WAIT_SECONDS = 3

// Every goal opens the same page, which finds out which one from the address.
const pageOf = (pathname: string) =>
    pathname.startsWith('/goals/') ? GOAL : pathname

// Next asks for the parts of a page separately, by header.
const partOf = (request: Request) =>
    request.headers.get('next-router-segment-prefetch') ??
    (request.headers.has('next-router-prefetch') ? 'prefetch' : 'page')

const keepPages: SerwistPlugin = {
    cacheKeyWillBeUsed: async ({ request }) => {
        const { origin, pathname } = new URL(request.url)
        const key = new URL(pageOf(pathname), origin)
        if (request.headers.has('rsc'))
            key.searchParams.set('part', partOf(request))
        return key.href
    },
    // Not a redirect to the sign-in page.
    cacheWillUpdate: async ({ response }) =>
        response.status === 200 && !response.redirected ? response : null,
}

const serwist = new Serwist({
    precacheEntries: manifest,
    skipWaiting: true,
    clientsClaim: true,
    navigationPreload: true,
    runtimeCaching: [
        {
            matcher: ({ request, sameOrigin, url }) =>
                sameOrigin &&
                PAGES.includes(pageOf(url.pathname)) &&
                (request.mode === 'navigate' || request.headers.has('rsc')),
            handler: new NetworkFirst({
                cacheName: PAGE_CACHE,
                networkTimeoutSeconds: PAGE_WAIT_SECONDS,
                matchOptions: { ignoreVary: true },
                plugins: [keepPages],
            }),
        },
    ],
    fallbacks: {
        entries: [
            {
                url: '/offline',
                matcher: ({ request }) => request.destination === 'document',
            },
        ],
    },
})

serwist.addEventListeners()

self.addEventListener('activate', (event) => {
    event.waitUntil(
        (async () => {
            const names = await caches.keys()
            const isOld = (name: string) =>
                name !== PAGE_CACHE && !name.startsWith('serwist-precache')
            await Promise.all(
                names.filter(isOld).map((name) => caches.delete(name))
            )
        })()
    )
})

async function keep(cache: Cache, key: string, request: Request) {
    if (await cache.match(key, { ignoreVary: true })) return
    const response = await fetch(request).catch(() => null)
    if (response?.ok && !response.redirected) await cache.put(key, response)
}

// Each page is kept twice: whole, to open it, and as the part that Next asks
// for when a link is followed, so that links don't reload the app offline.
async function keepAllPages() {
    const cache = await caches.open(PAGE_CACHE)
    await Promise.all(
        PAGES.flatMap((page) => [
            keep(cache, page, new Request(page)),
            keep(
                cache,
                `${page}?part=page`,
                new Request(`${page}?_rsc`, { headers: { rsc: '1' } })
            ),
        ])
    )
}

// A new version has its pages before those of the old one are deleted, so there
// is always one that opens offline.
self.addEventListener('install', (event) => {
    event.waitUntil(keepAllPages())
})

// Sent once someone is signed in, because the pages can't be fetched before.
self.addEventListener('message', (event) => {
    if (event.data === WARM_UP) event.waitUntil(keepAllPages())
})

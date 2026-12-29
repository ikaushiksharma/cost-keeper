import { createSerwistRoute } from '@serwist/turbopack'

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } =
    createSerwistRoute({
        swSrc: 'app/sw.ts',
        useNativeEsbuild: true,
        globPatterns: [
            '.next/static/**/*.{js,css,json,woff2,png,svg}',
            'public/**/*',
        ],
        // Shown for an address that isn't on the device. It changes with every
        // build, because it names that build's scripts.
        additionalPrecacheEntries: [
            { url: '/offline', revision: crypto.randomUUID() },
        ],
    })

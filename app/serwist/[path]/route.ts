import { createSerwistRoute } from '@serwist/turbopack'

// Public assets, including capture.html, already have content-based
// revisions in Serwist's generated manifest.
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } =
    createSerwistRoute({
        swSrc: 'app/sw.ts',
        useNativeEsbuild: true,
    })

// Renders the real client components in a real browser with local fixtures. No
// Clerk session, server, database or external traffic is needed.
import { execFileSync } from 'node:child_process'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'

export const bundlePage = (contents) =>
    build({
        stdin: { loader: 'tsx', resolveDir: process.cwd(), contents },
        define: {
            'process.env.NEXT_PUBLIC_APP_URL':
                JSON.stringify('http://localhost'),
        },
        plugins: [
            {
                name: 'test-router',
                setup(plugin) {
                    plugin.onResolve(
                        { filter: /^@clerk|^next\/(navigation|link)$/ },
                        (args) => ({ namespace: 'mock', path: args.path })
                    )
                    plugin.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({
                        resolveDir: process.cwd(),
                        contents: `
                        import {useSyncExternalStore} from 'react'
                        // Like Next: useSearchParams follows replaceState.
                        const listeners = new Set()
                        const replace = history.replaceState.bind(history)
                        history.replaceState = (...args) => { replace(...args); listeners.forEach((notify) => notify()) }
                        const listen = (notify) => { listeners.add(notify); return () => listeners.delete(notify) }
                        export const useSearchParams = () => new URLSearchParams(useSyncExternalStore(listen, () => location.search))
                        export const usePathname = () => location.pathname
                        const router = {push(){}, replace(){}}
                        export const useRouter = () => router
                        const user = {id: 'test', firstName: 'Asha'}
                        export const useUser = () => ({isLoaded: true, user})
                        export const useAuth = () => ({getToken: async () => 'token'})
                        export const useClerk = () => ({status: 'ready'})
                        export default 'a'
                    `,
                    }))
                },
            },
        ],
        jsx: 'automatic',
        bundle: true,
        write: false,
    })

// A module of the app, for the test itself to use.
export async function load(path) {
    const { outputFiles } = await build({
        entryPoints: [path],
        bundle: true,
        format: 'esm',
        write: false,
    })
    const code = Buffer.from(outputFiles[0].contents).toString('base64')
    return import(`data:text/javascript;base64,${code}`)
}

export const styles = execFileSync(
    'node_modules/.bin/tailwindcss',
    ['-i', 'app/globals.css'],
    { encoding: 'utf8' }
)
// Set BROWSER_PATH to test in another Chromium browser.
export const browser = await chromium.launch(
    process.env.BROWSER_PATH
        ? { executablePath: process.env.BROWSER_PATH }
        : { channel: 'chrome' }
)

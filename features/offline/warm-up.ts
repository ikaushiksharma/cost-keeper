// Asks the service worker to keep every page. See app/sw.ts.
export const WARM_UP = 'keep-pages'

export async function warmUp() {
    if (process.env.NODE_ENV !== 'production') return
    const registration = await navigator.serviceWorker?.ready
    registration?.active?.postMessage(WARM_UP)
    // Asks the browser not to clear the data when it needs space.
    await navigator.storage?.persist?.()
}

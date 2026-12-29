'use client'

import { useAuth, useClerk, useUser } from '@clerk/nextjs'
import { useEffect } from 'react'

import { closeStore, connect, sync } from './store'
import { warmUp } from './warm-up'

const REFRESH_MS = 30_000
const RELOAD_KEY = 'ck-reloaded'
const RELOAD_PAUSE_MS = 5 * 60_000

// Anything that a reload would lose. A form outside a dialog marks itself with
// data-unsaved.
const UNSAVED = '[role=dialog], [data-unsaved], input:focus, textarea:focus'

// Clerk gives up when it can't load, which is what happens when the app is
// opened offline. A reload is the only way to start it again.
function reloadToSignIn() {
    if (document.querySelector(UNSAVED)) return
    const last = Number(sessionStorage.getItem(RELOAD_KEY))
    if (Date.now() - last < RELOAD_PAUSE_MS) return
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
    location.reload()
}

// Connects this device's copy of the data to whoever is signed in, and keeps
// the two in step while the app is open.
export function OfflineSession() {
    const { user, isLoaded } = useUser()
    const { getToken } = useAuth()
    const { status } = useClerk()
    const id = user?.id
    const name = user?.firstName ?? null

    // biome-ignore lint/correctness/useExhaustiveDependencies: getToken changes on every render
    useEffect(() => {
        if (!isLoaded) return
        if (id) {
            void connect({ id, name }, () => getToken())
            void warmUp()
        } else if (navigator.onLine) void closeStore()
    }, [isLoaded, id, name])

    useEffect(() => {
        const check = () => {
            if (document.visibilityState !== 'visible' || !navigator.onLine)
                return
            if (status === 'error') reloadToSignIn()
            else void sync()
        }
        check()
        const timer = setInterval(check, REFRESH_MS)
        document.addEventListener('visibilitychange', check)
        window.addEventListener('online', check)
        return () => {
            clearInterval(timer)
            document.removeEventListener('visibilitychange', check)
            window.removeEventListener('online', check)
        }
    }, [status])

    return null
}

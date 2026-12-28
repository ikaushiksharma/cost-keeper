'use client'
import { useUser } from '@clerk/nextjs'
import { useEffect, useState } from 'react'
import { draft, type Draft } from '@/lib/automation'

// Cache only a per-user queue pointer. The offline entry page can append
// drafts without needing the Clerk SDK, cached balances or a network call.
export function OfflineIdentity() {
    const { user, isLoaded } = useUser()
    useEffect(() => {
        if (!isLoaded) return
        try {
            if (user) localStorage.setItem('ck-offline-owner', user.id)
            else localStorage.removeItem('ck-offline-owner')
        } catch {}
    }, [isLoaded, user])
    return null
}
export function useOffline() {
    const { user } = useUser()
    const [rows, set] = useState<Draft[]>([])
    const [online, connect] = useState(true)
    const prefix = `ck-draft:${user?.id}:`
    function refresh() {
        const saved: Draft[] = []
        try {
            for (const key of Object.keys(localStorage)) {
                if (!key.startsWith(prefix)) continue
                const parsed = draft.safeParse(
                    JSON.parse(localStorage.getItem(key) || 'null')
                )
                if (parsed.success) saved.push(parsed.data)
            }
        } catch {}
        set(saved.sort((a, b) => a.date.localeCompare(b.date)))
        connect(navigator.onLine)
    }
    // biome-ignore lint/correctness/useExhaustiveDependencies: storage changes are subscribed by owner
    useEffect(() => {
        refresh()
        const events = ['storage', 'online', 'offline', 'pageshow', 'focus']
        for (const event of events) window.addEventListener(event, refresh)
        return () => {
            for (const event of events)
                window.removeEventListener(event, refresh)
        }
    }, [prefix])
    return {
        online,
        rows,
        clear: (items: Draft[]) => {
            for (const item of items) localStorage.removeItem(prefix + item.id)
            refresh()
        },
    }
}

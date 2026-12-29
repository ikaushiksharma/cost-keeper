'use client'

import { Sparkles, X } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { useStore } from '@/features/offline/store'
import { latest } from '@/lib/releases'

const SEEN_KEY = 'ck-seen-release'
const markSeen = () => localStorage.setItem(SEEN_KEY, latest.version)

export function MarkSeen() {
    useEffect(markSeen, [])
    return null
}

// One line on Overview, until the notes are opened or the line is dismissed.
export function Announcement() {
    const { book } = useStore()
    const [isNew, setIsNew] = useState(false)

    useEffect(() => {
        setIsNew(localStorage.getItem(SEEN_KEY) !== latest.version)
    }, [])

    // To someone who has just joined, everything is new.
    if (!isNew || !book?.transactions.length) return null

    return (
        <aside
            aria-label="New version"
            className="flex items-center gap-3 rounded-lg border border-brand/20 bg-brand-soft py-2 pl-4 pr-2 text-sm"
        >
            <Sparkles className="size-4 shrink-0 text-brand" aria-hidden />
            <p className="min-w-0 flex-1">
                <span className="font-medium">
                    CostKeeper {latest.version} is here.
                </span>{' '}
                <Link
                    href="/whats-new"
                    className="whitespace-nowrap font-medium text-brand underline underline-offset-4"
                >
                    See what’s new
                </Link>
            </p>
            <Button
                variant="ghost"
                size="icon"
                aria-label="Dismiss"
                className="size-9 shrink-0"
                onClick={() => {
                    markSeen()
                    setIsNew(false)
                }}
            >
                <X className="size-4" />
            </Button>
        </aside>
    )
}

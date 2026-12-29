'use client'

import { useStore } from '@/features/offline/store'

// Stands in for the account button, which needs internet to load.
export function Initial() {
    const { person } = useStore()
    return (
        <span
            aria-hidden
            className="flex size-7 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground"
        >
            {person?.name?.[0]}
        </span>
    )
}

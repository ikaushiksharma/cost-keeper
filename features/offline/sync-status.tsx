'use client'

import { formatDistanceToNow } from 'date-fns'
import { CloudOff, RefreshCw, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { describeOp } from './describe-op'
import type { Pending } from './local-db'
import { discard, sync, tryAgain, useStore } from './store'
import { useOnline } from './use-online'

const changes = (count: number) =>
    `${count} ${count === 1 ? 'change' : 'changes'}`

function explain(waiting: number, online: boolean) {
    if (!waiting)
        return 'You can keep adding and editing. Changes sync by themselves when you’re back online.'
    const it = waiting === 1 ? 'It syncs by itself' : 'They sync by themselves'
    const when = online ? 'as soon as it answers' : 'when you’re back online'
    return `${changes(waiting)} saved on this device. ${it} ${when}.`
}

function RefusedChange({ item }: { item: Pending }) {
    const { book } = useStore()
    return (
        <li className="space-y-2 py-3 first:pt-0 last:pb-0">
            <div>
                <p className="text-sm font-medium [overflow-wrap:anywhere]">
                    {describeOp(item.op, book)}
                </p>
                <p className="text-sm text-muted-foreground">{item.error}</p>
            </div>
            <div className="flex gap-2">
                <Button size="sm" onClick={() => void tryAgain(item)}>
                    Try again
                </Button>
                <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void discard(item.seq)}
                >
                    Discard
                </Button>
            </div>
        </li>
    )
}

const SLOW_MS = 1500

// Most changes are sent in an instant, which isn't worth a flash of attention.
function useSlow(isBusy: boolean) {
    const [isSlow, setSlow] = useState(false)
    useEffect(() => {
        if (!isBusy) return
        const timer = setTimeout(() => setSlow(true), SLOW_MS)
        return () => {
            clearTimeout(timer)
            setSlow(false)
        }
    }, [isBusy])
    return isSlow
}

// Appears only when something hasn't reached the server.
export function SyncStatus() {
    const { pending, syncError, syncedAt } = useStore()
    const online = useOnline()
    const refused = pending.filter((item) => item.error)
    const waiting = pending.filter((item) => !item.error && !item.sent).length
    const isStuck = !online || (!!syncError && waiting > 0)
    const isSlow = useSlow(waiting > 0)
    const isShown = refused.length > 0 || isStuck || isSlow

    const label = refused.length
        ? `${refused.length} not saved`
        : !online
          ? 'Offline'
          : isStuck
            ? 'Not synced'
            : 'Syncing'
    const Icon = refused.length ? TriangleAlert : isStuck ? CloudOff : RefreshCw

    return (
        <>
            {/* Always here, because only a change inside it is read out. */}
            <span role="status" className="sr-only">
                {isShown && label}
            </span>
            {isShown && (
                <Popover>
                    <PopoverTrigger asChild>
                        <Button
                            variant="outline"
                            size="sm"
                            className={cn(
                                'h-8 rounded-full px-3 text-xs',
                                refused.length > 0 &&
                                    'border-destructive/40 text-destructive hover:text-destructive'
                            )}
                        >
                            <Icon
                                aria-hidden
                                className={cn(
                                    'size-3.5',
                                    !refused.length &&
                                        !isStuck &&
                                        'motion-safe:animate-spin'
                                )}
                            />
                            {/* The smallest phones have room for the icon only. */}
                            <span className="max-[359px]:sr-only">{label}</span>
                            {!refused.length && waiting > 0 && (
                                <span className="tabular-nums text-muted-foreground">
                                    {waiting}
                                    <span className="sr-only"> waiting</span>
                                </span>
                            )}
                        </Button>
                    </PopoverTrigger>
                    <PopoverContent
                        aria-label="Sync"
                        align="end"
                        className="max-h-[70dvh] w-80 max-w-[calc(100vw-2rem)] space-y-3 overflow-y-auto"
                    >
                        {refused.length > 0 && (
                            <section className="space-y-3">
                                <h2 className="text-sm font-semibold">
                                    {changes(refused.length)} couldn’t be saved
                                </h2>
                                <ul className="divide-y">
                                    {refused.map((item) => (
                                        <RefusedChange
                                            key={item.seq}
                                            item={item}
                                        />
                                    ))}
                                </ul>
                            </section>
                        )}
                        {(isStuck || waiting > 0) && (
                            <section
                                className={cn(
                                    'space-y-1',
                                    refused.length > 0 && 'border-t pt-3'
                                )}
                            >
                                <h2 className="text-sm font-semibold">
                                    {!online
                                        ? 'You’re offline'
                                        : isStuck
                                          ? syncError
                                          : `Sending ${changes(waiting)}`}
                                </h2>
                                <p className="text-sm text-muted-foreground">
                                    {explain(waiting, online)}
                                </p>
                                {syncedAt && (
                                    <p className="text-xs text-muted-foreground">
                                        Last synced{' '}
                                        {formatDistanceToNow(
                                            new Date(syncedAt),
                                            {
                                                addSuffix: true,
                                            }
                                        )}
                                    </p>
                                )}
                                {online && isStuck && (
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        className="mt-2"
                                        onClick={() => void sync()}
                                    >
                                        Sync now
                                    </Button>
                                )}
                            </section>
                        )}
                    </PopoverContent>
                </Popover>
            )}
        </>
    )
}

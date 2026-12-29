'use client'

import { Camera, Layers, MessageCircle, WifiOff } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { useGetSettings } from '@/features/settings/api/use-get-settings'
import { type Draft, ruleCategory } from '@/lib/automation'
import { AskQuestion, DescribeEntries, ScanReceipt } from './capture-input'
import { useOffline } from './offline'
import { type Review, ReviewEntries } from './review-entries'
import { useRules } from './use-rules'

const TOOLS = [
    {
        mode: 'batch',
        name: 'Add several',
        icon: Layers,
        description:
            'Describe up to 25 at once. Gemini splits them up and you check them before anything is saved.',
    },
    {
        mode: 'receipt',
        name: 'Scan receipt',
        icon: Camera,
        description:
            'The photo goes to Gemini to be read. You check the result before anything is saved.',
    },
    {
        mode: 'ask',
        name: 'Ask',
        icon: MessageCircle,
        description:
            'About your spending, income, merchants, goals or bills. Gemini reads the question and CostKeeper does the maths.',
    },
] as const

type Mode = (typeof TOOLS)[number]['mode']

// The confirm endpoint takes this many entries at a time.
const MAX_REVIEW = 25

type CaptureToolsProps = {
    review: Review | null
    onReview: (review: Review | null) => void
}

export function CaptureTools({ review, onReview }: CaptureToolsProps) {
    const [mode, setMode] = useState<Mode>()
    const offline = useOffline()
    const rules = useRules()
    const defaults = useGetSettings()
    const queued = offline.rows.slice(0, MAX_REVIEW)
    const tool = TOOLS.find((item) => item.mode === mode)

    const close = () => {
        setMode(undefined)
        onReview(null)
    }
    const reviewDrafts = () =>
        onReview({
            source: 'offline',
            rows: queued.map((row) => ({
                ...row,
                accountId: defaults.data?.defaultAccountId || '',
                categoryId:
                    ruleCategory(row.payee, rules.data || []) ||
                    defaults.data?.defaultCategoryId ||
                    '',
            })),
        })
    const discard = (row: Draft) => {
        if (!review) return
        if (review.source === 'offline') offline.clear([row])
        const rows = review.rows.filter((other) => other.id !== row.id)
        if (rows.length) onReview({ ...review, rows })
        else close()
    }

    return (
        <div className="flex gap-1.5 max-sm:w-full">
            {offline.online ? (
                TOOLS.map(({ mode: value, name, icon: Icon }) => (
                    <Button
                        key={value}
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs max-sm:flex-1 max-[359px]:px-2 max-[359px]:[&>svg]:hidden"
                        onClick={() => setMode(value)}
                    >
                        <Icon className="size-3.5 text-brand" />
                        {name}
                    </Button>
                ))
            ) : (
                <Button asChild size="sm" className="h-8 text-xs">
                    <a href="/capture.html">
                        <WifiOff className="size-3.5" />
                        You’re offline. Add a draft
                    </a>
                </Button>
            )}
            {queued.length > 0 && offline.online && (
                <Button
                    type="button"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={reviewDrafts}
                >
                    Review drafts ({queued.length})
                </Button>
            )}
            <Dialog
                open={!!review || !!tool}
                onOpenChange={(open) => {
                    if (!open) close()
                }}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>
                            {review ? 'Review entries' : tool?.name}
                        </DialogTitle>
                        <DialogDescription>
                            {review
                                ? 'Tap an entry to change it. Nothing is saved until you say so.'
                                : tool?.description}
                        </DialogDescription>
                    </DialogHeader>
                    {review ? (
                        <ReviewEntries
                            initial={review}
                            onDiscard={discard}
                            onSaved={(rows) => {
                                if (review.source === 'offline')
                                    offline.clear(rows)
                                close()
                            }}
                        />
                    ) : mode === 'ask' ? (
                        <AskQuestion />
                    ) : mode === 'receipt' ? (
                        <ScanReceipt
                            onRead={(rows) =>
                                onReview({ source: 'receipt', rows })
                            }
                        />
                    ) : (
                        mode && (
                            <DescribeEntries
                                onRead={(rows) =>
                                    onReview({ source: 'batch', rows })
                                }
                            />
                        )
                    )}
                </DialogContent>
            </Dialog>
        </div>
    )
}

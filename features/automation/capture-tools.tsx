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
import { useOnline } from '@/features/offline/use-online'
import type { Draft } from '@/lib/automation'
import { AskQuestion, DescribeEntries, ScanReceipt } from './capture-input'
import { type Review, ReviewEntries } from './review-entries'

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

type CaptureToolsProps = {
    review: Review | null
    onReview: (review: Review | null) => void
}

export function CaptureTools({ review, onReview }: CaptureToolsProps) {
    const [mode, setMode] = useState<Mode>()
    const online = useOnline()
    const tool = TOOLS.find((item) => item.mode === mode)

    const close = () => {
        setMode(undefined)
        onReview(null)
    }
    const discard = (row: Draft) => {
        if (!review) return
        const rows = review.rows.filter((other) => other.id !== row.id)
        if (rows.length) onReview({ ...review, rows })
        else close()
    }

    return (
        <div className="flex gap-1.5 max-sm:w-full">
            {online ? (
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
                <p className="flex min-h-8 items-center gap-2 text-xs text-muted-foreground">
                    <WifiOff className="size-3.5 shrink-0" aria-hidden />
                    Quick add works offline. Scanning and questions need
                    internet.
                </p>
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
                            onSaved={close}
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

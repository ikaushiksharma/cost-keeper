'use client'

import { useMutation } from '@tanstack/react-query'
import { ImageUp } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'

import { FormError } from '@/components/field'
import LatticeLoader from '@/components/react-bits/lattice-loader'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { ensureOk } from '@/lib/api-error'
import type { Draft } from '@/lib/automation'
import { client } from '@/lib/hono'
import { receiptImage } from './receipt-image'

async function readEntries(input: { message: string } | { file: File }) {
    const response = await client.api.automation.preview.$post({
        json:
            'file' in input
                ? { image: await receiptImage(input.file) }
                : { message: input.message },
    })
    await ensureOk(response, 'Could not read entries.')
    const result = await response.json()
    if (!('data' in result) || !result.data)
        throw Error('Could not read entries.')
    return result.data
}

const Waiting = ({ label }: { label: string }) => (
    <div className="flex h-10 items-center justify-center rounded-md bg-brand-soft text-brand">
        <LatticeLoader
            label={label}
            pattern="ripple"
            cellSize={5}
            fontSize={13}
            showTimer={false}
        />
    </div>
)

type EntriesProps = { onRead: (rows: Draft[]) => void }

export function DescribeEntries({ onRead }: EntriesProps) {
    const [message, setMessage] = useState('')
    const read = useMutation({ mutationFn: readEntries, onSuccess: onRead })
    const submit = (event: FormEvent) => {
        event.preventDefault()
        read.mutate({ message })
    }
    return (
        <form className="space-y-3" onSubmit={submit}>
            <Textarea
                aria-label="Transactions"
                rows={4}
                maxLength={4000}
                value={message}
                disabled={read.isPending}
                onChange={(e) => {
                    setMessage(e.target.value)
                    read.reset()
                }}
                placeholder="Coffee 90, taxi 250 and lunch 180 yesterday"
            />
            <FormError>{read.error?.message}</FormError>
            {read.isPending ? (
                <Waiting label="Reading your entries" />
            ) : (
                <Button className="w-full" disabled={!message.trim()}>
                    Preview entries
                </Button>
            )}
        </form>
    )
}

export function ScanReceipt({ onRead }: EntriesProps) {
    const [file, setFile] = useState<File>()
    const [preview, setPreview] = useState<string>()
    const read = useMutation({ mutationFn: readEntries, onSuccess: onRead })

    useEffect(() => {
        if (!file) return
        const url = URL.createObjectURL(file)
        setPreview(url)
        return () => URL.revokeObjectURL(url)
    }, [file])

    return (
        <form
            className="space-y-3"
            onSubmit={(event) => {
                event.preventDefault()
                if (file) read.mutate({ file })
            }}
        >
            <label className="relative flex min-h-44 cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-md border border-dashed border-input bg-muted/40 p-4 text-center transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-muted">
                <input
                    type="file"
                    aria-label="Receipt image"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    disabled={read.isPending}
                    onChange={(e) => {
                        read.reset()
                        // Closing the file chooser keeps the last photo.
                        if (e.target.files?.[0]) setFile(e.target.files[0])
                    }}
                />
                {preview ? (
                    // biome-ignore lint/performance/noImgElement: a local blob, which next/image cannot optimise.
                    <img
                        src={preview}
                        alt="Your receipt"
                        className="max-h-64 rounded-sm object-contain outline outline-1 -outline-offset-1 outline-foreground/10"
                    />
                ) : (
                    <>
                        <ImageUp className="size-6 text-brand" />
                        <span className="text-sm font-medium">
                            Take or choose a photo
                        </span>
                    </>
                )}
                <span className="text-xs text-muted-foreground">
                    {file
                        ? 'Tap to choose another'
                        : 'JPEG, PNG or WebP, up to 12 MB'}
                </span>
            </label>
            <FormError>{read.error?.message}</FormError>
            {read.isPending ? (
                <Waiting label="Reading the receipt" />
            ) : (
                <Button className="w-full" disabled={!file}>
                    Read receipt
                </Button>
            )}
        </form>
    )
}

const QUESTIONS = [
    'How much did I spend on food last month?',
    'What did I spend at Swiggy this month?',
    'Which bills are due?',
]

export function AskQuestion() {
    const [text, setText] = useState('')
    const ask = useMutation({
        mutationFn: async (question: string) => {
            const response = await client.api.automation.ask.$post({
                json: { text: question },
            })
            await ensureOk(response, 'Could not answer the question.')
            const result = await response.json()
            if ('data' in result) return result.data
            throw Error('Could not answer.')
        },
    })
    const submit = (question: string) => {
        setText(question)
        ask.mutate(question)
    }
    return (
        <form
            className="space-y-3"
            onSubmit={(event) => {
                event.preventDefault()
                submit(text)
            }}
        >
            <Textarea
                aria-label="Question"
                rows={2}
                maxLength={500}
                value={text}
                disabled={ask.isPending}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(event) => {
                    if (event.key !== 'Enter' || event.shiftKey) return
                    event.preventDefault()
                    if (text.trim()) submit(text)
                }}
                placeholder={QUESTIONS[0]}
            />
            {!text && !ask.data && (
                <div className="flex flex-wrap gap-1.5">
                    {QUESTIONS.map((question) => (
                        <button
                            key={question}
                            type="button"
                            onClick={() => submit(question)}
                            className="min-h-8 rounded-full border bg-card px-3 text-left text-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            {question}
                        </button>
                    ))}
                </div>
            )}
            <FormError>{ask.error?.message}</FormError>
            {ask.isPending ? (
                <Waiting label="Working it out" />
            ) : (
                <Button className="w-full" disabled={!text.trim()}>
                    Ask
                </Button>
            )}
            {ask.data && (
                <div
                    role="status"
                    className="whitespace-pre-line rounded-md bg-brand-soft p-4 text-sm leading-6 [overflow-wrap:anywhere]"
                >
                    {ask.data}
                </div>
            )}
        </form>
    )
}

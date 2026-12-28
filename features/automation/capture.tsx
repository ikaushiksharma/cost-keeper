'use client'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Camera, Layers, MessageCircle, WifiOff, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
    Dialog,
    DialogContent,
    DialogTitle,
    DialogDescription,
} from '@/components/ui/dialog'
import { field } from '@/features/planning/plan'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { useGetAccounts } from '@/features/accounts/api/use-get-accounts'
import { useGetSettings } from '@/features/settings/api/use-get-settings'
import {
    type Draft,
    type Scan,
    drafts,
    imageType,
    ruleCategory,
} from '@/lib/automation'
import { client } from '@/lib/hono'
import { ensureOk } from '@/lib/api-error'
import { convertAmountToMilliunits } from '@/lib/utils'
import { useOffline } from './offline'
import { useRules } from './rules'

type Source = 'batch' | 'receipt' | 'offline'
export type Review = { source: Source; rows: Draft[] }
const names = {
    receipt: 'Scan receipt',
    batch: 'Add several',
    ask: 'Ask about spending',
}

async function photo(file: File): Promise<Scan> {
    if (!imageType.safeParse(file.type).success || file.size > 12000000)
        throw Error('Choose a JPEG, PNG or WebP under 12 MB.')
    const bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    const factor = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.max(1, Math.round(bitmap.width * factor))
    canvas.height = Math.max(1, Math.round(bitmap.height * factor))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('Cannot read this image.')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const data = canvas.toDataURL('image/jpeg', 0.88).split(',')[1]
    if (!data || data.length > 4000000)
        throw Error('Use a smaller image of the receipt.')
    return { mimeType: 'image/jpeg', data }
}

function CaptureInput({
    mode,
    review,
}: {
    mode: keyof typeof names
    review: (r: Review) => void
}) {
    const [text, set] = useState('')
    const [file, pick] = useState<File>()
    const action = useMutation({
        mutationFn: async () => {
            if (mode === 'ask') {
                const r = await client.api.automation.ask.$post({
                    json: { text },
                })
                if (!r.ok) await ensureOk(r, 'Could not answer the question.')
                const result = await r.json()
                if ('data' in result) return result.data
                throw Error('Could not answer.')
            }
            if (mode === 'receipt' && !file) throw Error('Choose a receipt.')
            const r = await client.api.automation.preview.$post({
                json: file ? { image: await photo(file) } : { message: text },
            })
            if (!r.ok) await ensureOk(r, 'Could not read entries.')
            const result = await r.json()
            if ('data' in result && result.data)
                review({ source: mode, rows: result.data })
            return ''
        },
    })
    return (
        <form
            className="space-y-3 min-w-0"
            onSubmit={(e) => {
                e.preventDefault()
                action.mutate()
            }}
        >
            {mode === 'receipt' ? (
                <input
                    type="file"
                    required
                    aria-label="Receipt image"
                    accept="image/jpeg,image/png,image/webp"
                    className="w-full text-sm"
                    onChange={(e) => {
                        action.reset()
                        pick(e.target.files?.[0])
                    }}
                />
            ) : (
                <textarea
                    className="resize-y w-full rounded-md border bg-background p-3 text-sm"
                    rows={mode === 'ask' ? 2 : 4}
                    required
                    aria-label={mode === 'ask' ? 'Question' : 'Transactions'}
                    maxLength={mode === 'ask' ? 500 : 4000}
                    value={text}
                    onChange={(e) => {
                        set(e.target.value)
                        action.reset()
                    }}
                    placeholder={
                        mode === 'ask'
                            ? 'How much did I spend on food last month?'
                            : 'Coffee 90, taxi 250 and lunch 180 yesterday'
                    }
                />
            )}
            <Button
                className="w-full"
                disabled={action.isPending || (!file && !text.trim())}
            >
                {action.isPending
                    ? 'Reading…'
                    : mode === 'ask'
                      ? 'Ask'
                      : 'Preview entries'}
            </Button>
            {action.error && (
                <p role="alert" className="text-sm text-expense">
                    {action.error.message}
                </p>
            )}
            {action.data && (
                <div
                    role="status"
                    className="whitespace-pre-line rounded-md bg-muted p-4 text-sm leading-6 [overflow-wrap:anywhere]"
                >
                    {action.data}
                </div>
            )}
        </form>
    )
}

function ReviewEntries({
    initial,
    finish,
    discard,
}: {
    initial: Review
    finish: (rows: Draft[]) => void
    discard: (row: Draft) => void
}) {
    const [rows, set] = useState(initial.rows)
    const cache = useQueryClient()
    const accounts = useGetAccounts()
    const cats = useGetCategories()
    const save = useMutation({
        mutationFn: async () => {
            const r = await client.api.automation.confirm.$post({
                json: { rows, source: initial.source },
            })
            if (!r.ok) await ensureOk(r, 'Check the entries and retry.')
            const result = await r.json()
            if (!('created' in result)) throw Error('Could not save entries.')
            return result.created
        },
        onSuccess: (created) => {
            cache.invalidateQueries({ queryKey: ['transactions'] })
            cache.invalidateQueries({ queryKey: ['summary'] })
            toast.success(
                created
                    ? `Saved ${created} of ${rows.length} · previously saved entries skipped`
                    : 'Already saved. No duplicates added.'
            )
            finish(rows)
        },
    })
    const change = (id: string, fields: Partial<Draft>) =>
        set(rows.map((r) => (r.id === id ? { ...r, ...fields } : r)))
    return (
        <form
            className="min-w-0 space-y-3"
            onSubmit={(e) => {
                e.preventDefault()
                if (drafts.safeParse(rows).success) save.mutate()
            }}
        >
            {rows.map((r, i) => (
                <fieldset
                    disabled={save.isPending}
                    className="grid grid-cols-2 gap-3 rounded-lg border p-3 min-w-0 text-sm [&>label]:min-w-0"
                    key={r.id}
                >
                    <div className="col-span-2 flex justify-between items-center">
                        <strong>Entry {i + 1}</strong>
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={`Remove entry ${i + 1}`}
                            onClick={() => {
                                if (
                                    initial.source === 'offline' &&
                                    !confirm(
                                        'Delete this draft from the device?'
                                    )
                                )
                                    return
                                discard(r)
                                set(rows.filter((v) => v.id !== r.id))
                            }}
                        >
                            <Trash2 className="size-4" />
                        </Button>
                    </div>
                    <label className="col-span-2">
                        Payee
                        <input
                            className={field}
                            required
                            maxLength={150}
                            value={r.payee}
                            onChange={(e) =>
                                change(r.id, { payee: e.target.value })
                            }
                        />
                    </label>
                    <label>
                        Amount ₹
                        <input
                            className={field}
                            required
                            type="number"
                            min="-2147483.647"
                            max="2147483.647"
                            step=".001"
                            defaultValue={r.amount / 1000}
                            onChange={(e) =>
                                change(r.id, {
                                    amount: convertAmountToMilliunits(
                                        Number(e.target.value)
                                    ),
                                })
                            }
                        />
                    </label>
                    <label>
                        Date
                        <input
                            type="date"
                            className={field}
                            required
                            value={r.date}
                            onChange={(e) =>
                                change(r.id, { date: e.target.value })
                            }
                        />
                    </label>
                    <label>
                        Account
                        <select
                            className={field}
                            required
                            value={r.accountId}
                            onChange={(e) =>
                                change(r.id, { accountId: e.target.value })
                            }
                        >
                            <option value="">Choose…</option>
                            {accounts.data?.map((a) => (
                                <option key={a.id} value={a.id}>
                                    {a.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label>
                        Category
                        <select
                            className={field}
                            required
                            value={r.categoryId}
                            onChange={(e) =>
                                change(r.id, { categoryId: e.target.value })
                            }
                        >
                            <option value="">Choose…</option>
                            {cats.data?.map((a) => (
                                <option key={a.id} value={a.id}>
                                    {a.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="col-span-2">
                        Notes
                        <input
                            maxLength={500}
                            className={field}
                            value={r.notes}
                            onChange={(e) =>
                                change(r.id, { notes: e.target.value })
                            }
                        />
                    </label>
                </fieldset>
            ))}
            <div className="sticky bottom-0 bg-card py-2">
                {save.error && (
                    <p role="alert" className="text-sm text-expense mb-2">
                        {save.error.message}
                    </p>
                )}
                {!drafts.safeParse(rows).success && (
                    <p className="text-sm text-expense">
                        Enter a valid date, payee and nonzero amount for each
                        entry.
                    </p>
                )}
                <Button
                    className="w-full"
                    disabled={save.isPending || !drafts.safeParse(rows).success}
                >
                    Save {rows.length} {rows.length === 1 ? 'entry' : 'entries'}
                </Button>
            </div>
        </form>
    )
}

export function CaptureTools({
    review,
    onReview,
}: {
    review: Review | null
    onReview: (r: Review | null) => void
}) {
    const [mode, select] = useState<keyof typeof names | null>(null)
    const offline = useOffline()
    const rules = useRules()
    const defaults = useGetSettings()
    const close = () => {
        select(null)
        onReview(null)
    }
    const queued = offline.rows.slice(0, 25)
    return (
        <div className="flex flex-wrap gap-1.5">
            {offline.online && (
                <>
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => select('batch')}
                    >
                        <Layers className="size-4" />
                        Add several
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => select('receipt')}
                    >
                        <Camera className="size-4" />
                        Scan receipt
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => select('ask')}
                    >
                        <MessageCircle className="size-4" />
                        Ask
                    </Button>
                </>
            )}
            <Button asChild size="sm" variant="ghost">
                <a href="/capture.html">
                    <WifiOff className="size-4" />
                    Offline entry
                </a>
            </Button>
            {queued.length > 0 && (
                <Button
                    type="button"
                    size="sm"
                    disabled={!offline.online}
                    onClick={() =>
                        onReview({
                            source: 'offline',
                            rows: queued.map((r) => ({
                                ...r,
                                accountId:
                                    defaults.data?.defaultAccountId || '',
                                categoryId:
                                    ruleCategory(r.payee, rules.data || []) ||
                                    defaults.data?.defaultCategoryId ||
                                    '',
                            })),
                        })
                    }
                >
                    Review drafts ({queued.length})
                </Button>
            )}
            <Dialog
                open={!!review || !!mode}
                onOpenChange={(open) => {
                    if (!open) close()
                }}
            >
                <DialogContent className="max-h-[88dvh] w-[calc(100%-1.5rem)] rounded-lg overflow-y-auto p-4 sm:p-6 grid-cols-[minmax(0,1fr)]">
                    <DialogTitle>
                        {review ? 'Review transactions' : mode && names[mode]}
                    </DialogTitle>
                    <DialogDescription>
                        {review
                            ? 'Check each entry. Expenses are negative and income is positive.'
                            : mode === 'ask'
                              ? 'Ask about income, spending, merchants, goals or bills. Gemini interprets your question. CostKeeper calculates the answer across all accounts.'
                              : mode === 'receipt'
                                ? 'Choose one INR receipt. Preview sends the image to Gemini for reading. CostKeeper saves only confirmed entries.'
                                : 'Describe up to 25 transactions. Gemini will separate them for review.'}
                    </DialogDescription>
                    {review ? (
                        <ReviewEntries
                            initial={review}
                            discard={(row) => {
                                if (review.source === 'offline')
                                    offline.clear([row])
                                if (review.rows.length === 1) close()
                                else
                                    onReview({
                                        ...review,
                                        rows: review.rows.filter(
                                            (i) => i.id !== row.id
                                        ),
                                    })
                            }}
                            finish={(rows) => {
                                if (review.source === 'offline')
                                    offline.clear(rows)
                                close()
                            }}
                        />
                    ) : (
                        mode && <CaptureInput mode={mode} review={onReview} />
                    )}
                </DialogContent>
            </Dialog>
        </div>
    )
}

'use client'

import { ChevronRight, ReceiptText } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'

import { EmptyState } from '@/components/empty-state'
import { ListCard } from '@/components/list-card'
import { Money } from '@/components/money'
import { Segmented } from '@/components/segmented'
import { shortDay } from '@/lib/days'
import type { Period } from './use-report'

type View = 'merchants' | 'purchases'
const views = [
    { value: 'merchants' as const, label: 'Merchants' },
    { value: 'purchases' as const, label: 'Purchases' },
]

export function Biggest({
    period,
    today,
    accountId,
    className,
}: {
    period: Period
    today: string
    accountId: string
    className?: string
}) {
    const [view, setView] = useState<View>('merchants')
    const account = accountId ? { accountId } : undefined
    const rows =
        view === 'merchants'
            ? period.merchants.map(({ name, value }) => ({
                  id: name,
                  name,
                  value,
                  note: `${Math.round((100 * value) / period.spent)}% of spending`,
                  filters: { from: period.from, to: period.to, q: name },
              }))
            : period.largest.map(({ id, payee, category, net, day }) => ({
                  id,
                  name: payee || category || 'Purchase',
                  value: net,
                  note: [shortDay(day, today), payee && category]
                      .filter(Boolean)
                      .join(' · '),
                  filters: { from: day, to: day, q: payee ?? '' },
              }))
    return (
        <ListCard
            title="Biggest"
            className={className}
            actions={
                <Segmented
                    label="Biggest"
                    value={view}
                    onChange={setView}
                    options={views}
                />
            }
        >
            {!rows.length ? (
                <EmptyState
                    icon={ReceiptText}
                    title="No purchases"
                    description="Where most of your money goes will be listed here."
                />
            ) : (
                <ol className="-my-1 divide-y">
                    {rows.map((row, i) => (
                        <li key={row.id}>
                            <Link
                                href={`/transactions?${new URLSearchParams({
                                    ...row.filters,
                                    ...account,
                                    kind: 'expense',
                                })}`}
                                className="group flex items-center gap-3 rounded-sm py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                                <span className="w-4 text-center text-sm tabular-nums text-muted-foreground">
                                    {i + 1}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-medium">
                                        {row.name}
                                    </span>
                                    <span className="block text-xs text-muted-foreground">
                                        {row.note}
                                    </span>
                                </span>
                                <Money value={row.value} className="text-sm" />
                                <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                            </Link>
                        </li>
                    ))}
                </ol>
            )}
        </ListCard>
    )
}

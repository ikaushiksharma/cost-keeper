import type { ReactNode } from 'react'

import { Money } from '@/components/money'
import { Card } from '@/components/ui/card'
import { Change } from './change'
import type { Period } from './use-report'

type TileProps = {
    label: string
    now: number
    before: number
    better?: 'more' | 'less'
    note: ReactNode
}

const Tile = ({ label, now, before, better, note }: TileProps) => (
    <Card className="min-w-0 space-y-2 p-4 lg:p-5">
        <div className="flex flex-wrap items-center justify-between gap-x-2">
            <h2 className="text-sm font-medium text-muted-foreground">
                {label}
            </h2>
            <Change now={now} before={before} better={better} />
        </div>
        <Money
            value={now}
            className={`block text-lg font-semibold tracking-tight sm:text-2xl ${now < 0 ? 'text-expense' : ''}`}
        />
        <p className="text-xs text-muted-foreground">{note}</p>
    </Card>
)

export function Headlines({
    current,
    prior,
    against,
}: {
    current: Period
    prior: Period
    against: string
}) {
    const before = (value: number) => (
        <>
            <Money value={value} /> in {against}
        </>
    )
    return (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <Tile
                label="Income"
                now={current.income}
                before={prior.income}
                better="more"
                note={before(prior.income)}
            />
            <Tile
                label="Expenses"
                now={current.spent}
                before={prior.spent}
                better="less"
                note={before(prior.spent)}
            />
            <Tile
                label="Kept"
                now={current.net}
                before={prior.net}
                better="more"
                note={
                    current.rate === null
                        ? 'No income in this period'
                        : `${current.rate.toFixed(1)}% of income${prior.rate === null ? '' : `, was ${prior.rate.toFixed(1)}%`}`
                }
            />
            <Tile
                label="Daily average"
                now={current.average}
                before={prior.average}
                better="less"
                note={`${current.noSpend} ${current.noSpend === 1 ? 'day' : 'days'} without spending, was ${prior.noSpend}`}
            />
        </div>
    )
}

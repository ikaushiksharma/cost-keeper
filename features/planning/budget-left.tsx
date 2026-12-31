'use client'

import { PiggyBank } from 'lucide-react'
import Link from 'next/link'

import { Meter } from '@/components/meter'
import { Money, MoneyCounter } from '@/components/money'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { LimitRow, monthElapsed, useLimits } from './limits'
import type { Plan } from './use-plan'

const SHOWN = 3

// What is left of the monthly limits. They cover every account, so this takes
// the plan of all of them.
export function BudgetLeft({ data }: { data: Plan }) {
    const rows = useLimits(data) ?? []
    if (!rows.length)
        return (
            <Card className="flex flex-wrap items-center gap-4 p-5 lg:px-6">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand/10 text-brand">
                    <PiggyBank className="size-5" />
                </span>
                <div className="min-w-0 flex-1 basis-56">
                    <h2 className="text-sm font-medium">
                        How much do you want to spend this month?
                    </h2>
                    <p className="text-sm text-muted-foreground">
                        Set a limit and see here what is left of it.
                    </p>
                </div>
                <Button asChild size="sm">
                    <Link href="/planning">Set a limit</Link>
                </Button>
            </Card>
        )

    const overall = rows.find((row) => !row.limit.categoryId)
    const perCategory = rows.filter((row) => row !== overall)
    const counted = overall ? [overall] : perCategory
    const limit = counted.reduce((sum, row) => sum + row.limit.amount, 0)
    const used = counted.reduce((sum, row) => sum + row.used, 0)
    const left = limit - used
    const elapsed = monthElapsed(data)
    const { days } = data.plan

    return (
        <Card className="grid gap-x-10 gap-y-6 p-5 lg:grid-cols-12 lg:p-6">
            <div
                className={cn(
                    perCategory.length ? 'lg:col-span-5' : 'lg:col-span-12'
                )}
            >
                <div className="flex items-center justify-between gap-4">
                    <h2 className="text-sm font-medium text-muted-foreground">
                        {left < 0 ? 'Over this month’s budget' : 'Budget left'}
                    </h2>
                    <Link
                        href="/planning"
                        className="text-xs font-medium text-brand hover:underline"
                    >
                        Change limits
                    </Link>
                </div>
                <div className="mt-3 text-4xl">
                    <MoneyCounter value={left} />
                </div>
                <p className="mb-5 mt-1.5 text-sm text-muted-foreground">
                    <Money value={used} /> spent of <Money value={limit} />
                    {!overall &&
                        ` across ${perCategory.length} ${perCategory.length === 1 ? 'category' : 'categories'}`}
                </p>
                <Meter
                    label="Monthly budget used"
                    ratio={used / limit}
                    pace={elapsed}
                    fill={left < 0 ? 'bg-expense' : 'bg-foreground'}
                />
                {left > 0 && (
                    <p className="mt-2 text-sm text-muted-foreground">
                        About{' '}
                        <Money
                            value={Math.floor(left / days)}
                            className="font-medium text-foreground"
                        />{' '}
                        a day until the month ends
                    </p>
                )}
            </div>
            {!!perCategory.length && (
                <div className="lg:col-span-7">
                    <ul className="divide-y">
                        {perCategory.slice(0, SHOWN).map((row) => (
                            <LimitRow
                                key={row.limit.id}
                                row={row}
                                elapsed={elapsed}
                            />
                        ))}
                    </ul>
                    {perCategory.length > SHOWN && (
                        <Link
                            href="/planning"
                            className="mt-3 block text-sm font-medium text-brand hover:underline"
                        >
                            See all {perCategory.length} limits
                        </Link>
                    )}
                </div>
            )}
        </Card>
    )
}

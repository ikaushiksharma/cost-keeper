'use client'

import { MoreHorizontal, Plus, Repeat } from 'lucide-react'
import { useState } from 'react'

import { CategoryIcon } from '@/components/category-icon'
import { EmptyState } from '@/components/empty-state'
import { ListCard } from '@/components/list-card'
import { Money } from '@/components/money'
import { Segmented } from '@/components/segmented'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { useConfirm } from '@/hooks/use-confirm'
import { shortDay } from '@/lib/days'
import { monthlyAmount, repeatLabel } from '@/lib/planning'
import { cn, money } from '@/lib/utils'
import { ScheduleSheet } from './schedule-sheet'
import { type Plan, type PlanRule, useSavePlan } from './use-plan'

type Kind = 'all' | 'subscriptions'
const kinds = [
    { value: 'all' as const, label: 'All' },
    { value: 'subscriptions' as const, label: 'Subscriptions' },
]

const hasEnded = (rule: PlanRule) => !!rule.until && rule.due > rule.until

function RowMenu({ rule, onEdit }: { rule: PlanRule; onEdit: () => void }) {
    const save = useSavePlan()
    const [ConfirmDialog, confirm] = useConfirm(
        `Remove ${rule.name}?`,
        'No more payments will be recorded. Earlier ones stay in your history.',
        { confirmLabel: 'Remove', destructive: true }
    )
    const act = (action: 'skip' | 'pause' | 'resume' | 'delete') =>
        save.mutate({ id: rule.id, revision: rule.revision, action })

    return (
        <>
            <ConfirmDialog />
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button
                        variant="ghost"
                        className="size-8 shrink-0 p-0"
                        aria-label={`Actions for ${rule.name}`}
                        disabled={save.isPending}
                    >
                        <MoreHorizontal className="size-4" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={onEdit}>Edit</DropdownMenuItem>
                    {!hasEnded(rule) && (
                        <>
                            {!rule.paused && (
                                <DropdownMenuItem onSelect={() => act('skip')}>
                                    Skip next
                                </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                                onSelect={() =>
                                    act(rule.paused ? 'resume' : 'pause')
                                }
                            >
                                {rule.paused ? 'Resume' : 'Pause'}
                            </DropdownMenuItem>
                        </>
                    )}
                    <DropdownMenuItem
                        className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                        onSelect={async () => {
                            if (await confirm()) act('delete')
                        }}
                    >
                        Remove
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </>
    )
}

export function Schedules({
    data,
    className,
}: {
    data: Plan
    className?: string
}) {
    // null opens an empty form, undefined keeps it closed.
    const [editing, setEditing] = useState<PlanRule | null>()
    const [kind, setKind] = useState<Kind>('all')
    const categories = useGetCategories()

    const active = data.rules
        .map((entry) => entry.rule)
        .filter((rule) => !rule.paused && !hasEnded(rule) && rule.amount < 0)
    const perMonth = (rules: PlanRule[]) =>
        -rules.reduce((total, rule) => total + monthlyAmount(rule), 0)
    const subscriptions = active.filter((rule) => rule.subscription)
    const rows = data.rules.filter(
        ({ rule }) => kind === 'all' || rule.subscription
    )
    const add = (
        <Button size="sm" onClick={() => setEditing(null)}>
            <Plus className="size-4" /> New schedule
        </Button>
    )

    return (
        <>
            {editing !== undefined && (
                <ScheduleSheet
                    rule={editing}
                    now={data.now}
                    configured={data.automationConfigured}
                    onClose={() => setEditing(undefined)}
                />
            )}
            <ListCard
                title="Recurring"
                count={data.rules.length}
                actions={data.rules.length > 0 && add}
                className={className}
            >
                {!data.rules.length ? (
                    <EmptyState
                        icon={Repeat}
                        title="No recurring payments yet"
                        description="Add rent, salary or a subscription once and it’s ready to record each time."
                        action={add}
                    />
                ) : (
                    <>
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
                            <p className="text-sm text-muted-foreground">
                                About{' '}
                                <span className="font-medium text-foreground">
                                    {money(
                                        perMonth(
                                            kind === 'all'
                                                ? active
                                                : subscriptions
                                        )
                                    )}
                                </span>{' '}
                                a month
                            </p>
                            {data.rules.some(
                                ({ rule }) => rule.subscription
                            ) && (
                                <Segmented
                                    label="Show"
                                    value={kind}
                                    onChange={setKind}
                                    options={kinds}
                                />
                            )}
                        </div>
                        <ul className="divide-y border-t">
                            {rows.map(({ rule, account }) => {
                                const idle = rule.paused || hasEnded(rule)
                                return (
                                    <li
                                        key={rule.id}
                                        className="flex items-center gap-3 py-3 last:pb-0"
                                    >
                                        <CategoryIcon
                                            {...categories.data?.find(
                                                (c) => c.id === rule.categoryId
                                            )}
                                            name={rule.name}
                                            className={cn(idle && 'opacity-50')}
                                        />
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2 text-sm font-medium">
                                                <span className="truncate">
                                                    {rule.name}
                                                </span>
                                                {idle && (
                                                    <Badge variant="secondary">
                                                        {rule.paused
                                                            ? 'Paused'
                                                            : 'Ended'}
                                                    </Badge>
                                                )}
                                            </div>
                                            <p className="text-xs text-muted-foreground">
                                                {repeatLabel(rule)}
                                                {!idle &&
                                                    ` · ${rule.automatic ? 'Automatic, ' : ''}${shortDay(rule.due, data.now)}`}
                                                {` · ${account}`}
                                            </p>
                                        </div>
                                        <Money
                                            signed
                                            value={rule.amount}
                                            className="text-sm"
                                        />
                                        <RowMenu
                                            rule={rule}
                                            onEdit={() => setEditing(rule)}
                                        />
                                    </li>
                                )
                            })}
                        </ul>
                    </>
                )}
            </ListCard>
        </>
    )
}

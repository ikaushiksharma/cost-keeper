'use client'

import type { ColumnDef } from '@tanstack/react-table'
import type { InferResponseType } from 'hono'

import { SortHeader } from '@/components/sort-header'
import { Checkbox } from '@/components/ui/checkbox'
import type { client } from '@/lib/hono'
import Link from 'next/link'
import { Money } from '@/components/money'
import { ACCOUNT_ICONS } from '@/features/accounts/account-types'
import { cn } from '@/lib/utils'
import { Actions } from './actions'

export type ResponseType = InferResponseType<
    typeof client.api.accounts.$get,
    200
>['data'][0]

// Everything the account ever held, not just this month.
const transactionsHref = ({ id, firstDay }: ResponseType) =>
    `/transactions?${new URLSearchParams({
        accountId: id,
        ...(firstDay && { from: firstDay }),
    })}`

export const columns: ColumnDef<ResponseType>[] = [
    {
        id: 'select',
        header: ({ table }) => (
            <Checkbox
                checked={
                    table.getIsAllPageRowsSelected() ||
                    (table.getIsSomePageRowsSelected() && 'indeterminate')
                }
                onCheckedChange={(value) =>
                    table.toggleAllPageRowsSelected(!!value)
                }
                aria-label="Select all"
            />
        ),
        cell: ({ row }) => (
            <Checkbox
                checked={row.getIsSelected()}
                onCheckedChange={(value) => row.toggleSelected(!!value)}
                aria-label="Select row"
            />
        ),
        enableSorting: false,
        enableHiding: false,
    },
    {
        accessorKey: 'name',
        cell: ({ row: { original: account } }) => {
            const Icon = ACCOUNT_ICONS[account.type]
            const tags = [
                account.type,
                account.archived && 'Archived',
                account.excludeFromHome && 'Not on overview',
            ].filter(Boolean)
            return (
                <div className="flex items-center gap-3">
                    <span
                        aria-hidden
                        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand max-sm:hidden"
                    >
                        <Icon className="size-4" />
                    </span>
                    <div className="min-w-0 max-w-[calc(100vw-17.5rem)] sm:max-w-md">
                        <Link
                            href={transactionsHref(account)}
                            className="block truncate font-medium underline-offset-4 hover:underline"
                        >
                            {account.name}
                        </Link>
                        <span className="block truncate text-xs text-muted-foreground">
                            {tags.join(' · ')}
                        </span>
                    </div>
                </div>
            )
        },
        header: ({ column }) => <SortHeader column={column} label="Name" />,
    },
    {
        accessorKey: 'balance',
        header: ({ column }) => (
            <div className="flex justify-end">
                <SortHeader column={column} label="Balance" />
            </div>
        ),
        cell: ({ row: { original: account } }) => (
            <div className="text-right">
                <Money
                    value={account.balance}
                    className={cn(
                        'font-medium',
                        account.balance < 0 && 'text-expense'
                    )}
                />
                {account.opening !== 0 && (
                    <span className="block text-xs text-muted-foreground max-sm:hidden">
                        Started at <Money value={account.opening} />
                    </span>
                )}
            </div>
        ),
    },
    {
        id: 'actions',
        header: () => <span className="sr-only">Actions</span>,
        size: 48,
        cell: ({ row: { original: account } }) => (
            <Actions id={account.id} href={transactionsHref(account)} />
        ),
    },
]

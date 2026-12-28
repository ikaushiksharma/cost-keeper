'use client'

import type { ColumnDef } from '@tanstack/react-table'
import type { InferResponseType } from 'hono'

import { SortHeader } from '@/components/sort-header'
import { Checkbox } from '@/components/ui/checkbox'
import type { client } from '@/lib/hono'
import Link from 'next/link'
import { formatCurrency } from '@/lib/utils'
import { Actions } from './actions'

export type ResponseType = InferResponseType<
    typeof client.api.accounts.$get,
    200
>['data'][0]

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
        cell: ({ row }) => (
            <>
                <Link
                    href={
                        '/transactions?accountId=' +
                        encodeURIComponent(row.original.id) +
                        (row.original.firstDay
                            ? `&from=${row.original.firstDay}`
                            : '')
                    }
                    className="underline"
                >
                    {row.original.name}
                </Link>
                <span className="block text-xs text-muted-foreground">
                    {row.original.type}{' '}
                    {row.original.archived ? '· Archived' : ''}
                </span>
                {row.original.excludeFromHome && (
                    <span className="ml-2 text-xs text-muted-foreground">
                        Excluded from homepage
                    </span>
                )}
            </>
        ),
        header: ({ column }) => <SortHeader column={column} label="Name" />,
    },
    {
        accessorKey: 'balance',
        header: ({ column }) => <SortHeader column={column} label="Balance" />,
        cell: ({ row: { original: a } }) => (
            <div className="tabular-nums font-medium">
                {formatCurrency(a.balance / 1000)}
                <span className="block text-xs text-muted-foreground">
                    Opening {formatCurrency(a.opening / 1000)}
                </span>
            </div>
        ),
    },
    {
        id: 'actions',
        size: 48,
        cell: ({ row }) => <Actions id={row.original.id} />,
    },
]

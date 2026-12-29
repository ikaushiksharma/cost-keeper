'use client'

import { Download } from 'lucide-react'
import { unparse } from 'papaparse'
import { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { dayOf } from '@/lib/days'
import {
    ledgerPage,
    type useGetTransactions,
} from '../api/use-get-transactions'
import type { Row } from './transaction-rows'

type Scope = ReturnType<typeof useGetTransactions>['scope']
type Format = 'csv' | 'json'

async function everyRow(scope: Scope) {
    const rows: Row[] = []
    let offset: number | null = 0
    while (offset !== null) {
        const page = await ledgerPage(scope, offset, 500)
        rows.push(...page.data)
        offset = page.nextOffset ?? null
    }
    return rows.map((r) => ({
        date: dayOf(r.date),
        payee: r.payee,
        amount: r.amount / 1000,
        category: r.category,
        account: r.account,
        notes: r.notes,
        goal: r.goal,
        linkedId: r.linkedId,
        source: r.source,
        id: r.id,
        timestamp: r.date,
    }))
}

function saveFile(content: string, format: Format) {
    const type =
        format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json'
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([content], { type }))
    link.download = `transactions.${format}`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export function ExportMenu({ scope }: { scope: Scope }) {
    const [busy, setBusy] = useState(false)
    const download = async (format: Format) => {
        setBusy(true)
        try {
            const rows = await everyRow(scope)
            if (!rows.length) return toast.error('No matching transactions.')
            saveFile(
                format === 'csv'
                    ? unparse(rows, { escapeFormulae: true })
                    : JSON.stringify(rows, null, 2),
                format
            )
        } catch {
            toast.error('Export failed. Please retry.')
        } finally {
            setBusy(false)
        }
    }
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    variant="outline"
                    disabled={busy}
                    aria-label="Export"
                    className="max-sm:w-10 max-sm:px-0"
                >
                    <Download className="size-4" />
                    <span className="hidden sm:inline">
                        {busy ? 'Exporting…' : 'Export'}
                    </span>
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => download('csv')}>
                    Export CSV
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => download('json')}>
                    Export JSON
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    )
}

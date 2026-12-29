import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

type DisclosureProps = {
    summary: ReactNode
    defaultOpen?: boolean
    children: ReactNode
    className?: string
}

export const Disclosure = ({
    summary,
    defaultOpen,
    children,
    className,
}: DisclosureProps) => (
    <details open={defaultOpen} className={cn('group text-sm', className)}>
        <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-sm py-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-4 shrink-0 transition-transform group-open:rotate-90" />
            {summary}
        </summary>
        <div className="pt-2">{children}</div>
    </details>
)

import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { LogoMark } from './logo'

type MessagePageProps = {
    icon: LucideIcon
    title: string
    description: string
    action: ReactNode
}

// For when there is no screen to show: offline, not found, broken.
export const MessagePage = ({
    icon: Icon,
    title,
    description,
    action,
}: MessagePageProps) => (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-background px-4 py-12">
        <div className="flex max-w-sm flex-col items-center text-center">
            <LogoMark className="size-10" />
            <div className="mt-8 flex size-11 items-center justify-center rounded-full bg-muted">
                <Icon className="size-5 text-muted-foreground" />
            </div>
            <h1 className="mt-4 text-2xl font-semibold tracking-tight">
                {title}
            </h1>
            <p className="mt-2 text-muted-foreground">{description}</p>
            <div className="mt-6">{action}</div>
        </div>
    </main>
)

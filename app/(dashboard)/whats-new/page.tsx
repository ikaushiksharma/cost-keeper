import { ArrowRight } from 'lucide-react'
import Link from 'next/link'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { links } from '@/config'
import { MarkSeen } from '@/features/releases/announcement'
import { type ReleasePart, releases } from '@/lib/releases'

const Part = ({ title, icon, href, open, points }: ReleasePart) => (
    <Card className="flex flex-col p-5 lg:p-6">
        <h3 className="flex items-center gap-3 font-semibold">
            <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-base"
            >
                {icon}
            </span>
            {title}
        </h3>
        <ul className="mt-4 list-disc space-y-2 pl-4 text-sm text-muted-foreground marker:text-brand">
            {points.map((point) => (
                <li key={point}>{point}</li>
            ))}
        </ul>
        {href && (
            <div className="mt-auto pt-4">
                <Button asChild variant="outline" size="sm">
                    <Link href={href}>{open}</Link>
                </Button>
            </div>
        )}
    </Card>
)

export default function WhatsNewPage() {
    return (
        <div className="space-y-10">
            <MarkSeen />
            {releases.map((release) => (
                <article
                    key={release.version}
                    className="space-y-4 lg:space-y-6"
                >
                    <Card className="grid gap-6 p-5 lg:grid-cols-2 lg:gap-10 lg:p-6">
                        <div>
                            <p className="text-sm text-muted-foreground">
                                Version {release.version} · {release.month}
                            </p>
                            <h2 className="mt-1.5 text-balance text-xl font-semibold tracking-tight lg:text-2xl">
                                {release.title}
                            </h2>
                            <p className="mt-2 text-pretty text-sm text-muted-foreground">
                                {release.summary}
                            </p>
                        </div>
                        <div>
                            <h3 className="text-sm font-semibold">
                                Worth doing first
                            </h3>
                            <ul className="mt-1 divide-y">
                                {release.first.map(({ text, href, open }) => (
                                    <li
                                        key={href}
                                        className="flex items-center justify-between gap-4 py-3 text-sm last:pb-0"
                                    >
                                        <span className="text-muted-foreground">
                                            {text}
                                        </span>
                                        <Button
                                            asChild
                                            variant="outline"
                                            size="icon"
                                            className="shrink-0"
                                        >
                                            <Link href={href} aria-label={open}>
                                                <ArrowRight className="size-4" />
                                            </Link>
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </Card>
                    <div className="grid gap-4 md:grid-cols-2 lg:gap-6">
                        {release.parts.map((part) => (
                            <Part key={part.title} {...part} />
                        ))}
                    </div>
                </article>
            ))}
            <p className="text-sm text-muted-foreground">
                Earlier versions are{' '}
                <a
                    href={links.releases}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-foreground underline underline-offset-4"
                >
                    on GitHub
                </a>
                .
            </p>
        </div>
    )
}

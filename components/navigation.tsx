'use client'

import {
    ArrowLeftRight,
    ChartColumn,
    CalendarDays,
    Ellipsis,
    LayoutGrid,
    type LucideIcon,
    Settings,
    Shapes,
    Target,
    WalletCards,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

type Route = {
    href: string
    label: string
    icon: LucideIcon
    // Four tabs fit comfortably on a phone. The rest sit behind More.
    tab?: string
}

const routes: Route[] = [
    { href: '/', label: 'Overview', icon: LayoutGrid, tab: 'Overview' },
    {
        href: '/transactions',
        label: 'Transactions',
        icon: ArrowLeftRight,
        tab: 'History',
    },
    { href: '/reports', label: 'Reports', icon: ChartColumn },
    { href: '/planning', label: 'Plan', icon: CalendarDays, tab: 'Plan' },
    { href: '/goals', label: 'Goals', icon: Target, tab: 'Goals' },
    { href: '/accounts', label: 'Accounts', icon: WalletCards },
    { href: '/categories', label: 'Categories', icon: Shapes },
    { href: '/settings', label: 'Settings', icon: Settings },
]

const isActiveRoute = (pathname: string, href: string) =>
    href === '/' ? pathname === '/' : pathname.startsWith(href)

// Desktop: inline pill nav inside the top bar. Rendered with CSS breakpoints
// (not a JS media query) so there is no layout flash on first paint.
export const Navigation = () => {
    const pathname = usePathname()

    return (
        <nav aria-label="Main" className="hidden lg:flex items-center gap-1">
            {routes.map((route) => {
                const active = isActiveRoute(pathname, route.href)
                return (
                    <Link
                        key={route.href}
                        href={route.href}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                            'h-9 rounded-full px-2.5 inline-flex items-center text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            active
                                ? 'bg-primary text-primary-foreground'
                                : 'text-muted-foreground hover:text-foreground hover:bg-accent'
                        )}
                    >
                        {route.label}
                    </Link>
                )
            })}
        </nav>
    )
}

const tabClass = (active: boolean) =>
    cn(
        'flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        active ? 'text-foreground' : 'text-muted-foreground'
    )

const TabIcon = ({
    icon: Icon,
    active,
}: {
    icon: LucideIcon
    active: boolean
}) => (
    <span
        className={cn(
            'flex h-7 w-12 items-center justify-center rounded-full transition-colors',
            active && 'bg-brand-soft text-brand'
        )}
    >
        <Icon className="size-[18px]" strokeWidth={2} />
    </span>
)

const tabs = routes.filter((route) => route.tab)
const more = routes.filter((route) => !route.tab)

export const MobileNavigation = () => {
    const pathname = usePathname()
    const inMore = more.some((route) => isActiveRoute(pathname, route.href))

    return (
        <nav
            aria-label="Main"
            className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t bg-background/90 backdrop-blur-lg pb-[env(safe-area-inset-bottom)]"
        >
            <ul className="grid grid-cols-5">
                {tabs.map((route) => {
                    const active = isActiveRoute(pathname, route.href)
                    return (
                        <li key={route.href}>
                            <Link
                                href={route.href}
                                aria-current={active ? 'page' : undefined}
                                className={tabClass(active)}
                            >
                                <TabIcon icon={route.icon} active={active} />
                                {route.tab}
                            </Link>
                        </li>
                    )
                })}
                <li>
                    <DropdownMenu>
                        <DropdownMenuTrigger className={tabClass(inMore)}>
                            <TabIcon icon={Ellipsis} active={inMore} />
                            More
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                            side="top"
                            align="end"
                            collisionPadding={12}
                            className="w-48"
                        >
                            {more.map((route) => {
                                const active = isActiveRoute(
                                    pathname,
                                    route.href
                                )
                                return (
                                    <DropdownMenuItem key={route.href} asChild>
                                        <Link
                                            href={route.href}
                                            aria-current={
                                                active ? 'page' : undefined
                                            }
                                            className={cn(
                                                'gap-3 py-2.5',
                                                active && 'text-brand'
                                            )}
                                        >
                                            <route.icon className="size-4" />
                                            {route.label}
                                        </Link>
                                    </DropdownMenuItem>
                                )
                            })}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </li>
            </ul>
        </nav>
    )
}

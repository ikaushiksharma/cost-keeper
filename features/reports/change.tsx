import { cn } from '@/lib/utils'

// Tiny starting amounts make percentages meaningless, so past this they read
// as a multiple instead of '+2729.5%'.
const MULTIPLE_FROM = 300

function changeLabel(now: number, before: number) {
    if (!before) return now ? 'New' : '—'
    const rate = (100 * (now - before)) / Math.abs(before)
    if (rate >= MULTIPLE_FROM && before > 0)
        return `${Math.round(now / before)}×`
    return `${rate > 0 ? '+' : ''}${rate.toFixed(Math.abs(rate) < 10 ? 1 : 0)}%`
}

type ChangeProps = {
    now: number
    before: number
    // Which direction is good news. Leave out where neither is.
    better?: 'more' | 'less'
    className?: string
}

export const Change = ({ now, before, better, className }: ChangeProps) => {
    const rising = now > before
    const good = better && rising === (better === 'more')
    return (
        <span
            className={cn(
                'whitespace-nowrap text-xs font-medium tabular-nums',
                !better || now === before
                    ? 'text-muted-foreground'
                    : good
                      ? 'text-income'
                      : 'text-expense',
                className
            )}
        >
            {changeLabel(now, before)}
        </span>
    )
}

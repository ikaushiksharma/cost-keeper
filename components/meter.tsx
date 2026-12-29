import { cn } from '@/lib/utils'

type MeterProps = {
    label: string
    // 0 to 1. Anything past 1 fills the bar.
    ratio: number
    // Where steady progress would be today, 0 to 1. Drawn as a tick.
    pace?: number | null
    fill?: string
    className?: string
}

// The one progress bar in the app: income spent, budgets and goals.
export const Meter = ({
    label,
    ratio,
    pace,
    fill = 'bg-brand',
    className,
}: MeterProps) => {
    const percent = Math.max(0, Math.min(ratio, 1)) * 100
    return (
        <div className={cn('relative', className)}>
            {/* biome-ignore lint/a11y/useSemanticElements: native <meter> cannot be styled consistently across browsers. */}
            <div
                role="meter"
                aria-label={label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(percent)}
                className="h-2 overflow-hidden rounded-full bg-brand-soft"
            >
                <div
                    className={cn(
                        'h-full rounded-full transition-[width] duration-700 ease-out',
                        fill
                    )}
                    style={{ width: `${percent}%` }}
                />
            </div>
            {pace != null && (
                <span
                    aria-hidden="true"
                    className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-brand ring-2 ring-card"
                    style={{ left: `${Math.max(0, Math.min(pace, 1)) * 100}%` }}
                />
            )}
        </div>
    )
}

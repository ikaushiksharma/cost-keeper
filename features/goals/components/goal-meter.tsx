import { Meter } from '@/components/meter'
import type { GoalKind, PeriodProgress } from '@/lib/goals'

type GoalMeterProps = {
    kind: GoalKind
    progress: Pick<
        PeriodProgress,
        'ratio' | 'expected' | 'required' | 'health' | 'isCurrent'
    >
    label: string
    className?: string
}

export const GoalMeter = ({
    kind,
    progress,
    label,
    className,
}: GoalMeterProps) => {
    const pace =
        progress.isCurrent && progress.required > 0
            ? progress.expected / progress.required
            : 0
    const bad =
        progress.health === 'behind' ||
        progress.health === 'missed' ||
        progress.health === 'exceeded' ||
        progress.health === 'fast'

    return (
        <Meter
            label={label}
            ratio={progress.ratio}
            pace={pace > 0 && pace < 1 ? pace : null}
            fill={
                bad
                    ? 'bg-expense'
                    : kind === 'allowance'
                      ? 'bg-foreground'
                      : 'bg-brand'
            }
            className={className}
        />
    )
}

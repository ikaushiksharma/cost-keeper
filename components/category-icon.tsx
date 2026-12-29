import { cn } from '@/lib/utils'

type CategoryIconProps = {
    name?: string | null
    icon?: string | null
    color?: string | null
    className?: string
}

// The category's emoji, or its first letter, on a tint of its own colour.
export const CategoryIcon = ({
    name,
    icon,
    color,
    className,
}: CategoryIconProps) => (
    <span
        aria-hidden
        className={cn(
            'flex size-9 shrink-0 select-none items-center justify-center rounded-full bg-muted text-sm font-medium text-muted-foreground',
            className
        )}
        style={
            color
                ? {
                      backgroundColor: `color-mix(in srgb, ${color} 18%, transparent)`,
                      color: `color-mix(in srgb, ${color} 70%, hsl(var(--foreground)))`,
                  }
                : undefined
        }
    >
        {icon || name?.trim().charAt(0).toUpperCase() || '?'}
    </span>
)

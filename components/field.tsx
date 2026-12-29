import { type ReactNode, useId } from 'react'

import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

type FieldProps = {
    label: string
    hint?: ReactNode
    className?: string
    // The control receives the id its label points at.
    children: (id: string) => ReactNode
}

export const Field = ({ label, hint, className, children }: FieldProps) => {
    const id = useId()
    return (
        <div className={cn('min-w-0 space-y-2', className)}>
            <Label htmlFor={id}>{label}</Label>
            {children(id)}
            {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
    )
}

export const FormError = ({ children }: { children?: ReactNode }) =>
    children ? (
        <p role="alert" className="text-sm text-expense">
            {children}
        </p>
    ) : null

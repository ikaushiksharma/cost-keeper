import { useId } from 'react'

import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'

type SwitchRowProps = {
    label: string
    hint: string
    checked: boolean
    onChange: (checked: boolean) => void
    disabled?: boolean
}

export const SwitchRow = ({
    label,
    hint,
    checked,
    onChange,
    disabled,
}: SwitchRowProps) => {
    const id = useId()
    return (
        <div className="flex items-start justify-between gap-4 p-4">
            <div className="space-y-1">
                <Label htmlFor={id}>{label}</Label>
                <p className="text-sm text-muted-foreground">{hint}</p>
            </div>
            <Switch
                id={id}
                checked={checked}
                onCheckedChange={onChange}
                disabled={disabled}
            />
        </div>
    )
}

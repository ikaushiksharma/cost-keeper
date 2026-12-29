'use client'

import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

type SearchInputProps = {
    label: string
    placeholder?: string
    value: string
    onChange: (value: string) => void
    className?: string
}

// Reports what was typed once typing pauses, so each word is one request.
export function SearchInput({
    label,
    placeholder,
    value,
    onChange,
    className,
}: SearchInputProps) {
    const [text, setText] = useState(value)
    const reported = useRef(value)
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

    // Follow changes from outside, such as clearing all filters, but not our
    // own report coming back while more is being typed.
    useEffect(() => {
        if (value === reported.current) return
        clearTimeout(timer.current)
        reported.current = value
        setText(value)
    }, [value])
    useEffect(() => () => clearTimeout(timer.current), [])

    return (
        <div className={cn('relative', className)}>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
                type="search"
                maxLength={200}
                aria-label={label}
                placeholder={placeholder}
                className="pl-9"
                value={text}
                onChange={(event) => {
                    const next = event.target.value
                    setText(next)
                    clearTimeout(timer.current)
                    timer.current = setTimeout(() => {
                        reported.current = next
                        onChange(next)
                    }, 250)
                }}
            />
        </div>
    )
}

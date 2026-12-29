'use client'

import Counter from '@/components/react-bits/counter'
import { cn, money } from '@/lib/utils'

type MoneyProps = {
    // Milliunits, as stored.
    value: number
    className?: string
}

// Set `signed` in lists that mix income and expenses.
export const Money = ({
    value,
    signed,
    className,
}: MoneyProps & { signed?: boolean }) => (
    <span
        className={cn(
            'whitespace-nowrap font-mono tabular-nums',
            signed && value > 0 && 'text-income',
            className
        )}
    >
        {signed && value > 0 && '+'}
        {money(value)}
    </span>
)

const RUPEES = {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
} as const

// The headline figure of a page. Its digits roll only when the amount changes,
// for example after recording a payment or switching account.
export const MoneyCounter = ({ value, className }: MoneyProps) => (
    <Counter
        value={value / 1000}
        locale="en-IN"
        format={RUPEES}
        intro={false}
        motionBlur={false}
        duration={0.45}
        bounce={0}
        stagger={0.02}
        fontSize="inherit"
        fontWeight={600}
        className={cn(
            'font-mono leading-tight tracking-tight',
            value < 0 && '!text-expense',
            className
        )}
    />
)

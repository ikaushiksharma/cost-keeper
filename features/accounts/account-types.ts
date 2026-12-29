import {
    Banknote,
    CreditCard,
    HandCoins,
    Landmark,
    type LucideIcon,
    PiggyBank,
    TrendingUp,
    Wallet,
} from 'lucide-react'

import type { accountTypes } from '@/db/schema'

export const ACCOUNT_ICONS: Record<(typeof accountTypes)[number], LucideIcon> =
    {
        Bank: Landmark,
        Savings: PiggyBank,
        Cash: Banknote,
        'Credit card': CreditCard,
        Loan: HandCoins,
        Investment: TrendingUp,
        Other: Wallet,
    }

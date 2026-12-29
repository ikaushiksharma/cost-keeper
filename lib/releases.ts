// What people see on the What's new page, newest first. The notes on GitHub
// (docs/releases) also say what to do before deploying.

export type ReleasePart = {
    title: string
    icon: string
    href?: string
    open?: string
    points: string[]
}

export type Release = {
    version: string
    month: string
    title: string
    summary: string
    // Worth doing once after the update.
    first: { text: string; href: string; open: string }[]
    parts: ReleasePart[]
}

export const releases: [Release, ...Release[]] = [
    {
        version: '2.0',
        month: 'December 2026',
        title: 'Plan ahead, and keep going offline',
        summary:
            'Bills, budgets, account balances and reports join your transactions, and the whole app now works without internet.',
        first: [
            {
                text: 'Give each account an opening balance. Until you do, balances start from zero.',
                href: '/accounts',
                open: 'Open accounts',
            },
            {
                text: 'Add your regular bills and income, so the app can tell what is safe to spend.',
                href: '/planning',
                open: 'Open plan',
            },
        ],
        parts: [
            {
                title: 'Works without internet',
                icon: '📶',
                points: [
                    'Once you’ve opened it online, every page opens offline, with all your data.',
                    'Add, edit and delete as usual. Changes are sent when you’re back online.',
                    'If a change can’t be saved, you see why and can try again or discard it.',
                ],
            },
            {
                title: 'Plan the month',
                icon: '🗓️',
                href: '/planning',
                open: 'Open plan',
                points: [
                    'Schedule bills, subscriptions and income. Confirm each one, or let it record itself.',
                    'See what’s safe to spend today and until the end of the month.',
                    'Set a limit for all spending or for a category, and see when you’re on pace to go over.',
                ],
            },
            {
                title: 'Accounts that add up',
                icon: '🏦',
                href: '/accounts',
                open: 'Open accounts',
                points: [
                    'See the current balance of every bank account, card and loan, and of your cash.',
                    'Move money between accounts without it counting as income or spending.',
                    'Record refunds, and track what people owe you and what you owe them.',
                    'Match a balance with your bank, or archive an account you no longer use.',
                ],
            },
            {
                title: 'Reports',
                icon: '📊',
                href: '/reports',
                open: 'Open reports',
                points: [
                    'Compare a month or a year with the one before, up to the same day.',
                    'See trends over 3, 6 or 12 months, your savings rate and your biggest purchases.',
                    'Tap a day or a month to see the entries behind it.',
                ],
            },
            {
                title: 'Faster to add',
                icon: '⚡',
                href: '/',
                open: 'Open overview',
                points: [
                    'Add up to 25 entries from one message, or scan a receipt. You check them before they’re saved.',
                    'Undo a quick entry right after adding it.',
                    'Merchant rules in Settings put new entries in the right category.',
                    'Ask a question about your spending in plain words.',
                ],
            },
            {
                title: 'Find any transaction',
                icon: '🔎',
                href: '/transactions',
                open: 'Open transactions',
                points: [
                    'Search and filter by amount, category, account and more, then save the filters you use often.',
                    'Entries are grouped by day, with a total for each.',
                    'Export to CSV or JSON. CSV import is back, and points out likely duplicates.',
                ],
            },
            {
                title: 'Telegram',
                icon: '✈️',
                href: '/settings',
                open: 'Open settings',
                points: [
                    'Ask the bot for today, this month, your budgets or the bills that are due.',
                    'Turn on a daily, weekly or monthly summary, and reminders for bills and budgets.',
                    'Undo the last entry within 10 minutes.',
                ],
            },
            {
                title: 'Better all round',
                icon: '✨',
                points: [
                    'One consistent look on phone and computer, in light and dark.',
                    'Categories can have their own icon and colour.',
                    'If something fails to load, you see that and can retry, instead of seeing zero.',
                    'Copying last month’s income no longer adds the same entry twice.',
                ],
            },
        ],
    },
]

export const latest = releases[0]

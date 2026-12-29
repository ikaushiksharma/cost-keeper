'use client'

import { format, parseISO } from 'date-fns'

import { ListCardSkeleton } from '@/components/list-card'
import { LoadError } from '@/components/load-error'
import { MonthPicker, YearPicker } from '@/components/month-picker'
import { Picker } from '@/components/picker'
import { Segmented } from '@/components/segmented'
import { useGetAccounts } from '@/features/accounts/api/use-get-accounts'
import { Biggest } from '@/features/reports/biggest'
import { CategoryComparison } from '@/features/reports/categories'
import { DailyHeatmap } from '@/features/reports/daily-heatmap'
import { Headlines } from '@/features/reports/headlines'
import { Trends } from '@/features/reports/trends'
import { useReport } from '@/features/reports/use-report'
import { useUrlFilters } from '@/hooks/use-url-filters'
import { today } from '@/lib/days'
import { cn } from '@/lib/utils'

const spans = [
    { value: '' as const, label: 'Month' },
    { value: 'year' as const, label: 'Year' },
]
const comparisons = [
    { value: '', label: 'vs previous month' },
    { value: 'year', label: 'vs same month last year' },
]

export default function ReportsPage() {
    const accounts = useGetAccounts(true)
    const [filters, setFilters] = useUrlFilters([
        'span',
        'month',
        'compare',
        'accountId',
    ])
    const now = today()
    const { accountId } = filters
    const year = filters.span === 'year'
    const month = filters.month || now.slice(0, 7)

    const query = useReport({ month, annual: year ? '1' : '0', accountId })
    const { data } = query
    const failed = query.isError || query.isPaused
    const prior =
        data && (filters.compare && data.yearAgo ? data.yearAgo : data.previous)
    const against =
        prior && format(parseISO(prior.from), year ? 'yyyy' : 'MMMM yyyy')

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                <Segmented
                    label="Report"
                    value={year ? 'year' : ''}
                    onChange={(span) => setFilters({ span })}
                    options={spans}
                    className="col-span-2 flex h-10"
                />
                <div className="col-span-2">
                    {year ? (
                        <YearPicker
                            label="Year"
                            value={month.slice(0, 4)}
                            max={now.slice(0, 4)}
                            onChange={(value) =>
                                setFilters({
                                    // Any month picks its year, but not one
                                    // that is still ahead.
                                    month:
                                        value === now.slice(0, 4)
                                            ? ''
                                            : `${value}-12`,
                                })
                            }
                        />
                    ) : (
                        <MonthPicker
                            label="Month"
                            value={month}
                            max={now.slice(0, 7)}
                            onChange={(value) => setFilters({ month: value })}
                        />
                    )}
                </div>
                {!year && (
                    <Picker
                        label="Compare with"
                        className="sm:w-56"
                        value={filters.compare}
                        onChange={(compare) => setFilters({ compare })}
                        options={comparisons}
                    />
                )}
                <Picker
                    label="Account"
                    className={cn(
                        'sm:ml-auto sm:w-48',
                        year && 'max-sm:col-span-2'
                    )}
                    value={accountId}
                    onChange={(value) => setFilters({ accountId: value })}
                    options={[
                        { value: '', label: 'All accounts' },
                        ...(accounts.data ?? []).map((account) => ({
                            value: account.id,
                            label: account.name,
                        })),
                    ]}
                />
            </div>
            {failed && <LoadError label="reports" query={query} />}
            {!data || !prior || !against ? (
                !failed && <ListCardSkeleton />
            ) : (
                <div
                    className={cn(
                        'space-y-4 transition-opacity',
                        query.isPlaceholderData && 'opacity-60'
                    )}
                >
                    <Headlines
                        current={data.current}
                        prior={prior}
                        against={against}
                    />
                    <div className="grid gap-4 lg:grid-cols-2">
                        <CategoryComparison
                            current={data.current}
                            prior={prior}
                            against={against}
                        />
                        {year ? (
                            <Trends data={data} year accountId={accountId} />
                        ) : (
                            <DailyHeatmap
                                period={data.current}
                                accountId={accountId}
                            />
                        )}
                        {!year && (
                            <Trends
                                data={data}
                                year={false}
                                accountId={accountId}
                            />
                        )}
                        <Biggest
                            period={data.current}
                            today={data.today}
                            accountId={accountId}
                            className={year ? 'lg:col-span-2' : undefined}
                        />
                    </div>
                    <p className="max-w-[90ch] text-xs text-muted-foreground">
                        {format(parseISO(data.current.from), 'd MMM')} to{' '}
                        {format(parseISO(data.current.to), 'd MMM yyyy')},
                        compared with the same days of {against}. Includes
                        archived and hidden accounts. Transfers, balance
                        adjustments and money put toward goals aren’t counted.
                    </p>
                </div>
            )}
        </div>
    )
}

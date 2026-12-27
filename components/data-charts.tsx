'use client'

import { useGetSummary } from '@/features/summary/api/use-get-summary'

import { Chart, ChartLoading } from './chart'
import { SpendingPie, SpendingPieLoading } from './spending-pie'

export const DataCharts = () => {
    const { data, isLoading, isError, isPaused } = useGetSummary()
    if (!data && (isError || isPaused)) return null

    return (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-6">
            <div className="min-w-0 lg:col-span-3">
                {isLoading ? <ChartLoading /> : <Chart data={data?.days} />}
            </div>
            <div className="min-w-0 lg:col-span-3">
                {isLoading ? (
                    <SpendingPieLoading />
                ) : (
                    <SpendingPie data={data?.categories} />
                )}
            </div>
        </div>
    )
}

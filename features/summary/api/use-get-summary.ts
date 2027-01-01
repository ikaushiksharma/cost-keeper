import { useQuery } from '@tanstack/react-query'
import type { InferResponseType } from 'hono'
import { useSearchParams } from 'next/navigation'

import { useAnswerNow } from '@/features/offline/use-answer-now'
import { client } from '@/lib/hono'
import { convertAmountFromMilliunits } from '@/lib/utils'

type Answer = InferResponseType<typeof client.api.summary.$get, 200>

const toSummary = (data: Answer['data']) => {
    const incomeAmount = convertAmountFromMilliunits(data.incomeAmount)
    const expensesAmount = convertAmountFromMilliunits(data.expensesAmount)
    const remainingAmount = convertAmountFromMilliunits(data.remainingAmount)

    // Calculate percentages based on income
    const remainingPercentage =
        incomeAmount === 0 ? 0 : (remainingAmount / incomeAmount) * 100
    const expensePercentage =
        incomeAmount === 0 ? 0 : (expensesAmount / incomeAmount) * 100

    return {
        ...data,
        incomeAmount,
        expensesAmount,
        remainingAmount,
        remainingPercentage,
        expensePercentage,
        categories: data.categories.map((category) => ({
            ...category,
            value: convertAmountFromMilliunits(category.value),
        })),
        days: data.days.map((day) => ({
            ...day,
            income: convertAmountFromMilliunits(day.income),
            expenses: convertAmountFromMilliunits(day.expenses),
        })),
    }
}

export const useGetSummary = (enabled = true) => {
    const searchParams = useSearchParams()
    const from = searchParams.get('from') || ''
    const to = searchParams.get('to') || ''
    const accountId = searchParams.get('accountId') || ''

    const answerNow = useAnswerNow()
    const filters = { from, to, accountId }
    const query = useQuery({
        enabled,
        queryKey: ['summary', filters],
        initialData: () => {
            const answer = enabled && answerNow<Answer>('/summary', filters)
            return answer ? toSummary(answer.data) : undefined
        },
        queryFn: async () => {
            const response = await client.api.summary.$get({ query: filters })

            if (!response.ok) throw new Error('Failed to fetch summary.')

            const { data } = await response.json()
            return toSummary(data)
        },
    })

    return query
}

import { sql } from 'drizzle-orm'
import { transactions as t } from '@/db/schema'

// Shared classification for history, reports, the dashboard and budgets.
// Allowance payments and reversals are real spending. Saving and principal
// payments reduce available money without becoming ordinary expenses.
export const movement = sql`${t.source} in ('transfer','adjustment','goal-offset')`
export const allowance = sql`exists(select 1 from goals g where g.id=${t.goalId} and g.kind='allowance')`
export const flow = sql`(not (${movement}) and ${t.goalRole} is distinct from 'target' and (${t.goalId} is null or ${allowance}))`
export const income = sql`(${flow} and ${t.amount}>0 and ${t.source} not in ('refund','reimbursement') and ${t.goalId} is null)`
export const expense = sql`(${flow} and not ${income})`
export const netExpense = sql`sum(case when ${expense} then -${t.amount}::bigint else 0 end)`
export const netIncome = sql`sum(case when ${income} then ${t.amount} else 0 end)`

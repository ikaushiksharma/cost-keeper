import { transactions } from '@/db/schema'
import { APP_TIME_ZONE } from '@/lib/goals'
import { sql } from 'drizzle-orm'

// A transaction's calendar day in the app time zone. Dates are stored as UTC
// instants (midnight IST is 18:30 the day before), so compare on this.
export const transactionDay = sql`(${transactions.date} at time zone 'UTC' at time zone ${sql.raw(`'${APP_TIME_ZONE}'`)})::date`

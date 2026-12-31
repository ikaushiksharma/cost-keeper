# Financial planning

## Deployment

Apply the Drizzle migrations through 0008 before deploying the history changes and through 0009 before enabling planning. Run `bun run db:migrate` with the intended database configured. Migration 0009 creates empty schedules and budgets. Neither migration imports schedules from old transactions.

Configure a private random `CRON_SECRET` for the production Vercel project before deployment. The daily job in `vercel.json` calls `/api/cron/recurring` at 19:00 UTC (00:30 India time). Check the production job logs after deployment. Without the secret the endpoint returns 401. Manual recording remains available.

## Scheduling

For recurring income, choose **New schedule** on the Plan page and select **Income**. Start with the next unpaid date. Previously copied income stays in transaction history, and pending offline copies still sync.

- New schedules default to confirmation. Automatic schedules catch up all missed occurrences starting with the supplied due date. No money is sent to an external account.
- Recording creates an ordinary transaction on its scheduled day. Adjusting the confirmation amount only changes that occurrence. Skip a date if you already recorded it by hand or imported it.
- Monthly and yearly schedules retain the original day after short months. End dates are inclusive. Pausing stops reservations and posting. Resuming an automatic schedule skips past dates, while a confirmation schedule keeps its outstanding date for review.
- A schedule revision can be claimed once. Recording and advancing happen in one database statement. Deleting a recorded transaction does not rewind the schedule. Removing a schedule keeps earlier transactions. Deleting its account or category removes the schedule.
- The Plan page includes every account. The overview respects account exclusions and the selected account. Monthly budgets use all accounts and exclude goal activity. Copying fills only missing limits. Optional rollover adds any unspent portion of the prior limit.
- Safe to spend uses received income less recorded expenses, net goal contributions, what is still to be put into active Save up and Pay off goals this month, pending outflows through month end including overdue payments, and future-dated expenses. A goal's share of the month is its target spread evenly over the period, as on the Goals page, and never more than is left of it. Allowances are caps, so they count only when spent. Future income and bookkeeping targets are excluded. The daily allowance includes today and floors at zero. The forecast projects non-recurring spending at its daily average and adds recorded recurring charges and remaining commitments once. Independently entered transactions do not automatically reconcile with schedules.

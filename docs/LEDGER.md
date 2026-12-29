# Accounts and reporting in v1.8

Apply Drizzle migration 0010 after 0009 before enabling this version. It adds account fields, transaction links, reimbursements, indexes and a trigger that releases the refunded amount when a linked credit is deleted. Existing accounts start as Bank accounts with zero opening balance. Historical entries retain their original classification.

## Balances

Set the opening balance to the amount immediately before the first recorded transaction. Enter debt as a negative balance. Current balance adds all recorded movements through today in India, excluding goal target markers. Use a signed adjustment with a reason to reconcile a statement. Archiving hides the account from new entry lists and leaves it out of the combined balance. It preserves history, reports and active schedules. Pause schedules separately when closing an account.

Transfers create two linked entries in a single operation. Removing either side removes both. The app blocks account deletion when linked payments span accounts. These operations only change the CostKeeper ledger.

## Credits and reimbursements

Choose Record refund or Track reimbursement on a purchase. A refund posts to the original account. A reimbursement can settle to another account. Posted credits cannot exceed the purchase amount in total. Pending claims have no effect on balances. The Accounts page also tracks standalone amounts owed in either direction. Settlement creates a ledger entry. Deleting that entry reopens the claim. Deleting a purchase also removes its linked refunds and reimbursements.

## Reading the reports

Reports include all accounts by default, including archived accounts and accounts excluded from home. Use the account selector to narrow the report. Current periods compare through the equivalent calendar date, clamped to the last day of shorter months. A no-spend day has no purchases, even if credits arrive that day. A fully refunded purchase still counts as a purchase on its original date.

Refunds and reimbursements affect net expenses on the date the money moves. Net expenses can be negative. Savings rate is undefined without income. The spending calendar opens the matching daily transactions. Monthly bars open the entries included in that period.

Allowance activity counts as spending. Savings and principal payments reduce available funds separately. Link an investment or liability account to update both balances. Record interest separately as spending. A withdrawal or reversal reduces goal progress. This also applies to historical positive entries linked to a goal as contributions.

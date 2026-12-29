import { type Book, byId, type Transaction } from './book'

// Takes linked entries with it, as the database does: both halves of a
// transfer, and the refunds of a purchase. Deleting only a refund gives the
// purchase its amount back.
export function removeTransactions(
    book: Book,
    isGoing: (row: Transaction) => boolean
) {
    const going = new Set(book.transactions.filter(isGoing).map((t) => t.id))
    for (let size = -1; size !== going.size; ) {
        size = going.size
        for (const t of book.transactions)
            if (t.linkedId && going.has(t.linkedId)) going.add(t.id)
    }
    const released = new Map<string, number>()
    for (const t of book.transactions)
        if (
            going.has(t.id) &&
            t.linkedId &&
            (t.source === 'refund' || t.source === 'reimbursement')
        )
            released.set(t.linkedId, (released.get(t.linkedId) ?? 0) + t.amount)
    book.transactions = book.transactions
        .filter((t) => !going.has(t.id))
        .map((t) => {
            const amount = released.get(t.id)
            return amount ? { ...t, returned: t.returned - amount } : t
        })
    book.reimbursements = book.reimbursements
        .filter((claim) => !claim.originalId || !going.has(claim.originalId))
        .map((claim) =>
            claim.settlementId && going.has(claim.settlementId)
                ? { ...claim, settlementId: null }
                : claim
        )
}

// Whether deleting these accounts would also delete half of a transfer, or a
// reimbursement, in another one.
export function hasOutsideLinks(book: Book, going: Set<string>) {
    const transactions = byId(book.transactions)
    return book.transactions.some((t) => {
        const other = t.linkedId ? transactions.get(t.linkedId) : undefined
        return (
            other &&
            other.accountId !== t.accountId &&
            (going.has(t.accountId) || going.has(other.accountId))
        )
    })
}

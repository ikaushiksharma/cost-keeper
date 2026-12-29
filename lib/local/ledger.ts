import type { ledgerRequest } from '@/lib/requests'
import {
    type Book,
    byId,
    classify,
    dayFor,
    FIXED_SOURCES,
    newTransaction,
    type Transaction,
} from './book'
import {
    type Change,
    istMidnight,
    Refused,
    type Request,
    update,
} from './change'
import { compare } from './query'

export function readReimbursements(book: Book) {
    const transactions = byId(book.transactions)
    return [...book.reimbursements]
        .sort((a, b) => compare(b.created, a.created))
        .map((claim) => ({
            id: claim.id,
            person: claim.person,
            amount: claim.amount,
            original: claim.originalId,
            payee:
                (claim.originalId &&
                    transactions.get(claim.originalId)?.payee) ||
                null,
            settled: claim.settlementId,
        }))
}

const conflict = () =>
    new Refused(
        'Check the remaining expense, payment date and settlement status.',
        409
    )

type LedgerRequest = Request<typeof ledgerRequest>
type Ask<T extends LedgerRequest['action']> = Extract<
    LedgerRequest,
    { action: T }
>

// Transfers, adjustments, refunds and reimbursements.
export function changeLedger(change: Change, request: LedgerRequest) {
    if (request.action === 'cancel') cancel(change, request)
    else if (request.action === 'track') track(change, request)
    else if (request.action === 'transfer') transfer(change, request)
    else if (request.action === 'adjust') adjust(change, request)
    else if (request.action === 'refund')
        returnMoney(change, {
            originalId: request.original,
            amount: request.amount,
            person: null,
            accountId: null,
            source: 'refund',
            day: request.date,
        })
    else settle(change, request)
    return { ok: true }
}

function openClaim(book: Book, id: string) {
    const claim = book.reimbursements.find((r) => r.id === id)
    if (!claim || claim.settlementId) throw conflict()
    return claim
}

function activeAccount(book: Book, id: string) {
    const account = book.accounts.find((a) => a.id === id && !a.archived)
    if (!account) throw new Refused('Select distinct active accounts.')
    return account
}

function cancel({ book }: Change, request: Ask<'cancel'>) {
    const claim = openClaim(book, request.id)
    book.reimbursements = book.reimbursements.filter((r) => r !== claim)
}

function track({ book, nextId, at }: Change, request: Ask<'track'>) {
    if (request.original) {
        const row = book.transactions.find((t) => t.id === request.original)
        const isAllowed =
            row &&
            !row.goalId &&
            row.amount < 0 &&
            classify(book).isExpense(row) &&
            request.amount > 0 &&
            request.amount <= -row.amount - row.returned
        if (!isAllowed) throw conflict()
    }
    const claim = {
        id: nextId(),
        userId: book.user,
        person: request.person,
        amount: request.amount,
        originalId: request.original ?? null,
        settlementId: null,
        created: at,
    }
    book.reimbursements = [...book.reimbursements, claim]
}

function transfer({ book, nextId }: Change, request: Ask<'transfer'>) {
    const from = activeAccount(book, request.from)
    const to = activeAccount(book, request.to)
    if (from === to) throw new Refused('Select distinct active accounts.')
    const sent = nextId()
    const received = nextId()
    const base = {
        date: istMidnight(request.date),
        source: 'transfer',
        categoryId: null,
    }
    book.transactions = [
        ...book.transactions,
        newTransaction({
            ...base,
            id: sent,
            linkedId: received,
            amount: -request.amount,
            accountId: from.id,
            payee: `To ${to.name}`,
        }),
        newTransaction({
            ...base,
            id: received,
            linkedId: sent,
            amount: request.amount,
            accountId: to.id,
            payee: `From ${from.name}`,
        }),
    ]
}

function adjust({ book, nextId }: Change, request: Ask<'adjust'>) {
    const adjustment = newTransaction({
        id: nextId(),
        accountId: activeAccount(book, request.account).id,
        amount: request.amount,
        source: 'adjustment',
        date: istMidnight(request.date),
        categoryId: null,
        payee: request.reason,
    })
    book.transactions = [...book.transactions, adjustment]
}

function settle(change: Change, request: Ask<'settle'>) {
    const { book } = change
    const accountId = activeAccount(book, request.account).id
    const claim = openClaim(book, request.id)
    const settlementId = returnMoney(change, {
        ...claim,
        accountId,
        source: 'reimbursement',
        day: request.date,
    })
    book.reimbursements = update(book.reimbursements, claim.id, {
        settlementId,
    })
}

type Credit = {
    originalId: string | null
    amount: number
    person: string | null
    // Empty puts it back where the purchase was made.
    accountId: string | null
    source: 'refund' | 'reimbursement'
    day: string
}

const canReturn = (original: Transaction, credit: Credit) =>
    original.amount < 0 &&
    !original.goalId &&
    !FIXED_SOURCES.includes(original.source) &&
    dayFor(original) <= credit.day &&
    credit.amount > 0 &&
    original.returned + credit.amount <= -original.amount

// Adds the money that came back, and reserves its share of the purchase.
function returnMoney({ book, nextId }: Change, credit: Credit) {
    const original = book.transactions.find((t) => t.id === credit.originalId)
    if (credit.originalId && !(original && canReturn(original, credit)))
        throw conflict()
    const row = newTransaction({
        id: nextId(),
        accountId: credit.accountId ?? original?.accountId ?? '',
        categoryId: original?.categoryId ?? null,
        date: istMidnight(credit.day),
        amount: credit.amount,
        payee: original?.payee ?? credit.person,
        notes: credit.person,
        source: credit.source,
        linkedId: original?.id ?? null,
    })
    if (original)
        book.transactions = update(book.transactions, original.id, {
            returned: original.returned + credit.amount,
        })
    book.transactions = [...book.transactions, row]
    return row.id
}

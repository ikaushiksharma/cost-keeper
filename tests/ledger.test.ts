import {
    afterAll,
    beforeAll,
    beforeEach,
    expect,
    mock,
    setSystemTime,
    test,
} from 'bun:test'
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { reviewCSV, initialMapping } from '../lib/csv-import'

const pg = new PGlite()
const db = drizzle(pg)
// The production driver batches statements in one transaction. Exercise the
// same SQL on an isolated in-memory Postgres database with no network access.
mock.module('@/db/drizzle', () => ({
    db: Object.assign(db, {
        batch: async (queries: Promise<unknown>[]) => {
            await pg.exec('begin')
            try {
                const results = []
                for (const query of queries) results.push(await query)
                await pg.exec('commit')
                return results
            } catch (error) {
                await pg.exec('rollback')
                throw error
            }
        },
    }),
}))
mock.module('@hono/clerk-auth', () => ({
    clerkMiddleware: () => async (_ctx: unknown, next: () => Promise<void>) =>
        await next(),
    getAuth: () => ({ userId: 'demo' }),
}))

let generated: unknown
let modelInput: unknown
mock.module('@google/generative-ai', () => ({
    GoogleGenerativeAI: class {
        getGenerativeModel() {
            return {
                generateContent: async (input: unknown) => {
                    modelInput = input
                    return {
                        response: { text: () => JSON.stringify(generated) },
                    }
                },
            }
        }
    },
}))
const transactions = (await import('../app/api/[[...route]]/transactions'))
    .default
const summary = (await import('../app/api/[[...route]]/summary')).default
const goals = (await import('../app/api/[[...route]]/goals')).default

beforeAll(async () => {
    for (const file of readdirSync('drizzle')
        .filter((f) => f.endsWith('.sql'))
        .sort()) {
        await pg.exec(readFileSync(`drizzle/${file}`, 'utf8'))
    }
}, 30000)
beforeEach(async () => {
    setSystemTime(new Date('2028-02-12T10:00:00Z'))
    await pg.exec(`
        truncate accounts, categories, goals, telegram_users cascade;
        insert into accounts(id,name,user_id,exclude_from_home) values
        ('bank','Bank','demo',false),('hidden','Hidden','demo',true),('other','Other','someone',false);
        insert into categories values ('food','Food','demo');
        insert into goals(id,user_id,name,kind,account_id) values ('save','demo','Saving','save','bank');
    `)
})
afterAll(async () => {
    setSystemTime()
    await pg.close()
})

async function post(path: string, body: unknown) {
    return transactions.request(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    })
}
async function totals() {
    const res = await summary.request('/?from=2028-02-01&to=2028-02-03')
    expect(res.status).toBe(200)
    return (await res.json()).data
}

test('IST day totals include both boundaries and exclude hidden accounts and goals', async () => {
    await pg.exec(`insert into transactions(id,date,account_id,amount,category_id,goal_id) values
        ('1','2028-01-31 18:29:59','bank',-50,null,null),
        ('2','2028-01-31 18:30','bank',-110,'food',null),
        ('3','2028-02-01 14:00','bank',-130,'food',null),
        ('4','2028-02-03 18:29:59','bank',-250,null,null),
        ('5','2028-02-03 18:30','bank',-900,null,null),
        ('6','2028-02-01','hidden',-600,null,null),
        ('7','2028-02-01','bank',-600,null,'save'),
        ('8','2028-02-01','bank',1000,null,null)`)
    const data = await totals()
    expect(data.days.map((d) => d.expenses)).toEqual([240, 0, 250])
    expect(data.categories.map(({ name, value }) => ({ name, value }))).toEqual(
        [
            { name: 'Uncategorized', value: 250 },
            { name: 'Food', value: 240 },
        ]
    )
    expect(data.remainingAmount).toBe(510)
    expect(data.expensesAmount).toBe(-490)
})

test('deleting a goal removes bookkeeping but preserves real payments', async () => {
    await pg.exec(`insert into transactions(id,date,account_id,amount,goal_id,goal_role) values
        ('target','2028-02-01','bank',-5000,'save','target'),
        ('real','2028-02-02','bank',-350,'save','contribution')`)
    expect((await goals.request('/save', { method: 'DELETE' })).status).toBe(
        200
    )
    expect((await totals()).expensesAmount).toBe(-350)
    expect(
        (await pg.query('select id,goal_id,goal_role from transactions')).rows
    ).toEqual([{ id: 'real', goal_id: null, goal_role: null }])
})

test('concurrent copies are unique by source, clamp to leap day and retain distinct identical incomes', async () => {
    await pg.exec(`insert into transactions(id,date,account_id,amount) values
        ('a','2028-01-31','bank',1500),('b','2028-01-31','bank',1500),
        ('out','2028-01-15','bank',-300),('elsewhere','2028-01-10','other',700)`)
    const copy = () =>
        post('/copy-income', {
            ids: ['a', 'a', 'b', 'out', 'elsewhere'],
            month: '2028-02',
        })
    const results = await Promise.all([copy(), copy()])
    expect(results.map((r) => r.status)).toEqual([200, 200])
    expect(
        (await Promise.all(results.map((r) => r.json())))
            .map((r) => r.created)
            .sort()
    ).toEqual([0, 2])
    const list = await (await transactions.request('/last-month-income')).json()
    expect(list.data.map((t) => [t.destination, t.copied])).toEqual([
        ['2028-02-29', true],
        ['2028-02-29', true],
    ])
    const ledger = await (
        await transactions.request('/?from=2028-02-29&to=2028-02-29')
    ).json()
    expect(ledger.data.map((t) => t.amount)).toEqual([1500, 1500])
    expect(
        (await post('/copy-income', { ids: ['a'], month: '2028-01' })).status
    ).toBe(409)
})

test('CSV rows round-trip through bulk create and the existing-entry check', async () => {
    const file = [
        ['date', 'category', 'payee', 'debit', 'credit'],
        ['01/02/2028', 'food', 'Shop', '129.99', ''],
        ['2028-02-03', '', 'Salary', '', '1,200'],
    ]
    const { rows } = reviewCSV(
        file,
        initialMapping(file[0]),
        'bank',
        [{ id: 'food', name: 'Food' }],
        'food',
        false
    )
    const values = rows.map(({ value }) => value)
    expect((await post('/bulk-create', values)).status).toBe(200)
    const result = await post('/import-matches', {
        accountId: 'bank',
        days: ['2028-02-01'],
    })
    expect((await result.json()).data).toEqual([
        { amount: -129990, date: '2028-02-01', payee: 'Shop' },
    ])
    expect((await totals()).remainingAmount).toBe(1070010)
    expect(
        (await post('/bulk-create', [{ ...values[0], categoryId: undefined }]))
            .status
    ).toBe(400)
})

test('manual or legacy income on the same day is flagged for review without being marked copied', async () => {
    await pg.exec(`insert into transactions(id,date,account_id,amount,payee) values
        ('jan','2028-01-10','bank',900,'Salary'),
        ('feb','2028-02-09 18:30','bank',900,'Salary')`)
    const { data } = await (
        await transactions.request('/last-month-income')
    ).json()
    expect(data[0]).toMatchObject({
        id: 'jan',
        possibleMatch: true,
        copied: false,
    })
})

test('income copying crosses a year boundary using the app calendar', async () => {
    setSystemTime(new Date('2027-12-31T18:30:00Z'))
    await pg.exec(
        "insert into transactions(id,date,account_id,amount) values ('dec','2027-12-01','bank',1000)"
    )
    const { data } = await (
        await transactions.request('/last-month-income')
    ).json()
    expect(data[0].destination).toBe('2028-01-01')
    expect(
        (
            await (
                await post('/copy-income', { ids: ['dec'], month: '2028-01' })
            ).json()
        ).created
    ).toBe(1)
})

test('history searches before paging and totals the full filtered day', async () => {
    await pg.exec(`insert into transactions(id,date,account_id,amount,category_id,notes) values
 ('x','2028-02-01','bank',-1500,'food','Lunch #team'),('y','2028-02-01','bank',-2500,'food','TEAm'),('z','2028-02-01','other',-3000,'food','Team'),('w','2028-02-01','hidden',-3000,'food','Team')`)
    const response = await transactions.request(
        '/?home=1&q=team&categories=food&kind=expense&min=1500&max=3000&sort=largest&limit=1'
    )
    const result = await response.json()
    expect(result.nextOffset).toBe(1)
    expect(result.data[0].id).toBe('y')
    expect(result.data[0].dayNet).toBe(-4000)
    expect(
        (
            await (
                await transactions.request(
                    '/?q=%23team&accounts=bank,hidden&source=legacy'
                )
            ).json()
        ).data.length
    ).toBe(1)
})

const planning = (await import('../app/api/[[...route]]/planning')).default
const { postDue } = await import('../lib/schedule-posting')
const { GET: cron } = await import('../app/api/cron/recurring/route')
async function submit(body: unknown) {
    return planning.request('/', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    })
}
async function plan(url = '/') {
    const response = await planning.request(url)
    expect(response.status).toBe(200)
    return (await response.json()).data
}
const rent = {
    action: 'save',
    name: 'Rent',
    amount: -10000000,
    accountId: 'bank',
    categoryId: 'food',
    due: '2028-02-12',
    until: null,
    frequency: 1,
    unit: 'month',
    automatic: false,
    subscription: false,
}

test('safe-to-spend reserves payments and counts goal contributions exactly once', async () => {
    await pg.exec(`insert into transactions(id,date,account_id,amount,goal_id,goal_role) values
 ('a','2028-02-01','bank',80000000,null,null),
 ('b','2028-02-01','bank',-30000000,null,null),
 ('c','2028-02-02','bank',-15000000,'save','contribution'),
 ('d','2028-02-02','bank',50000000,'save','target'),
 ('e','2028-02-01','hidden',20000000,null,null)`)
    expect((await submit(rent)).status).toBe(200)
    const { rules, plan: first } = await plan('/?home=1')
    expect(first.available).toBe(25000000)
    expect(first.days).toBe(18)
    const { id, revision } = rules[0].rule
    const results = await Promise.all([
        submit({ id, revision, action: 'post' }),
        submit({ id, revision, action: 'post' }),
    ])
    expect(results.map((r) => r.status).sort()).toEqual([200, 409])
    const { plan: after } = await plan('/?home=1')
    expect(after.available).toBe(first.available)
    expect(after.reserved).toBe(0)
    expect(after.forecast).toBe(first.forecast)
})
test('automatic month-end posts catch up once and stop at the inclusive end date', async () => {
    expect(
        (await cron(new Request('http://localhost/api/cron/recurring'))).status
    ).toBe(401)
    expect(
        (
            await submit({
                ...rent,
                automatic: true,
                due: '2027-12-31',
                until: '2028-02-29',
            })
        ).status
    ).toBe(200)
    expect(await postDue()).toBe(2)
    expect(await postDue()).toBe(0)
    expect((await plan()).rules[0].rule.due).toBe('2028-02-29')
    setSystemTime(new Date('2028-03-01T00:00:00Z'))
    expect(await postDue()).toBe(1)
    const rule = (await plan()).rules[0].rule
    expect(rule.due).toBe('2028-03-31')
    expect(rule.paused).toBe(true)
})
test('budget rollover is idempotent and preserves existing limits', async () => {
    await pg.exec(
        "insert into transactions(id,date,account_id,amount,category_id) values ('d','2028-01-31','bank',-4000,'food')"
    )
    for (const categoryId of ['food', null])
        expect(
            (
                await submit({
                    action: 'budget',
                    categoryId,
                    month: '2028-01',
                    amount: 10000,
                })
            ).status
        ).toBe(200)
    await submit({
        action: 'budget',
        categoryId: null,
        month: '2028-02',
        amount: 50000,
    })
    for (let i = 0; i < 2; i++)
        expect(
            (await submit({ action: 'copy', month: '2028-02', roll: true }))
                .status
        ).toBe(200)
    expect((await plan()).limits.map((l) => l.amount).sort()).toEqual([
        16000, 50000,
    ])
})
test('reject foreign accounts, support pause, skip and adjusted confirmation', async () => {
    expect((await submit({ ...rent, accountId: 'other' })).status).toBe(400)
    expect(
        (await submit({ ...rent, unit: 'day', due: '2028-02-11' })).status
    ).toBe(200)
    for (const action of ['pause', 'resume', 'skip', 'post']) {
        const { id, revision } = (await plan()).rules[0].rule
        expect(
            (await submit({ id, revision, action, amount: 12000 })).status
        ).toBe(200)
    }
    const data = await plan()
    expect(data.rules[0].rule.due).toBe('2028-02-13')
    expect(data.plan.spent).toBe(12000)
    expect(data.plan.reserved).toBe(170000000)
})

test('automatic subscriptions skip paused dates and reject stale edits', async () => {
    expect(
        (
            await submit({
                ...rent,
                automatic: true,
                subscription: true,
                due: '2028-01-31',
            })
        ).status
    ).toBe(200)
    const first = (await plan()).rules[0].rule
    const target = { id: first.id, revision: first.revision }
    expect((await submit({ ...target, action: 'pause' })).status).toBe(200)
    expect((await submit({ ...rent, target })).status).toBe(409)
    expect(await postDue()).toBe(0)
    const paused = (await plan()).rules[0].rule
    expect(
        (
            await submit({
                action: 'resume',
                id: first.id,
                revision: paused.revision,
            })
        ).status
    ).toBe(200)
    const next = (await plan()).rules[0].rule
    expect(next.due).toBe('2028-02-29')
    expect(
        (
            await submit({
                ...rent,
                name: 'Changed',
                due: next.due,
                target: { id: next.id, revision: next.revision },
            })
        ).status
    ).toBe(200)
    expect((await plan()).rules[0].rule.anchor).toBe(31)
})
test('future inflows stay out of available funds and account filters scope reserves', async () => {
    await pg.exec(`insert into transactions(id,date,account_id,amount) values
 ('x','2028-02-14','bank',50000),('y','2028-02-14','bank',-5000)`)
    await submit({ ...rent, accountId: 'hidden' })
    await submit({ ...rent, amount: 2000000 })
    const { plan: p } = await plan('/?accountId=bank')
    expect(p.available).toBe(-5000)
    expect(p.daily).toBe(0)
    expect(p.forecast).toBe(5000)
})

const ledgerApi = (await import('../app/api/[[...route]]/ledger')).default
const reportsApi = (await import('../app/api/[[...route]]/reports')).default
const accountsApi = (await import('../app/api/[[...route]]/accounts')).default
function send(body: unknown) {
    return {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
    }
}
const act = (body: unknown) => ledgerApi.request('/', send(body))
const date = '2028-02-02'
async function balances() {
    const result = await (await accountsApi.request('/')).json()
    return Object.fromEntries(result.data.map((a) => [a.id, a.balance]))
}
async function overview(path = '/') {
    const r = await reportsApi.request(path)
    expect(r.status).toBe(200)
    return (await r.json()).data
}
test('balances include opening and adjustments, ignore future entries and target markers, transfer atomically', async () => {
    await pg.exec(`update accounts set opening=70000 where id='bank';
 insert into transactions(id,date,account_id,amount,goal_id,goal_role) values
 ('t','2028-02-01','bank',4000,'save','target'),('future','2028-03-01','bank',10000,null,null)`)
    const transfer = {
        action: 'transfer',
        from: 'bank',
        to: 'hidden',
        amount: 50000,
        date,
    }
    expect((await act({ ...transfer, to: 'bank' })).status).toBe(400)
    expect((await act({ ...transfer, to: 'other' })).status).toBe(400)
    expect((await act(transfer)).status).toBe(200)
    expect(
        (
            await act({
                action: 'adjust',
                account: 'bank',
                amount: -2000,
                date,
                reason: 'Statement correction',
            })
        ).status
    ).toBe(200)
    expect(await balances()).toEqual({ bank: 18000, hidden: 50000 })
    expect((await overview()).current.spent).toBe(0)
    expect((await plan()).plan.income).toBe(0)
    const transferRows = (
        await (await transactions.request('/?source=transfer')).json()
    ).data
    expect(transferRows[0].linkedId).toBe(transferRows[1].id)
    expect(
        (
            await transactions.request(`/${transferRows[0].id}`, {
                method: 'DELETE',
            })
        ).status
    ).toBe(200)
    expect(await balances()).toEqual({ bank: 68000, hidden: 0 })
})
test('partial credits reduce spending, cap concurrent returns, reopen after deleting a refund', async () => {
    await pg.exec(
        `insert into transactions(id,date,account_id,amount,category_id,payee) values ('buy','2028-02-01','bank',-3000000,'food','Market'),('foreign','2028-02-02','other',-3000000,null,'Other')`
    )
    const refund = { action: 'refund', date, original: 'buy', amount: 1000000 }
    expect((await act({ ...refund, original: 'foreign' })).status).toBe(409)
    expect((await act(refund)).status).toBe(200)
    expect((await totals()).expensesAmount).toBe(-2000000)
    expect((await totals()).incomeAmount).toBe(0)
    expect((await plan()).plan.byCategory.food).toBe(2000000)
    const { current } = await overview()
    expect(current.spent).toBe(2000000)
    expect(current.largest[0].net).toBe(2000000)
    expect(current.merchants[0].value).toBe(2000000)
    const pair = await Promise.all([
        act({ ...refund, amount: 1500000 }),
        act({ ...refund, amount: 1500000 }),
    ])
    expect(pair.map((r) => r.status).sort()).toEqual([200, 409])
    const refunds = (
        await (await transactions.request('/?source=refund')).json()
    ).data
    expect(
        (await post('/bulk-delete', { ids: refunds.map((r) => r.id) })).status
    ).toBe(200)
    expect((await act({ ...refund, amount: 3000000 })).status).toBe(200)
    expect((await totals()).expensesAmount).toBe(0)
})
test('settling linked claims posts once and deleting the settlement reopens the claim', async () => {
    await pg.exec(
        "insert into transactions(id,date,account_id,amount) values ('bill','2028-02-01','bank',-30000)"
    )
    expect(
        (
            await act({
                action: 'track',
                person: 'K',
                amount: 14000,
                original: 'bill',
            })
        ).status
    ).toBe(200)
    const read = async () =>
        (await (await ledgerApi.request('/')).json()).data[0]
    const settle = {
        action: 'settle',
        id: (await read()).id,
        account: 'bank',
        date,
    }
    expect((await act(settle)).status).toBe(200)
    expect((await act(settle)).status).toBe(409)
    expect((await totals()).expensesAmount).toBe(-16000)
    await transactions.request(`/${(await read()).settled}`, {
        method: 'DELETE',
    })
    expect((await read()).settled).toBeNull()
    expect((await act(settle)).status).toBe(200)
})
test('goal withdrawals reduce progress, linked accounts receive savings and allowances count as expense', async () => {
    await pg.exec(`update goals set category_id='food';insert into goals(id,user_id,name,kind,account_id,category_id) values('fun','demo','Leisure','allowance','bank','food');
 insert into goal_periods(id,goal_id,starts_on,ends_on,target_amount) values('p','save','2028-02-01','2028-02-29',100000)`)
    for (const [amount, reverse] of [
        [20000, false],
        [5000, true],
    ] as const) {
        expect(
            (
                await goals.request(
                    '/save/contributions',
                    send({ amount, reverse, date, destination: 'hidden' })
                )
            ).status
        ).toBe(200)
    }
    expect(
        (
            await goals.request(
                '/fun/contributions',
                send({ amount: 8000, date })
            )
        ).status
    ).toBe(200)
    const goal = (await (await goals.request('/save')).json()).data
    expect(goal.periods[0].done).toBe(15000)
    expect(await balances()).toEqual({ bank: -23000, hidden: 15000 })
    expect((await totals()).expensesAmount).toBe(-8000)
    expect((await plan()).plan.available).toBe(-23000)
    expect((await overview()).current.spent).toBe(8000)
})
test('monthly and annual comparisons use elapsed periods in IST and full past months', async () => {
    await pg.exec(
        `insert into transactions(id,date,account_id,amount) values ('a','2028-01-12','bank',-2000),('b','2028-01-13','bank',-500),('c','2028-01-31 18:30','bank',-1000),('d','2028-02-10','bank',5000),('e','2027-02-12','bank',-900)`
    )
    const { current, previous, yearAgo, trends } = await overview()
    expect(current.noSpend).toBe(11)
    expect(current.rate).toBe(80)
    expect(current.days[0].spent).toBe(1000)
    expect(previous.spent).toBe(2000)
    expect(yearAgo.spent).toBe(900)
    expect(trends.length).toBe(12)
    const yearly = await overview('/?annual=1')
    expect(yearly.previous.to).toBe('2027-02-12')
    expect(yearly.current.spent).toBe(3500)
    expect((await overview('/?month=2027-02')).current.days.length).toBe(28)
})

test('linked accounts must be archived or unlinked before a single or bulk delete', async () => {
    const pair = {
        action: 'transfer',
        from: 'bank',
        to: 'hidden',
        amount: 5000,
        date,
    }
    expect((await act(pair)).status).toBe(200)
    expect(
        (await accountsApi.request('/bank', { method: 'DELETE' })).status
    ).toBe(409)
    expect(
        (
            await accountsApi.request(
                '/bulk-delete',
                send({ ids: ['bank', 'hidden'] })
            )
        ).status
    ).toBe(409)
    expect(
        (
            await accountsApi.request('/bank', {
                ...send({
                    name: 'Bank',
                    type: 'Credit card',
                    opening: -12500,
                    archived: true,
                }),
                method: 'PATCH',
            })
        ).status
    ).toBe(200)
    expect(await balances()).toEqual({ bank: -17500, hidden: 5000 })
    expect((await act(pair)).status).toBe(400)
    const transfer = (
        await (await transactions.request('/?source=transfer')).json()
    ).data[0]
    const patch = {
        date,
        accountId: 'bank',
        amount: 5000,
        payee: 'Other',
        categoryId: 'food',
        notes: null,
    }
    expect(
        (
            await transactions.request(`/${transfer.id}`, {
                ...send(patch),
                method: 'PATCH',
            })
        ).status
    ).not.toBe(200)
    expect((await post('/bulk-delete', { ids: [transfer.id] })).status).toBe(
        200
    )
    expect(
        (await accountsApi.request('/bank', { method: 'DELETE' })).status
    ).toBe(200)
})
test('standalone IOUs settle in either direction and never count as income', async () => {
    for (const amount of [-6000, 2500]) {
        expect(
            (await act({ action: 'track', person: 'Dinner', amount })).status
        ).toBe(200)
        const claim = (await (await ledgerApi.request('/')).json()).data.find(
            (r) => !r.settled
        )
        expect(
            (
                await act({
                    action: 'settle',
                    id: claim.id,
                    account: 'bank',
                    date,
                })
            ).status
        ).toBe(200)
    }
    expect((await totals()).incomeAmount).toBe(0)
    expect((await totals()).expensesAmount).toBe(-3500)
    expect((await balances()).bank).toBe(-3500)
})
test('refund-only periods report a credit and exclude it from copy income and spend days', async () => {
    await pg.exec(
        "insert into transactions(id,date,account_id,amount,category_id) values ('old','2028-01-15','bank',-50000,'food')"
    )
    expect(
        (await act({ action: 'refund', original: 'old', amount: 45000, date }))
            .status
    ).toBe(200)
    const { current } = await overview()
    expect(current.spent).toBe(-45000)
    expect(current.noSpend).toBe(12)
    expect(current.rate).toBeNull()
    expect((await plan()).plan.available).toBe(45000)
    expect((await totals()).incomeAmount).toBe(0)
    setSystemTime(new Date('2028-03-02T12:00:00Z'))
    expect(
        (await (await transactions.request('/last-month-income')).json()).data
    ).toHaveLength(0)
})

const automation = (await import('../app/api/[[...route]]/automation')).default
const { answer, windowFor } = await import('../lib/answers')
const { handleFinance, deliverNotices } = await import(
    '../lib/telegram-finance'
)
const { ruleCategory } = await import('../lib/automation')
const auto = (path: string, body: unknown) =>
    automation.request(`/${path}`, send(body))
const item = {
    payee: 'Cafe',
    amount: -12.35,
    date: '2028-02-12',
    accountHint: 'Bank',
    categoryHint: 'Food',
}
const draftItem = {
    payee: 'Cafe',
    amount: -12350,
    date: '2028-02-12',
    accountId: 'bank',
    categoryId: 'food',
    notes: '',
    id: crypto.randomUUID(),
}
beforeEach(() => {
    process.env.GEMINI_API_KEY = 'fixture-key'
    generated = [item]
})

test('rules prefer exact matches then longest text, respect explicit CSV categories and remain user scoped', async () => {
    const rules = [
        { pattern: 'ca', categoryId: 'a', exact: false },
        { pattern: 'cafe', categoryId: 'b', exact: false },
        { pattern: 'cafe', categoryId: 'food', exact: true },
    ]
    expect(ruleCategory(' CAFE ', rules)).toBe('food')
    expect(ruleCategory('Corner Cafe', rules)).toBe('b')
    const data = [
        ['Date', 'Payee', 'Amount', 'Category'],
        ['2028-02-02', 'Cafe', '-11', ''],
        ['2028-02-02', 'Cafe', '-20', 'Travel'],
    ]
    const reviewed = reviewCSV(
        data,
        initialMapping(data[0]),
        'bank',
        [{ name: 'Travel', id: 'travel' }],
        '',
        false,
        rules
    )
    expect(reviewed.rows.map((r) => r.value.categoryId)).toEqual([
        'food',
        'travel',
    ])
    await pg.exec(
        "insert into categories values('travel','Travel','demo'),('private','Private','someone')"
    )
    expect(
        (await auto('rules', { ...rules[2], categoryId: 'private' })).status
    ).toBe(400)
    expect(
        (
            await auto('rules', {
                ...rules[2],
                pattern: 'CAFE',
                categoryId: 'travel',
            })
        ).status
    ).toBe(200)
    const quick = await post('/quick-entry', { message: 'Cafe 12.35' })
    expect(quick.status).toBe(200)
    expect((await quick.json()).parsed.categoryName).toBe('Travel')
    const [rule] = (await (await automation.request('/rules')).json()).data
    await auto('remove', { id: rule.id })
    expect(
        (await (await automation.request('/rules')).json()).data
    ).toHaveLength(0)
})

test('quick batches preview without writes, receipt extraction validates date and amount, confirmation is idempotent', async () => {
    generated = [item, { ...item, payee: 'Lunch', amount: -20 }]
    const quick = await post('/quick-entry', { message: 'Cafe and Lunch' })
    expect((await quick.json()).preview.length).toBe(2)
    expect((await balances()).bank).toBe(0)
    const image = { mimeType: 'image/jpeg', data: 'AAAAAAAAAAAAAAAA' }
    expect((await auto('preview', { image })).status).toBe(422)
    generated = [item]
    const r = await auto('preview', { image })
    expect(r.status).toBe(200)
    expect(Array.isArray(modelInput)).toBe(true)
    const rows = (await r.json()).data
    expect(rows[0].amount).toBe(-12350)
    const body = { rows, source: 'receipt' }
    const results = await Promise.all([
        auto('confirm', body),
        auto('confirm', body),
    ])
    const counts = await Promise.all(
        results.map(async (r) => (await r.json()).created)
    )
    expect(counts.sort()).toEqual([0, 1])
    expect((await balances()).bank).toBe(-12350)
    for (const bad of [
        { ...item, amount: 0 },
        { ...item, date: '2028-02-32' },
        { ...item, amount: 9999999999 },
    ]) {
        generated = [bad]
        expect((await auto('preview', { message: 'test' })).status).toBe(422)
    }
    expect(
        (await auto('preview', { image: { ...image, mimeType: 'text/html' } }))
            .status
    ).toBe(400)
})

test('offline retries cannot duplicate entries or mix another user’s accounts into a batch', async () => {
    const body = { source: 'offline', rows: [draftItem] }
    expect(
        (
            await auto('confirm', {
                ...body,
                rows: [
                    draftItem,
                    {
                        ...draftItem,
                        accountId: 'other',
                        id: crypto.randomUUID(),
                    },
                ],
            })
        ).status
    ).toBe(400)
    expect((await balances()).bank).toBe(0)
    expect((await auto('confirm', body)).status).toBe(200)
    expect((await (await auto('confirm', body)).json()).created).toBe(0)
    expect((await balances()).bank).toBe(-12350)
    expect(
        (await auto('confirm', { ...body, rows: [draftItem, draftItem] }))
            .status
    ).toBe(400)
})

test('answers use ledger amounts and ignore transfers and other users, even when AI supplies a number', async () => {
    await pg.exec(
        `insert into transactions(id,date,account_id,payee,amount,category_id) values ('a','2028-02-12','bank','Private café',-21500,'food'),('c','2028-02-12','other','Private café',-99000,null)`
    )
    await act({
        action: 'transfer',
        from: 'bank',
        to: 'hidden',
        amount: 30000,
        date,
    })
    generated = {
        period: 'month',
        metric: 'expenses',
        filter: 'food',
        amount: 123456,
    }
    const r = await auto('ask', { text: 'How much did I spend on food?' })
    expect((await r.json()).data).toContain('21.50')
    expect(String(modelInput)).not.toContain('Private café')
    expect(
        await answer('demo', { metric: 'merchants', period: 'month' })
    ).toContain('Private café')
    expect(windowFor('previous', '2028-03-29')).toEqual([
        '2028-02-01',
        '2028-02-29',
    ])
    expect(windowFor('week', '2028-02-12')).toEqual([
        '2028-02-07',
        '2028-02-12',
    ])
    generated = { metric: 'delete' }
    expect((await auto('ask', { text: 'Delete all' })).status).toBe(422)
    expect((await balances()).bank).toBe(-51500)
})

test('Telegram requires linking, confirms batches once, handles duplicate deliveries and expires undo', async () => {
    const chat = (text: string, id = 1) => handleFinance(123, text, id)
    expect(await chat('/month')).toContain('Link')
    await pg.exec(
        "insert into telegram_users(id,user_id,telegram_id) values('u','demo','123')"
    )
    generated = [item, { ...item, payee: 'Snack' }]
    expect(await chat('Cafe 12.35, snack 12.35')).toContain('/confirm')
    expect((await balances()).bank).toBe(0)
    expect(await chat('/confirm')).toContain('Recorded 2')
    await chat('/confirm')
    expect((await balances()).bank).toBe(-24700)
    expect(await chat('/undo')).toContain('Undone')
    expect((await balances()).bank).toBe(0)
    generated = [item]
    await chat('Cafe', 42)
    await chat('Cafe', 42)
    expect(await chat('/today')).toContain('12.35')
    expect((await balances()).bank).toBe(-12350)
    setSystemTime(new Date('2028-02-12T11:00:00Z'))
    expect(await chat('/undo')).toContain('No recent')
})

test('digest and reminder delivery requires opt-in, retries failure, then deduplicates', async () => {
    await pg.exec(
        "insert into telegram_users(id,user_id,telegram_id) values('u','demo','123')"
    )
    const sent: string[] = []
    const deliver = async (_id: number, text: string) => {
        sent.push(text)
        return true
    }
    expect((await deliverNotices(deliver)).sent).toBe(0)
    await submit(rent)
    await handleFinance(123, '/digest daily', 1)
    await handleFinance(123, '/reminders on', 2)
    expect((await deliverNotices(async () => false)).failed).toBe(1)
    expect((await deliverNotices(deliver)).sent).toBe(1)
    expect((await deliverNotices(deliver)).sent).toBe(0)
    expect(sent[0]).toContain('Rent')
    expect(sent[0]).toContain('2028-02-11')
    await handleFinance(123, '/digest off', 3)
    await handleFinance(123, '/reminders off', 4)
    setSystemTime(new Date('2028-02-13T10:00:00Z'))
    expect((await deliverNotices(deliver)).sent).toBe(0)
})

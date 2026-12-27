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
        truncate accounts, categories, goals cascade;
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

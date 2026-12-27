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
                for (const query of queries) await query
                await pg.exec('commit')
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

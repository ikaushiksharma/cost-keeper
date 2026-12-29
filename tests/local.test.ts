import {
    afterAll,
    beforeAll,
    beforeEach,
    expect,
    setSystemTime,
    test,
} from 'bun:test'

import { applyOp, canWrite, findRead } from '../lib/local/api'
import { type Book, dayFor, toBook } from '../lib/local/book'
import { Refused } from '../lib/local/change'
import type { Chunk, Op, SyncReply } from '../lib/ops'
import { migrate, pg } from './database'

// The device works everything out by itself, so it has to agree with the server
// on every screen and after every change. These run both and compare.

const route = await import('../app/api/[[...route]]/route')

beforeAll(migrate, 30000)
afterAll(() => {
    setSystemTime()
})
beforeEach(async () => {
    setSystemTime(new Date('2028-02-12T10:00:00Z'))
    await pg.exec(`
        truncate accounts, categories, goals, telegram_users, settings, schedules, budgets, reimbursements, merchant_rules, applied_ops cascade;
        insert into accounts(id,name,user_id,opening,exclude_from_home,archived) values
        ('bank','Bank','demo',500000,false,false),('cash','Cash','demo',0,false,false),
        ('hidden','Hidden','demo',0,true,false),('closed','Closed','demo',0,false,true),
        ('fund','Fund','demo',0,false,false),('other','Other','someone',0,false,false);
        insert into categories(id,name,user_id,icon,color) values
        ('food','Food','demo','🍱','#0d9488'),('pay','Pay','demo',null,null),('trip','Trip','demo',null,null),('theirs','Theirs','someone',null,null);
        insert into settings(user_id,default_account_id,default_category_id) values('demo','bank','food');
        insert into goals(id,user_id,name,kind,account_id,category_id,sort_order,status) values
        ('save','demo','Saving','save','fund','pay',1,'active'),('goa','demo','Goa','allowance','cash','trip',0,'active'),
        ('bare','demo','Bare','payoff',null,null,2,'paused'),('foreign','someone','Theirs','save','other',null,0,'active');
        insert into goal_periods(id,goal_id,starts_on,ends_on,target_amount,carry_in) values
        ('p1','save','2028-01-01','2028-06-30',900000,1000),('p2','save','2027-07-01','2027-12-31',800000,0),('p3','goa','2028-02-01','2028-02-29',90000,0);
        insert into transactions(id,date,account_id,category_id,amount,payee,notes,source,goal_id,goal_role,linked_id,returned) values
        ('old','2027-02-10T05:00:00Z','bank','food',-70000,'Year ago',null,'manual',null,null,null,0),
        ('pay1','2028-01-30T19:00:00Z','bank','pay',900000,'Employer','January','manual',null,null,null,0),
        ('pay2','2028-02-01T05:00:00Z','bank','pay',910000,'Employer',null,'manual',null,null,null,0),
        ('dup','2028-02-28T19:00:00Z','bank',null,900000,'Employer',null,'legacy',null,null,null,0),
        ('late','2028-01-31T18:29:59Z','cash','food',-1500,'Just January','#TEAM lunch','manual',null,null,null,0),
        ('early','2028-01-31T18:30:00Z','cash','food',-2500,'Just February',null,'csv',null,null,null,0),
        ('meal','2028-02-05T05:00:00Z','bank','food',-64000,'Dinner','with Asha','manual',null,null,null,5000),
        ('back','2028-02-06T05:00:00Z','bank','food',5000,'Dinner','Asha','refund',null,null,'meal',0),
        ('none','2028-02-06T06:00:00Z','bank',null,-3000,null,null,'manual',null,null,null,0),
        ('sip','2028-02-05T05:00:00Z','fund','pay',-50000,'SIP',null,'goals','save','contribution',null,0),
        ('unsip','2028-02-07T05:00:00Z','fund','pay',10000,'SIP',null,'goals','save','contribution',null,0),
        ('mark','2028-02-01T05:00:00Z','fund','pay',900000,'Target',null,'goals','save','target',null,0),
        ('hotel','2028-02-08T05:00:00Z','cash','trip',-20000,'Hotel',null,'goals','goa','contribution',null,0),
        ('unseen','2028-02-08T05:00:00Z','hidden','food',-9000,'Hidden',null,'manual',null,null,null,0),
        ('soon','2028-02-20T05:00:00Z','bank','food',-12000,'Next week',null,'manual',null,null,null,0),
        ('gone','2028-01-08T05:00:00Z','closed','pay',4000,'Old job',null,'manual',null,null,null,0),
        ('secret','2028-02-08T05:00:00Z','other','theirs',-9000,'Not yours',null,'manual',null,null,null,0);
        insert into transactions(id,date,account_id,amount,payee,source) values
        ('t1','2028-02-03T05:00:00Z','bank',-30000,'To Cash','transfer'),('t2','2028-02-03T05:00:00Z','cash',30000,'From Bank','transfer');
        update transactions set linked_id=case id when 't1' then 't2' else 't1' end where id in ('t1','t2');
        insert into schedules(id,user_id,revision,name,amount,account_id,category_id,unit,frequency,anchor,due,until,automatic,subscription,paused) values
        ('rent','demo','r1','Rent',-24000,'bank','pay','month',1,31,'2028-01-31',null,false,false,false),
        ('gym','demo','r2','Gym',-1500,'hidden','food','week',2,10,'2028-01-10',null,true,true,true),
        ('last','demo','r3','Last',-1500,'bank','food','month',1,12,'2028-02-12','2028-02-20',false,false,false);
        insert into budgets(id,user_id,month,category_id,amount) values
        ('["demo","2028-01",null]','demo','2028-01',null,300000),('["demo","2028-01","food"]','demo','2028-01','food',40000),('["demo","2028-02","food"]','demo','2028-02','food',50000);
        insert into reimbursements(id,user_id,person,amount,original_id,created) values
        ('c1','demo','Asha',20000,'meal','2028-02-05'),('c2','demo','Ravi',-7000,null,'2028-02-06');
        insert into merchant_rules(id,user_id,pattern,exact,category_id) values('["demo","swiggy",false]','demo','swiggy',false,'food');
    `)
})

const request = (
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
    op?: Op
) =>
    route[method](
        new Request(`http://localhost/api${path}`, {
            method,
            headers: {
                'content-type': 'application/json',
                ...(op && { 'x-op-id': op.id, 'x-op-user': 'demo' }),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        })
    )

test('income copies can only be replayed from the offline queue', async () => {
    const path = '/transactions/copy-income'
    expect(canWrite('POST', path)).toBe(false)
    const response = await request('POST', path, {
        ids: ['pay1'],
        month: '2028-02',
    })
    expect(response.status).toBe(410)
})

async function pull(known: Record<string, string> = {}): Promise<SyncReply> {
    const response = await request('POST', '/sync', { known })
    expect(response.status).toBe(200)
    return response.json()
}
const download = async () => toBook('demo', false, (await pull()).changed)

const json = (value: unknown) => JSON.parse(JSON.stringify(value))

// Rows that come in no particular order, and times only the server knows.
function tidy(value: unknown): unknown {
    if (Array.isArray(value)) {
        const rows = value.map(tidy)
        return rows.sort((a, b) =>
            JSON.stringify(a).localeCompare(JSON.stringify(b))
        )
    }
    if (!value || typeof value !== 'object') return value
    return Object.fromEntries(
        Object.entries(value)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, field]) => [
                key,
                key === 'created' || key === 'createdAt'
                    ? null
                    : key === 'archivedAt'
                      ? !!field
                      : tidy(field),
            ])
    )
}

const ORDERED = [
    '/transactions?from=2027-01-01&to=2028-12-31&limit=100',
    '/transactions?from=2027-01-01&to=2028-12-31&limit=7&offset=4',
    '/transactions?sort=old&limit=100',
    '/transactions?sort=largest&limit=100',
    '/transactions?sort=smallest&limit=100',
    '/transactions?sort=payee&limit=100',
    '/transactions?from=2028-02-01&to=2028-02-12&home=1',
    '/goals?status=all',
    '/goals/stats',
    '/automation/rules',
]
const UNORDERED = [
    '/transactions',
    ...['income', 'expense', 'goal', 'flow'].map(
        (kind) => `/transactions?from=2027-01-01&kind=${kind}&limit=100`
    ),
    '/transactions?from=2028-01-01&q=team',
    '/transactions?from=2028-01-01&q=saving',
    '/transactions?from=2028-01-01&categories=food,none',
    '/transactions?from=2028-01-01&accounts=cash,hidden&min=2000&max=20000',
    '/transactions?from=2028-01-01&source=refund',
    '/transactions?accountId=other',
    '/transactions/meal',
    '/transactions/secret',
    '/accounts',
    '/accounts/bank',
    '/accounts/other',
    '/categories',
    '/categories/food',
    '/settings',
    '/summary',
    '/summary?from=2028-01-01&to=2028-02-29',
    '/summary?from=2028-02-05&to=2028-02-09&accountId=bank',
    '/summary?from=2020-02-05&to=2020-02-09',
    '/reports',
    '/reports?month=2028-01',
    '/reports?month=2028-02&annual=1',
    '/reports?month=2028-01&accountId=cash',
    '/planning',
    '/planning?month=2028-01',
    '/planning?home=1',
    '/planning?accountId=hidden',
    '/ledger',
    '/goals',
    '/goals/save',
    '/goals/foreign',
    '/goals/stats?goalId=goa',
    '/goals/save/contributions',
    '/goals/save/contributions?from=2028-02-06&to=2028-02-10',
]

function ask(book: Book, method: string, url: string, body?: unknown) {
    const { pathname, searchParams } = new URL(url, 'http://x')
    const read = findRead(method, pathname)
    if (!read) throw Error(`No local answer for ${url}`)
    try {
        return json(read(book, Object.fromEntries(searchParams), body))
    } catch (error) {
        if (error instanceof Refused) return { status: error.status }
        throw error
    }
}

async function expectSameScreens(book: Book) {
    for (const url of [...ORDERED, ...UNORDERED]) {
        const response = await request('GET', url)
        const server = response.ok
            ? await response.json()
            : { status: response.status }
        // An empty period adds up to nothing on the server, and to 0 here.
        if (url.startsWith('/summary'))
            for (const key of ['income', 'expenses', 'remaining'])
                server.data[`${key}Amount`] ??= 0
        const local = ask(book, 'GET', url)
        if (ORDERED.includes(url)) {
            const ids = ({ data }: { data: { id?: string }[] }) =>
                data.map((row) => row.id)
            expect({ url, ids: ids(local) }).toEqual({ url, ids: ids(server) })
        }
        expect({ url, answer: tidy(local) }).toEqual({
            url,
            answer: tidy(server),
        })
    }
}

test('every screen reads the same from the device as from the server', async () => {
    await expectSameScreens(await download())
    const body = { accountId: 'bank', days: ['2028-02-01', '2028-02-05'] }
    const matches = await request('POST', '/transactions/import-matches', body)
    expect(
        tidy(
            ask(await download(), 'POST', '/transactions/import-matches', body)
        )
    ).toEqual(tidy(await matches.json()))
})

test('claims are listed newest first', async () => {
    const { data } = ask(await download(), 'GET', '/ledger')
    expect(data.map((claim: { id: string }) => claim.id)).toEqual(['c2', 'c1'])
})

test('nobody else’s data is sent', async () => {
    const text = JSON.stringify(await pull())
    for (const id of ['secret', 'theirs', 'foreign', 'someone'])
        expect(text).not.toContain(id)
})

let count = 0
const op = (method: string, path: string, body?: unknown): Op => ({
    id: `op${count++}`,
    method,
    path,
    body,
    at: new Date().toISOString(),
})
const post = (path: string, body: unknown) => op('POST', path, body)
const entry = {
    accountId: 'cash',
    amount: -4500,
    categoryId: 'food',
    date: '2028-02-11T18:30:00.000Z',
    payee: '',
    notes: '',
}
const draft = {
    id: '3f0c5bb0-5a0a-4b51-9d0b-0a4fd3f3c001',
    payee: 'Tea',
    notes: '',
    date: '2028-02-10',
    amount: -2000,
    categoryId: 'food',
    accountId: 'cash',
}
const period = {
    startsOn: '2028-07-01',
    endsOn: '2028-12-31',
    targetAmount: 500000,
    label: ' Second half ',
}
const goal = { name: ' Laptop ', kind: 'save', cadence: 'half_year', period }
const schedule = {
    action: 'save',
    name: 'Water',
    amount: -900,
    accountId: 'cash',
    categoryId: 'food',
    due: '2028-02-29',
    until: null,
    frequency: 1,
    unit: 'month',
    automatic: false,
    subscription: false,
}

// Each runs from the same starting data. A list is made in order, on what the
// earlier ones left. Refused changes must be refused by both.
const CHANGES: Record<string, Op[]> = {
    'add an account': [
        post('/accounts', { name: 'Card', type: 'Credit card' }),
    ],
    'edit an account': [
        op('PATCH', '/accounts/cash', {
            name: 'Wallet',
            opening: 700,
            archived: true,
        }),
        op('PATCH', '/accounts/other', { name: 'Mine now' }),
    ],
    'delete a linked account': [op('DELETE', '/accounts/cash')],
    'delete an account': [
        op('DELETE', '/accounts/hidden'),
        op('DELETE', '/accounts/fund'),
        post('/accounts/bulk-delete', { ids: ['closed', 'nothing'] }),
    ],
    'add and edit a category': [
        post('/categories', { name: 'Fuel', icon: '⛽' }),
        op('PATCH', '/categories/food', { name: 'Meals', color: '#112233' }),
        op('PATCH', '/categories/theirs', { name: 'Mine now' }),
    ],
    'delete categories': [
        op('DELETE', '/categories/food'),
        post('/categories/bulk-delete', { ids: ['trip', 'pay'] }),
    ],
    'change settings': [
        op('PATCH', '/settings', { dateTimeMode: true }),
        op('PATCH', '/settings', { defaultAccountId: 'cash' }),
        op('PATCH', '/settings', { defaultAccountId: 'other' }),
        op('PATCH', '/settings', { defaultCategoryId: null }),
    ],
    'merchant rules': [
        post('/automation/rules', {
            pattern: ' Uber ',
            exact: true,
            categoryId: 'trip',
        }),
        post('/automation/rules', {
            pattern: 'SWIGGY',
            exact: false,
            categoryId: 'trip',
        }),
        post('/automation/rules', {
            pattern: 'x',
            exact: false,
            categoryId: 'theirs',
        }),
        post('/automation/remove', { id: '["demo","swiggy",false]' }),
    ],
    'reviewed entries': [
        post('/automation/confirm', { rows: [draft], source: 'batch' }),
        post('/automation/confirm', { rows: [draft], source: 'batch' }),
        post('/automation/confirm', {
            rows: [{ ...draft, accountId: 'closed' }],
            source: 'batch',
        }),
    ],
    'add a transaction': [
        post('/transactions', entry),
        post('/transactions', { ...entry, payee: 'Bus', notes: 'Late' }),
        post('/transactions', { ...entry, accountId: 'other' }),
        post('/transactions', { ...entry, amount: 'lots' }),
    ],
    'edit a transaction': [
        op('PATCH', '/transactions/early', { ...entry, payee: 'Moved' }),
        op('PATCH', '/transactions/early', {
            ...entry,
            date: '2027-12-31T18:30:00.000Z',
        }),
        // Transfers, purchases with money back, and other people's.
        op('PATCH', '/transactions/t1', entry),
        op('PATCH', '/transactions/meal', entry),
        op('PATCH', '/transactions/secret', entry),
    ],
    'delete a transfer': [op('DELETE', '/transactions/t2')],
    'delete a refund': [op('DELETE', '/transactions/back')],
    'delete a purchase with a refund and a claim': [
        op('DELETE', '/transactions/meal'),
        op('DELETE', '/transactions/meal'),
    ],
    'delete several': [
        post('/transactions/bulk-delete', {
            ids: ['back', 't1', 'late', 'secret'],
        }),
    ],
    'import a file': [post('/transactions/bulk-create', [entry, entry])],
    'replay queued income copies': [
        post('/transactions/copy-income', {
            ids: ['pay1', 'gone', 'late'],
            month: '2028-02',
        }),
        post('/transactions/copy-income', { ids: ['pay1'], month: '2028-02' }),
    ],
    transfer: [
        post('/ledger', {
            action: 'transfer',
            from: 'bank',
            to: 'fund',
            amount: 9000,
            date: '2028-02-11',
        }),
        post('/ledger', {
            action: 'transfer',
            from: 'bank',
            to: 'bank',
            amount: 9000,
            date: '2028-02-11',
        }),
        post('/ledger', {
            action: 'transfer',
            from: 'bank',
            to: 'closed',
            amount: 9000,
            date: '2028-02-11',
        }),
    ],
    'adjust a balance': [
        post('/ledger', {
            action: 'adjust',
            account: 'cash',
            amount: -300,
            reason: ' Counted ',
            date: '2028-02-12',
        }),
    ],
    refund: [
        post('/ledger', {
            action: 'refund',
            original: 'meal',
            amount: 10000,
            date: '2028-02-11',
        }),
        // More than is left, before the purchase, and of an income.
        post('/ledger', {
            action: 'refund',
            original: 'meal',
            amount: 60000,
            date: '2028-02-11',
        }),
        post('/ledger', {
            action: 'refund',
            original: 'early',
            amount: 100,
            date: '2028-01-31',
        }),
        post('/ledger', {
            action: 'refund',
            original: 'pay1',
            amount: 100,
            date: '2028-02-11',
        }),
    ],
    reimbursements: [
        post('/ledger', {
            action: 'track',
            original: 'early',
            person: 'Mira',
            amount: 1000,
        }),
        post('/ledger', {
            action: 'track',
            original: 'early',
            person: 'Mira',
            amount: 9000,
        }),
        post('/ledger', { action: 'track', person: 'Lender', amount: -800 }),
        post('/ledger', {
            action: 'settle',
            id: 'c1',
            account: 'cash',
            date: '2028-02-10',
        }),
        post('/ledger', {
            action: 'settle',
            id: 'c1',
            account: 'cash',
            date: '2028-02-10',
        }),
        post('/ledger', {
            action: 'settle',
            id: 'c2',
            account: 'bank',
            date: '2028-02-10',
        }),
        post('/ledger', { action: 'cancel', id: 'c2' }),
    ],
    'cancel a claim': [post('/ledger', { action: 'cancel', id: 'c2' })],
    'add a goal': [
        post('/goals', goal),
        post('/goals', { ...goal, categoryId: 'food', accountId: 'cash' }),
        post('/goals', { ...goal, accountId: 'other' }),
    ],
    'edit a goal': [
        op('PATCH', '/goals/save', { name: 'House', status: 'archived' }),
        op('PATCH', '/goals/save', { status: 'active', accountId: null }),
        op('PATCH', '/goals/foreign', { name: 'Mine' }),
        op('PATCH', '/goals/reorder', { ids: ['bare', 'save', 'foreign'] }),
    ],
    'delete a goal': [op('DELETE', '/goals/save'), op('DELETE', '/goals/goa')],
    'goal periods': [
        post('/goals/save/periods', period),
        post('/goals/save/periods', period),
        op('PATCH', '/goals/save/periods/p1', {
            ...period,
            startsOn: '2028-01-01',
            endsOn: '2028-05-31',
        }),
        op('PATCH', '/goals/save/periods/p1', period),
        op('DELETE', '/goals/save/periods/p2'),
        op('DELETE', '/goals/save/periods/p3'),
    ],
    contribute: [
        post('/goals/save/contributions', {
            amount: 7000,
            date: entry.date,
            destination: 'bank',
        }),
        post('/goals/bare/contributions', {
            amount: 7000,
            date: entry.date,
            accountId: 'cash',
            payee: 'First',
        }),
        post('/goals/bare/contributions', { amount: 7000, date: entry.date }),
        post('/goals/goa/contributions', {
            amount: 7000,
            date: entry.date,
            reverse: true,
        }),
        post('/goals/goa/contributions', {
            amount: 7000,
            date: entry.date,
            destination: 'bank',
        }),
    ],
    budgets: [
        post('/planning', {
            action: 'budget',
            month: '2028-02',
            amount: 90000,
            categoryId: null,
        }),
        post('/planning', {
            action: 'budget',
            month: '2028-02',
            amount: 60000,
            categoryId: 'food',
        }),
        post('/planning', {
            action: 'budget',
            month: '2028-01',
            amount: null,
            categoryId: 'food',
        }),
    ],
    'copy budgets': [
        post('/planning', { action: 'copy', month: '2028-02', roll: true }),
        post('/planning', { action: 'copy', month: '2030-01', roll: false }),
    ],
    'add and edit a scheduled payment': [
        post('/planning', schedule),
        post('/planning', {
            ...schedule,
            target: { id: 'rent', revision: 'r1' },
            due: '2028-01-31',
        }),
        post('/planning', {
            ...schedule,
            target: { id: 'rent', revision: 'r1' },
        }),
        post('/planning', { ...schedule, subscription: true, amount: 5 }),
    ],
    'record scheduled payments': [
        post('/planning', {
            action: 'post',
            id: 'rent',
            revision: 'r1',
            amount: 25000,
        }),
        post('/planning', { action: 'post', id: 'last', revision: 'r3' }),
        post('/planning', { action: 'post', id: 'gym', revision: 'r2' }),
    ],
    'skip, pause, resume and delete schedules': [
        post('/planning', { action: 'skip', id: 'rent', revision: 'r1' }),
        post('/planning', { action: 'resume', id: 'gym', revision: 'r2' }),
        post('/planning', { action: 'pause', id: 'last', revision: 'r3' }),
        post('/planning', { action: 'delete', id: 'last', revision: 'r3' }),
    ],
}

function attempt(book: Book, change: Op) {
    try {
        return { book: applyOp(book, change).book, status: 200 }
    } catch (error) {
        if (!(error instanceof Refused)) throw error
        return { book, status: error.status }
    }
}

const send = (change: Op) =>
    request(change.method as 'POST', change.path, change.body, change)

test('invalid income copy months are refused on the device and server', async () => {
    const book = await download()
    for (const month of ['2028-00', '2027-13']) {
        const change = post('/transactions/copy-income', {
            ids: ['pay1'],
            month,
        })
        expect(attempt(book, change).status).toBe(400)
        expect((await send(change)).status).toBe(400)
    }
})

test('a February income copy synced twice in March posts once on leap day', async () => {
    const change = post('/transactions/copy-income', {
        ids: ['pay1'],
        month: '2028-02',
    })
    setSystemTime(new Date('2028-03-01T10:00:00Z'))
    let book = await download()
    for (let i = 0; i < 2; i++) {
        book = applyOp(book, change).book
        expect((await send(change)).status).toBe(200)
        for (const ledger of [book, await download()]) {
            const copies = ledger.transactions.filter(
                (row) => row.source === 'copy'
            )
            expect(copies).toHaveLength(1)
            expect(dayFor(copies[0])).toBe('2028-02-29')
            expect(copies[0]).toMatchObject({
                amount: 900000,
                payee: 'Employer',
            })
        }
    }
})

for (const [name, changes] of Object.entries(CHANGES))
    test(`the device and the server agree: ${name}`, async () => {
        let book = await download()
        for (const change of changes) {
            const local = attempt(book, change)
            const { status } = await send(change)
            const step = JSON.stringify([
                change.method,
                change.path,
                change.body,
            ])
            expect({ step, status: local.status }).toEqual({ step, status })
            book = local.book
            expect({ step, book: tidy(json(book)) }).toEqual({
                step,
                book: tidy(json(await download())),
            })
        }
        await expectSameScreens(book)
    }, 20000)

test('changes made offline can build on each other', async () => {
    let book = await download()
    const account = post('/accounts', { name: 'New bank' })
    const category = post('/categories', { name: 'Books' })
    const spent = post('/transactions', {
        ...entry,
        accountId: account.id,
        categoryId: category.id,
    })
    const paused = post('/planning', {
        action: 'pause',
        id: 'rent',
        revision: 'r1',
    })
    const changes = [
        account,
        category,
        spent,
        op('PATCH', `/transactions/${spent.id}`, {
            ...entry,
            accountId: account.id,
            amount: -999,
        }),
        post('/ledger', {
            action: 'refund',
            original: spent.id,
            amount: 99,
            date: '2028-02-12',
        }),
        paused,
        post('/planning', {
            action: 'resume',
            id: 'rent',
            revision: paused.id,
        }),
    ]
    for (const change of changes) book = applyOp(book, change).book
    for (const change of changes) expect((await send(change)).status).toBe(200)
    expect(tidy(json(book))).toEqual(tidy(json(await download())))
})

test('a change sent twice is made once', async () => {
    const spent = post('/transactions', entry)
    const refund = post('/ledger', {
        action: 'refund',
        original: 'meal',
        amount: 10000,
        date: '2028-02-11',
    })
    for (const change of [spent, spent, refund, refund])
        expect((await send(change)).status).toBe(200)
    const both = post('/transactions', entry)
    const statuses = await Promise.all([send(both), send(both)])
    // The second may be asked to wait for the first.
    expect(statuses.some((r) => r.status === 200)).toBe(true)
    const book = await download()
    const ids = [spent.id, refund.id, both.id]
    expect(
        book.transactions.filter((t) => ids.some((id) => t.id.startsWith(id)))
    ).toHaveLength(3)
    expect(book.transactions.find((t) => t.id === 'meal')?.returned).toBe(15000)
})

test('a change cut short on the server is finished by sending it again', async () => {
    const spent = post('/transactions', entry)
    await send(spent)
    // As if the server had stopped after saving, before taking note of it.
    await pg.exec(`update applied_ops set done=false`)
    expect((await send(spent)).status).toBe(503)
    await pg.exec(`update applied_ops set created=now()-interval '2 minutes'`)
    expect((await send(spent)).status).toBe(200)
    expect((await send(spent)).status).toBe(200)
    const { transactions } = await download()
    expect(transactions.filter((t) => t.id === spent.id)).toHaveLength(1)
})

test('a refused change may be tried again', async () => {
    const fresh = post('/transactions', { ...entry, accountId: 'new' })
    expect((await send(fresh)).status).toBe(404)
    await pg.exec(
        `insert into accounts(id,name,user_id) values('new','New','demo')`
    )
    expect((await send(fresh)).status).toBe(200)
})

test('changes made by someone else signed in here before are not accepted', async () => {
    const response = await route.POST(
        new Request('http://localhost/api/accounts', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-op-id': 'theirs1',
                'x-op-user': 'someone',
            },
            body: JSON.stringify({ name: 'Wrong person' }),
        })
    )
    expect(response.status).toBe(401)
    expect((await download()).accounts).toHaveLength(5)
})

test('only the parts that changed are sent again', async () => {
    const first = await pull()
    const known = Object.fromEntries(
        first.changed.map((c: Chunk) => [c.key, c.version])
    )
    expect((await pull(known)).changed).toEqual([])

    // Telegram and scheduled payments write to the database directly.
    await pg.exec(`update transactions set payee='Edited' where id='late'`)
    expect((await pull(known)).changed.map((c) => c.key)).toEqual([
        'transactions:2028-01',
    ])

    await pg.exec(`delete from transactions where id='old'`)
    expect((await pull(known)).keys).not.toContain('transactions:2027-02')
})

test('a very long history arrives in parts, newest first', async () => {
    await pg.exec(`insert into transactions(id,date,account_id,amount)
        select 'big'||n, '2026-01-01'::timestamp + n * interval '1 hour','bank',-1 from generate_series(0,9999) n`)
    const chunks = new Map<string, Chunk>()
    let reply = await pull()
    expect(reply.more).toBe(true)
    for (let i = 0; i < 9; i++) {
        for (const chunk of reply.changed) chunks.set(chunk.key, chunk)
        if (!reply.more) break
        reply = await pull(
            Object.fromEntries([...chunks].map(([key, c]) => [key, c.version]))
        )
    }
    expect(reply.more).toBe(false)
    expect(toBook('demo', false, chunks.values()).transactions).toHaveLength(
        10018
    )
})

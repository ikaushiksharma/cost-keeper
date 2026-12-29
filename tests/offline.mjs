// Keeps using the app while the internet and the server come and go.
import assert from 'node:assert/strict'
import { browser, bundlePage, load, styles } from './page.mjs'

const { applyOp } = await load('lib/local/api.ts')
const bundle = await bundlePage(`
    import {createRoot} from 'react-dom/client'
    import {Toaster} from 'sonner'
    import {QueryProviders} from './providers/query-provider'
    import {SheetProvider} from './providers/sheet-provider'
    import {OfflineSession} from './features/offline/offline-session'
    import {SyncStatus} from './features/offline/sync-status'
    import {QuickTransactionEntry} from './components/quick-transaction-entry'
    import {Recent} from './features/transactions/components/recent'
    import Categories from './app/(dashboard)/categories/page'
    createRoot(document.getElementById('root')).render(
        <QueryProviders>
            <Toaster/><OfflineSession/><SheetProvider/><header><SyncStatus/></header>
            {location.pathname==='/'?<><QuickTransactionEntry/><Recent/></>:<Categories/>}
        </QueryProviders>
    )
`)

// The server runs the same rules, on its own copy.
let book = {
    user: 'test',
    automation: false,
    accounts: [
        {
            id: 'cash',
            name: 'Cash',
            userId: 'test',
            opening: 0,
            type: 'Cash',
            archived: false,
            excludeFromHome: false,
        },
    ],
    categories: [
        { id: 'food', name: 'Food', userId: 'test', icon: null, color: null },
    ],
    goals: [],
    goalPeriods: [],
    transactions: [],
    schedules: [],
    budgets: [],
    reimbursements: [],
    merchantRules: [],
    settings: [],
}
const done = new Set()
let mode = 'up'

function serve(route) {
    const request = route.request()
    const { pathname } = new URL(request.url())
    if (request.resourceType() === 'document')
        return route.fulfill({
            contentType: 'text/html',
            body: '<!doctype html><meta name="viewport" content="width=device-width"><main id="root"></main>',
        })
    if (mode === 'offline') return route.abort('internetdisconnected')
    if (mode === 'down')
        return route.fulfill({ status: 500, json: { error: 'Broken' } })
    if (pathname === '/api/sync') {
        const { known } = request.postDataJSON()
        const chunks = Object.entries(book)
            .filter(([, rows]) => Array.isArray(rows))
            .map(([key, rows]) => ({
                key,
                version: JSON.stringify(rows),
                rows,
            }))
        return route.fulfill({
            json: {
                keys: chunks.map((chunk) => chunk.key),
                changed: chunks.filter((c) => known[c.key] !== c.version),
                more: false,
                automation: false,
            },
        })
    }
    // Screens ask for these only until the first sync is done.
    if (request.method() === 'GET')
        return route.fulfill({ status: 503, json: { error: 'Not here' } })
    const id = request.headers()['x-op-id']
    assert.equal(request.headers()['x-op-user'], 'test')
    if (!done.has(id)) {
        try {
            book = applyOp(book, {
                id,
                method: request.method(),
                path: pathname.replace('/api', ''),
                body: request.postDataJSON() ?? undefined,
                at: new Date().toISOString(),
            }).book
        } catch (error) {
            return route.fulfill({
                status: error.status,
                json: { error: error.message },
            })
        }
        done.add(id)
    }
    if (mode === 'losing replies') return route.abort('connectionreset')
    return route.fulfill({ json: { ok: true } })
}

try {
    const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
    })
    const page = await context.newPage()
    const exceptions = []
    page.on('pageerror', (error) => exceptions.push(error.message))
    page.setDefaultTimeout(10000)
    await context.route('**/*', serve)

    const render = async (path) => {
        await page.goto(`http://localhost${path}`)
        await page.addStyleTag({ content: styles })
        await page.addScriptTag({ content: bundle.outputFiles[0].text })
    }
    const connection = async (next) => {
        const isSwitch = (mode === 'offline') !== (next === 'offline')
        mode = next
        if (isSwitch) await context.setOffline(next === 'offline')
    }
    // The app also looks again when it is brought to the front.
    const wake = () =>
        page.evaluate(() =>
            document.dispatchEvent(new Event('visibilitychange'))
        )
    const status = page.locator('header').getByRole('button')
    // The status also hides for a moment while changes are on their way.
    const synced = async () => {
        await page.waitForFunction(
            () =>
                new Promise((resolve) => {
                    const request = indexedDB.open('costkeeper-test')
                    request.onsuccess = () => {
                        const db = request.result
                        const waiting = db
                            .transaction('pending')
                            .objectStore('pending')
                            .count()
                        waiting.onsuccess = () => {
                            db.close()
                            resolve(waiting.result === 0)
                        }
                    }
                })
        )
        await status.waitFor({ state: 'detached' })
    }
    const names = () => book.categories.map((category) => category.name)
    const addCategory = async (name) => {
        await page.getByRole('button', { name: 'New category' }).click()
        await page.getByRole('dialog').getByLabel('Name').fill(name)
        await page.keyboard.press('Enter')
        await page.getByRole('cell', { name }).waitFor()
    }

    await render('/')
    // The first sync has brought everything in.
    await page.getByText('No activity').first().waitFor()

    await connection('offline')
    await status.getByText('Offline').waitFor()
    await page
        .getByRole('textbox', { name: /Quick add/ })
        .fill('Masala chai 40 from Cash')
    await page.keyboard.press('Enter')
    const panel = page.getByRole('dialog')
    assert.equal(await panel.getByLabel('Payee').inputValue(), 'Masala chai')
    await panel.getByRole('combobox', { name: 'Category' }).click()
    await page.getByRole('option', { name: /Food/ }).click()
    await panel.getByText('Save 1 entry').click()
    await panel.waitFor({ state: 'hidden' })
    await page.getByText('Masala chai').first().waitFor()
    await render('/')
    await page.getByText('Masala chai').first().waitFor()
    assert.equal(book.transactions.length, 0)
    await connection('up')
    await synced()
    assert.equal(book.transactions[0].amount, -40000)
    console.log('An entry made offline survived a reload and was sent once')

    await render('/categories')
    await connection('losing replies')
    await addCategory('Books')
    await status.getByText('Not synced').waitFor()
    assert.deepEqual(names(), ['Food', 'Books'])
    await connection('up')
    await page.getByRole('button', { name: /Not synced/ }).click()
    await page.getByRole('button', { name: 'Sync now' }).click()
    await synced()
    assert.deepEqual(names(), ['Food', 'Books'])
    console.log('A change whose reply was lost was not made twice')

    await connection('down')
    await addCategory('Travel')
    await status.getByText('Not synced').waitFor()
    for (let i = 0; i < 5; i++) {
        await wake()
        await page.waitForTimeout(100)
    }
    await status.getByText('Not synced').waitFor()
    await connection('up')
    await wake()
    await synced()
    assert.ok(names().includes('Travel'))
    console.log('A broken server cost nothing but time')

    await connection('offline')
    const row = page.getByRole('row', { name: /Books/ })
    await row.getByRole('button').last().click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()
    await panel.getByLabel('Name').fill('Novels')
    await page.keyboard.press('Enter')
    await page.getByRole('cell', { name: 'Novels' }).waitFor()
    book = {
        ...book,
        categories: book.categories.filter((c) => c.name !== 'Books'),
    }
    await connection('up')
    await status.getByText('1 not saved').waitFor()
    await page
        .getByRole('cell', { name: 'Novels' })
        .waitFor({ state: 'detached' })
    await page.getByRole('button', { name: /not saved/ }).click()
    await page.getByText('Changing Novels').waitFor()
    await page.getByText('It was deleted elsewhere.').waitFor()
    for (const width of [320, 390, 1280]) {
        await page.setViewportSize({ width, height: 720 })
        assert.equal(
            await page.evaluate(
                () => document.documentElement.scrollWidth - innerWidth
            ),
            0
        )
    }
    await page.getByRole('button', { name: 'Discard' }).click()
    await synced()
    console.log('A refused change was explained and discarded')
    assert.deepEqual(exceptions, [])
} finally {
    await browser.close()
}

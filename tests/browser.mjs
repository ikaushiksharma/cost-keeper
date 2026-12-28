// Render the real client components with local fixtures. No Clerk session,
// server, database connection, or external HTTP traffic is required.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'

const reportBundle = await build({
    entryPoints: ['lib/reports.ts'],
    bundle: true,
    format: 'esm',
    write: false,
})
const { report } = await import(
    `data:text/javascript;base64,${Buffer.from(reportBundle.outputFiles[0].contents).toString('base64')}`
)
const bundle = await build({
    stdin: {
        loader: 'tsx',
        resolveDir: process.cwd(),
        contents: `
            import {createRoot} from 'react-dom/client'
            import {QueryClient,QueryClientProvider} from '@tanstack/react-query'
            import {Toaster} from 'sonner'
            import {OfflineIdentity} from './features/automation/offline'
            import {MerchantRules} from './features/automation/rules'
            import Reports from './app/(dashboard)/reports/page'
            import Accounts from './app/(dashboard)/accounts/page'
            import Planning from './app/(dashboard)/planning/page'
            import {HomePlan} from './features/planning/plan'
            import Transactions from './app/(dashboard)/transactions/page'
            import {DataGrid} from './components/data-grid'
            import {QuickTransactionEntry} from './components/quick-transaction-entry'
import {Recent} from './features/transactions/components/history'
import {DataCharts} from './components/data-charts'
            const client = new QueryClient({defaultOptions:{queries:{retry:false}}})
            window.refresh=()=>client.invalidateQueries()
            createRoot(document.getElementById('root')).render(
                <QueryClientProvider client={client}>
                    <Toaster/><OfflineIdentity/>
                    {location.pathname==='/'?<><QuickTransactionEntry/><DataGrid/><HomePlan/><DataCharts/><Recent/></>:location.pathname==='/rules'?<MerchantRules/>:location.pathname==='/accounts'?<Accounts/>:location.pathname==='/reports'?<Reports/>:location.pathname==='/planning'?<Planning/>:<Transactions/>}
                </QueryClientProvider>
            )
        `,
    },
    define: {
        'process.env.NEXT_PUBLIC_APP_URL': JSON.stringify('http://localhost'),
    },
    plugins: [
        {
            name: 'test-router',
            setup(plugin) {
                plugin.onResolve(
                    { filter: /^@clerk|^next\/(navigation|link)$/ },
                    (args) => ({ namespace: 'mock', path: args.path })
                )
                plugin.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({
                    contents:
                        "export const useUser=()=>({isLoaded:true,user:{id:'test'}});export const useRouter=()=>({});export const useSearchParams=()=>new URLSearchParams(); export default 'a'",
                }))
            },
        },
    ],
    jsx: 'automatic',
    bundle: true,
    write: false,
})
const styles = execFileSync(
    'node_modules/.bin/tailwindcss',
    ['-i', 'app/globals.css'],
    { encoding: 'utf8' }
)
const browser = await chromium.launch({ channel: 'chrome' })
try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
    })
    const exceptions = []
    page.on('pageerror', (err) => exceptions.push(err.message))
    page.setDefaultTimeout(10000)
    let failSummary = true
    let failImport = true
    let copied = false
    const records = [
        {
            id: 'a',
            date: '2028-01-31',
            payee: 'Market',
            category: 'Food',
            account: 'Cash',
            amount: -129990,
        },
    ]
    let rejectOffline = true
    let posted
    await page.route('**/*', (route) => {
        const request = route.request()
        const path = new URL(request.url()).pathname
        if (path === '/capture.html')
            return route.fulfill({
                contentType: 'text/html',
                body: readFileSync('public/capture.html'),
            })
        if (request.resourceType() === 'document')
            return route.fulfill({
                contentType: 'text/html',
                body: '<!doctype html><main id="root"></main>',
            })
        const reply = (data) => route.fulfill({ json: { data } })
        if (path === '/api/automation/rules') {
            if (request.method() === 'POST') posted = request.postDataJSON()
            return reply([])
        }
        if (path === '/api/automation/ask')
            return reply('Net expenses · ₹150.00')
        if (path === '/api/automation/preview') {
            const { image } = request.postDataJSON()
            const draft = {
                id: '4315de63-4c70-49e6-b2c6-21bd45138bb3',
                payee: 'Lunch',
                amount: -12340,
                accountId: 'a',
                categoryId: 'f',
                notes: '',
                date: '2028-02-12',
            }
            return reply(
                image
                    ? [draft]
                    : [
                          draft,
                          {
                              ...draft,
                              id: '4315de63-4c70-49e6-b2c6-21bd45138bb4',
                              payee: 'Auto',
                          },
                      ]
            )
        }
        if (path === '/api/automation/confirm') {
            posted = request.postDataJSON()
            if (posted.source === 'offline' && rejectOffline)
                return route.fulfill({
                    status: 409,
                    json: { error: 'Retry this draft' },
                })
            return route.fulfill({ json: { created: posted.rows.length } })
        }
        if (path === '/api/planning') {
            if (request.method() === 'POST') {
                posted = request.postDataJSON()
                return route.fulfill({ json: { ok: true } })
            }
            return reply({
                now: '2028-02-12',
                month: '2028-02',
                limits: [{ id: 'all', amount: 100000, categoryId: null }],
                rules: [
                    {
                        account: 'Cash',
                        rule: {
                            id: 'r',
                            name: 'Music',
                            amount: -15000,
                            frequency: 1,
                            unit: 'month',
                            subscription: true,
                            due: '2028-02-12',
                            revision: 'v1',
                            categoryId: 'f',
                            accountId: 'a',
                        },
                    },
                ],
                plan: {
                    spent: 82000,
                    income: 100000,
                    days: 18,
                    reserved: 15000,
                    goals: 0,
                    forecast: 170000,
                    daily: 166,
                    available: 3000,
                    byCategory: { f: 82000 },
                    upcoming: [
                        {
                            day: '2028-02-12',
                            amount: -15000,
                            name: 'Music',
                            id: 'r',
                        },
                    ],
                },
            })
        }
        if (path === '/api/settings') return reply({})
        if (path.endsWith('/quick-entry'))
            return route.fulfill({
                json: {
                    data: { id: 'quick1' },
                    parsed: { amount: -10000, accountName: 'Cash' },
                },
            })
        if (path.endsWith('/quick1') && request.method() === 'DELETE')
            return reply({})
        if (path === '/api/summary')
            return failSummary
                ? route.fulfill({ status: 500, json: { error: 'Unavailable' } })
                : reply({
                      incomeAmount: 1000000,
                      remainingAmount: 1000000,
                      expensesAmount: 0,
                      categories: [{ id: 'f', name: 'Food', value: 129990 }],
                      days: [],
                  })
        if (path === '/api/accounts')
            return reply([
                {
                    id: 'a',
                    name: 'Cash',
                    opening: 0,
                    balance: 40000,
                    type: 'Cash',
                },
                {
                    id: 'b',
                    name: 'Bank',
                    type: 'Savings',
                    balance: 30000,
                    opening: 20000,
                },
            ])
        if (path === '/api/ledger') {
            if (request.method() === 'POST') {
                posted = request.postDataJSON()
                return route.fulfill({ json: { ok: true } })
            }
            return reply([
                { id: 'owed', person: 'Taylor', amount: 13000, settled: null },
            ])
        }
        if (path === '/api/reports') {
            return reply(
                report(
                    [
                        {
                            id: 'r',
                            payee: 'Market',
                            day: '2028-02-01',
                            category: 'Food',
                            amount: -123450,
                            isIncome: false,
                        },
                    ],
                    '2028-02',
                    '2028-02-12',
                    new URL(request.url()).searchParams.get('annual') === '1'
                )
            )
        }
        if (path === '/api/categories')
            return reply([{ id: 'f', name: 'Food' }])
        if (path === '/api/transactions') return reply(records)
        if (path.endsWith('/import-matches')) return reply(records)
        if (path.endsWith('/bulk-create')) {
            posted = request.postDataJSON()
            return failImport
                ? route.fulfill({
                      status: 400,
                      json: { error: 'Check your category' },
                  })
                : reply(posted)
        }
        if (path.endsWith('/last-month-income'))
            return reply([
                {
                    ...records[0],
                    amount: 120000,
                    destination: '2028-02-29',
                    copied,
                },
            ])
        if (path.endsWith('/copy-income')) {
            posted = request.postDataJSON()
            copied = true
            return route.fulfill({ json: { created: 1 } })
        }
        return route.abort()
    })
    async function render(path) {
        await page.goto(`http://localhost${path}`)
        await page.addStyleTag({ content: styles })
        await page.addScriptTag({ content: bundle.outputFiles[0].text })
    }
    await render('/')
    await page.getByRole('alert').waitFor()
    assert.equal(await page.getByText('No activity in this period').count(), 0)
    assert.equal(await page.getByText('Income less expenses').count(), 0)
    failSummary = false
    await page.getByText('Retry', { exact: true }).click()
    await page.getByText('Income less expenses').waitFor()
    console.log('Dashboard error and retry passed')

    await page.getByText('Safe to spend').waitFor()
    await page.getByText('Market').waitFor()
    assert.match(
        await page.getByRole('link', { name: /Food/ }).getAttribute('href'),
        /categories=f/
    )
    const quick = page
        .getByLabel('Quick add a transaction in plain words', { exact: true })
        .locator('input')
        .or(page.getByRole('textbox'))
        .first()
    await quick.fill('Chai 10')
    await quick.press('Enter')
    await page.getByRole('button', { name: 'Undo' }).click()
    await page.getByText('Entry undone.').waitFor()
    console.log('Recent activity, category drill-down and undo passed')
    await render('/transactions')
    await page.getByRole('checkbox', { name: 'Select row' }).first().click()
    assert.equal(
        await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth
        ),
        0
    )
    for (const type of ['CSV', 'JSON']) {
        const download = page.waitForEvent('download')
        await page.getByText(`Export ${type}`).click()
        const file = await download
        assert.match(
            (await import('node:fs')).readFileSync(await file.path(), 'utf8'),
            /Market/
        )
    }
    records.unshift({ ...records[0], id: 'b', payee: 'New entry' })
    await page.evaluate(() => window.refresh())
    await page.getByText('New entry').waitFor()
    assert.match(
        await page.locator('tr[data-state=selected]').innerText(),
        /Market/
    )
    await page.getByRole('searchbox').fill('New')
    assert.equal(await page.locator('tr[data-state=selected]').count(), 0)
    console.log('Selection remains on its original ID and resets on search')

    await page.getByText("Copy last month's income").click()
    await page.getByRole('button', { name: 'Copy 1 transaction' }).click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    assert.deepEqual(posted, { ids: ['b'], month: '2028-02' })
    await page.getByText("Copy last month's income").click()
    await page.getByText('All copied', { exact: false }).waitFor()
    assert.equal(
        await page
            .getByRole('button', { name: 'Copy transactions' })
            .isDisabled(),
        true
    )
    await page.getByRole('button', { name: 'Cancel' }).click()
    console.log('Previously copied rows are disabled')

    const chooser = page.waitForEvent('filechooser')
    await page.getByText('Import CSV').click()
    await (await chooser).setFiles({
        name: 'bank.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(
            'Date,Payee,Amount,Category\n2028-01-31,Market,-129.99,Food\n2028-01-31,Tea,-15,Food\n2028-01-31,Tea,-15,Food\n2028-01-32,Bad,-50,Food\n'
        ),
    })
    await page
        .getByRole('combobox', { name: 'Account', exact: true })
        .selectOption('a')
    await page.getByText('1 to import · 3 skipped').waitFor()
    assert.equal(await page.getByRole('checkbox').count(), 2)
    assert.equal(
        await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth
        ),
        0
    )
    const submit = page.getByRole('button', { name: 'Import transactions' })
    await submit.click()
    await page.getByText('Check your category').first().waitFor()
    assert.equal(await submit.isVisible(), true)
    assert.equal(posted.length, 1)
    assert.equal(posted[0].amount, -15000)
    assert.equal(posted[0].categoryId, 'f')
    failImport = false
    await submit.click()
    await page.getByText('All transactions').waitFor()
    console.log(
        'CSV upload, duplicates, validation, failed save and retry passed'
    )
    await render('/planning')
    await page.getByText(/82% used/).waitFor()
    await page.getByText(/On pace to exceed/).waitFor()
    await page.getByLabel('Limit ₹').fill('600.05')
    const savePlan = async (name) => {
        const [response] = await Promise.all([
            page.waitForResponse(
                (r) =>
                    r.url().endsWith('/api/planning') &&
                    r.request().method() === 'POST'
            ),
            page.getByRole('button', { name, exact: true }).click(),
        ])
        return response.request().postDataJSON()
    }
    assert.equal((await savePlan('Update limit')).amount, 600050)
    await page.getByLabel('Confirm amount for Music').fill('12.75')
    posted = await savePlan('Record')
    assert.deepEqual(posted, {
        action: 'post',
        amount: 12750,
        id: 'r',
        revision: 'v1',
    })
    for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 680 })
        assert.equal(
            await page.evaluate(
                () => document.documentElement.scrollWidth - innerWidth
            ),
            0
        )
        await page.getByText('New schedule', { exact: true }).click()
        const modal = page.getByRole('dialog')
        await modal.waitFor()
        assert.equal(
            await modal.evaluate((el) => el.scrollWidth - el.clientWidth),
            0
        )
        await modal.getByLabel('Name', { exact: true }).fill('Gym')
        await modal
            .getByRole('combobox', { name: 'Type' })
            .selectOption('subscription')
        await modal.getByLabel('Amount ₹').fill('599.95')
        await modal.locator('[name=account]').selectOption('a')
        await modal.locator('[name=category]').selectOption('f')
        await modal.getByText('Save schedule').click()
        await modal.waitFor({ state: 'hidden' })
        assert.equal(posted.amount, -599950)
        assert.equal(posted.subscription, true)
    }
    console.log(
        'Budget thresholds, adjusted confirmation and schedule editor passed at four widths'
    )
    await render('/reports')
    await page.getByText('Daily spending').waitFor()
    assert.match(
        await page.locator('a[title]').first().getAttribute('href'),
        /from=2028-02-01/
    )
    await page.getByLabel('Trend length').selectOption('12')
    for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 780 })
        assert.equal(
            await page.evaluate(
                () => document.documentElement.scrollWidth - innerWidth
            ),
            0
        )
    }
    await page
        .getByRole('combobox', { name: 'Report', exact: true })
        .selectOption('annual')
    await page.getByText('Year by month').waitFor()
    console.log('Monthly comparison, heatmap link and annual report passed')
    await page.setViewportSize({ width: 360, height: 720 })
    await render('/accounts')
    console.log('Accounts rendered')
    await page.getByText('Combined balance', { exact: false }).waitFor()
    await page.getByText('Transfer', { exact: true }).click()
    const panel = page.getByRole('dialog')
    await panel.locator('[name=from]').selectOption('a')
    await panel.locator('[name=to]').selectOption('b')
    await panel.locator('[name=amount]').fill('23.50')
    await panel.getByRole('button', { name: 'Transfer money' }).click()
    await panel.waitFor({ state: 'hidden' })
    assert.equal(posted.amount, 23500)
    assert.equal(posted.to, 'b')
    console.log('Transfer posted')
    await page.getByRole('button', { name: 'Settle', exact: true }).click()
    await panel.locator('[name=account]').selectOption('b')
    await panel.getByRole('button', { name: 'Mark as settled' }).click()
    await panel.waitFor({ state: 'hidden' })
    assert.equal(posted.id, 'owed')
    records[0].date = '2024-01-01'
    await render('/transactions')
    await page.getByRole('button', { name: 'Row actions' }).first().click()
    await page.getByText('Record refund').click()
    await panel.locator('[name=amount]').fill('3.25')
    await panel.getByRole('button', { name: 'Record refund' }).click()
    await panel.waitFor({ state: 'hidden' })
    assert.equal(posted.amount, 3250)
    assert.equal(posted.original, 'b')
    console.log('Transfer, settlement and partial refund passed')
    await render('/rules')
    await page.locator('[name=pattern]').fill('Market')
    await page.locator('[name=category]').selectOption('f')
    const ruleSaved = page.waitForResponse(
        (r) => r.url().endsWith('/rules') && r.request().method() === 'POST'
    )
    await page.getByText('Save rule').click()
    await ruleSaved
    assert.equal(posted.pattern, 'Market')
    await render('/')
    await page.getByRole('button', { name: 'Ask', exact: true }).click()
    await panel.getByLabel('Question').fill('How much did I spend last week?')
    await panel.getByRole('button', { name: 'Ask', exact: true }).click()
    await panel.getByText('Net expenses · ₹150.00').waitFor()
    await page.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
    const receipt = await page.screenshot()
    await page.getByText('Scan receipt', { exact: true }).click()
    await panel.locator('input[type=file]').setInputFiles({
        name: 'receipt.png',
        mimeType: 'image/png',
        buffer: receipt,
    })
    await panel.getByText('Preview entries').click()
    await panel.getByLabel('Payee').fill('Edited receipt')
    await panel.getByText('Save 1 entry').click()
    await panel.waitFor({ state: 'hidden' })
    assert.equal(posted.source, 'receipt')
    assert.equal(posted.rows[0].payee, 'Edited receipt')
    await page.getByText('Add several', { exact: true }).click()
    await panel.getByLabel('Transactions').fill('Lunch 12 and auto 22')
    await panel.getByText('Preview entries').click()
    await panel.getByText('Save 2 entries').waitFor()
    for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 720 })
        assert.equal(
            await panel.evaluate((el) => el.scrollWidth - el.clientWidth),
            0
        )
    }
    await panel.getByLabel('Remove entry 2').click()
    await panel.getByText('Save 1 entry').click()
    await panel.waitFor({ state: 'hidden' })
    assert.equal(posted.source, 'batch')
    assert.equal(posted.rows.length, 1)
    console.log(
        'Merchant rules, question, receipt review and batch correction passed'
    )
    await page.goto('http://localhost/capture.html')
    await page.context().setOffline(true)
    await page.getByLabel('Payee').fill('Offline tea')
    await page.getByLabel('Amount ₹').fill('10.25')
    await page.getByText('Save on device').click()
    await page.getByText(/Draft saved/).waitFor()
    await page.context().setOffline(false)
    await render('/')
    await page.getByText('Review drafts (1)').click()
    await panel.getByRole('combobox', { name: 'Account' }).selectOption('a')
    await panel.getByRole('combobox', { name: 'Category' }).selectOption('f')
    await panel.getByText('Save 1 entry').click()
    await panel.getByText('Retry this draft').waitFor()
    const firstId = posted.rows[0].id
    rejectOffline = false
    await panel.getByText('Save 1 entry').click()
    await panel.waitFor({ state: 'hidden' })
    assert.equal(posted.rows[0].amount, -10250)
    assert.equal(posted.rows[0].id, firstId)
    assert.equal(
        await page.evaluate(
            () =>
                Object.keys(localStorage).filter((k) =>
                    k.startsWith('ck-draft:')
                ).length
        ),
        0
    )
    console.log('Offline entry, reconnect, failed submission and retry passed')
    assert.deepEqual(exceptions, [])
} finally {
    await browser.close()
}

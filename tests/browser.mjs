// Render the real client components with local fixtures. No Clerk session,
// server, database connection, or external HTTP traffic is required.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'

const bundle = await build({
    stdin: {
        loader: 'tsx',
        resolveDir: process.cwd(),
        contents: `
            import {createRoot} from 'react-dom/client'
            import {QueryClient,QueryClientProvider} from '@tanstack/react-query'
            import {Toaster} from 'sonner'
            import Transactions from './app/(dashboard)/transactions/page'
            import {DataGrid} from './components/data-grid'
            import {QuickTransactionEntry} from './components/quick-transaction-entry'
import {Recent} from './features/transactions/components/history'
import {DataCharts} from './components/data-charts'
            const client = new QueryClient({defaultOptions:{queries:{retry:false}}})
            window.refresh=()=>client.invalidateQueries()
            createRoot(document.getElementById('root')).render(
                <QueryClientProvider client={client}>
                    <Toaster/>
                    {location.pathname==='/'?<><QuickTransactionEntry/><DataGrid/><DataCharts/><Recent/></>:<Transactions/>}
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
                        "export const useUser=()=>({user:{id:'test'}});export const useRouter=()=>({});export const useSearchParams=()=>new URLSearchParams(); export default 'a'",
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
    let posted
    await page.route('**/*', (route) => {
        const request = route.request()
        const path = new URL(request.url()).pathname
        if (request.resourceType() === 'document')
            return route.fulfill({
                contentType: 'text/html',
                body: '<!doctype html><main id="root"></main>',
            })
        const reply = (data) => route.fulfill({ json: { data } })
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
        if (path === '/api/accounts') return reply([{ id: 'a', name: 'Cash' }])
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
    assert.equal(await page.getByText('Left to spend').count(), 0)
    failSummary = false
    await page.getByText('Retry', { exact: true }).click()
    await page.getByText('Left to spend').waitFor()
    console.log('Dashboard error and retry passed')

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
    assert.deepEqual(exceptions, [])
} finally {
    await browser.close()
}

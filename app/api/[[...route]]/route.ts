import { Hono } from 'hono'
import { handle } from 'hono/vercel'
import automation from './automation'
import reports from './reports'
import ledger from './ledger'
import planning from './planning'
import accounts from './accounts'
import categories from './categories'
import goals from './goals'
import transactions from './transactions'
import summary from './summary'
import settings from './settings'
import telegram from './telegram'
export const runtime = 'edge'

const app = new Hono().basePath('/api')

const routes = app
    .route('/automation', automation)
    .route('/reports', reports)
    .route('/ledger', ledger)
    .route('/planning', planning)
    .route('/accounts', accounts)
    .route('/categories', categories)
    .route('/goals', goals)
    .route('/summary', summary)
    .route('/transactions', transactions)
    .route('/settings', settings)
    .route('/telegram', telegram)

export const GET = handle(app)
export const POST = handle(app)
export const PATCH = handle(app)
export const DELETE = handle(app)
export type AppType = typeof routes

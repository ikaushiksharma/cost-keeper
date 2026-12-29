import type { Context } from 'hono'

import { OP_HEADERS, rowIds } from './ops'

// IDs for the rows a request adds. See rowIds.
export const opIds = (c: Context) => rowIds(c.req.header(OP_HEADERS.id))

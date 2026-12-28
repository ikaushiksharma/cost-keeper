import { relations } from 'drizzle-orm'
import {
    type AnyPgColumn,
    boolean,
    date,
    index,
    integer,
    pgEnum,
    pgTable,
    text,
    timestamp,
} from 'drizzle-orm/pg-core'
import { createInsertSchema } from 'drizzle-zod'
import { z } from 'zod'

export const accountTypes = [
    'Bank',
    'Savings',
    'Cash',
    'Credit card',
    'Loan',
    'Investment',
    'Other',
] as const
export const accounts = pgTable('accounts', {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    opening: integer('opening').notNull().default(0),
    type: text('type', { enum: accountTypes }).notNull().default('Bank'),
    archived: boolean('archived').notNull().default(false),
    excludeFromHome: boolean('exclude_from_home').notNull().default(false),
    userId: text('user_id').notNull(),
})

export const accountsRelations = relations(accounts, ({ many }) => ({
    transactions: many(transactions),
}))

export const insertAccountSchema = createInsertSchema(accounts)

export const categories = pgTable('categories', {
    icon: text('icon'),
    color: text('color'),
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    userId: text('user_id').notNull(),
})

export const categoriesRelations = relations(categories, ({ many }) => ({
    transactions: many(transactions),
}))

export const insertCategorySchema = createInsertSchema(categories, {
    icon: z.string().max(8).nullable().optional(),
    color: z
        .string()
        .regex(/^#[a-f0-9]{6}$/i)
        .nullable()
        .optional(),
})

// Goals: periodic targets (save up, pay off, allowance) tracked over periods.
export const goalKind = pgEnum('goal_kind', ['save', 'payoff', 'allowance'])
export const goalCadence = pgEnum('goal_cadence', [
    'month',
    'quarter',
    'half_year',
    'year',
    'custom',
])
export const goalStatus = pgEnum('goal_status', [
    'active',
    'paused',
    'archived',
])
export const goalCarry = pgEnum('goal_carry', [
    'none',
    'surplus',
    'shortfall',
    'both',
])
export const goalRole = pgEnum('goal_role', ['contribution', 'target'])

export const goals = pgTable(
    'goals',
    {
        id: text('id').primaryKey(),
        userId: text('user_id').notNull(),
        name: text('name').notNull(),
        kind: goalKind('kind').notNull(),
        cadence: goalCadence('cadence').notNull().default('half_year'),
        carryOver: goalCarry('carry_over').notNull().default('both'),
        status: goalStatus('status').notNull().default('active'),
        // Contributions are filed under this category and, unless picked,
        // this account.
        categoryId: text('category_id').references(() => categories.id, {
            onDelete: 'set null',
        }),
        accountId: text('account_id').references(() => accounts.id, {
            onDelete: 'set null',
        }),
        notes: text('notes'),
        // Position on the Goals page, set by drag-to-reorder (lowest first).
        sortOrder: integer('sort_order').notNull().default(0),
        createdAt: timestamp('created_at', { mode: 'date' }).defaultNow(),
        archivedAt: timestamp('archived_at', { mode: 'date' }),
    },
    (t) => ({
        userStatusIdx: index('goals_user_status_idx').on(t.userId, t.status),
    })
)

export const goalPeriods = pgTable(
    'goal_periods',
    {
        id: text('id').primaryKey(),
        goalId: text('goal_id')
            .notNull()
            .references(() => goals.id, { onDelete: 'cascade' }),
        label: text('label'),
        // Inclusive: the period covers the whole of ends_on.
        // Calendar days ('yyyy-MM-dd'), compared against transaction dates
        // in the app time zone (APP_TIME_ZONE in lib/goals.ts).
        startsOn: date('starts_on', { mode: 'string' }).notNull(),
        endsOn: date('ends_on', { mode: 'string' }).notNull(),
        // Positive milliunits.
        targetAmount: integer('target_amount').notNull(),
        // Signed milliunits carried from the previous period:
        // positive = shortfall added, negative = surplus credited.
        carryIn: integer('carry_in').notNull().default(0),
        closedAt: timestamp('closed_at', { mode: 'date' }),
        createdAt: timestamp('created_at', { mode: 'date' }).defaultNow(),
    },
    (t) => ({
        goalStartIdx: index('goal_periods_goal_start_idx').on(
            t.goalId,
            t.startsOn
        ),
    })
)

export const goalsRelations = relations(goals, ({ many, one }) => ({
    periods: many(goalPeriods),
    transactions: many(transactions),
    category: one(categories, {
        fields: [goals.categoryId],
        references: [categories.id],
    }),
    account: one(accounts, {
        fields: [goals.accountId],
        references: [accounts.id],
    }),
}))

export const goalPeriodsRelations = relations(goalPeriods, ({ one }) => ({
    goal: one(goals, {
        fields: [goalPeriods.goalId],
        references: [goals.id],
    }),
}))

export const transactions = pgTable(
    'transactions',
    {
        id: text('id').primaryKey(),
        amount: integer('amount').notNull(),
        linkedId: text('linked_id').references(
            (): AnyPgColumn => transactions.id,
            { onDelete: 'cascade' }
        ),
        returned: integer('returned').notNull().default(0),
        source: text('source').notNull().default('legacy'),
        payee: text('payee'),
        notes: text('notes'),
        date: timestamp('date', { mode: 'date' }).notNull(),
        accountId: text('account_id')
            .notNull()
            .references(() => accounts.id, {
                onDelete: 'cascade',
            }),
        categoryId: text('category_id')
            .notNull()
            .references(() => categories.id, {
                onDelete: 'set null',
            }),
        // Set when the transaction counts toward a goal. Goal-linked rows are kept
        // out of income/expense totals and summed into goal progress instead.
        goalId: text('goal_id').references(() => goals.id, {
            onDelete: 'set null',
        }),
        goalRole: goalRole('goal_role'),
    },
    (t) => ({
        linkIdx: index('transactions_link_idx').on(t.linkedId),
        accountDateIdx: index('transactions_account_date_idx').on(
            t.accountId,
            t.date
        ),
        goalIdx: index('transactions_goal_idx').on(t.goalId),
    })
)

export const transactionsRelations = relations(transactions, ({ one }) => ({
    account: one(accounts, {
        fields: [transactions.accountId],
        references: [accounts.id],
    }),
    categories: one(categories, {
        fields: [transactions.categoryId],
        references: [categories.id],
    }),
    goal: one(goals, {
        fields: [transactions.goalId],
        references: [goals.id],
    }),
}))

export const insertTransactionSchema = createInsertSchema(transactions, {
    date: z.coerce.date<Date>(),
})

export const settings = pgTable('settings', {
    dateTimeMode: boolean('date_time_mode').default(false),
    userId: text('user_id').primaryKey(),
    defaultAccountId: text('default_account_id')
        .references(() => accounts.id, {
            onDelete: 'set null',
        })
        .default(''),
    defaultCategoryId: text('default_category_id')
        .references(() => categories.id, {
            onDelete: 'set null',
        })
        .default(''),
})

// Telegram integration - links Telegram users to Clerk users
export const telegramUsers = pgTable('telegram_users', {
    id: text('id').primaryKey(),
    telegramId: text('telegram_id').notNull().unique(),
    digest: text('digest', { enum: ['off', 'daily', 'weekly', 'monthly'] })
        .notNull()
        .default('off'),
    reminders: boolean('reminders').notNull().default(false),
    lastNotice: date('last_notice'),
    pending: text('pending'),
    telegramUsername: text('telegram_username'),
    userId: text('user_id').notNull(), // Clerk user ID
    defaultAccountId: text('default_account_id').references(() => accounts.id, {
        onDelete: 'set null',
    }),
    defaultCategoryId: text('default_category_id').references(
        () => categories.id,
        {
            onDelete: 'set null',
        }
    ),
    createdAt: timestamp('created_at', { mode: 'date' }).defaultNow(),
})

export const insertTelegramUserSchema = createInsertSchema(telegramUsers)

export const schedules = pgTable(
    'schedules',
    {
        id: text('id').primaryKey(),
        userId: text('user_id').notNull(),
        revision: text('revision').notNull(),
        name: text('name').notNull(),
        amount: integer('amount').notNull(),
        accountId: text('account_id')
            .notNull()
            .references(() => accounts.id, { onDelete: 'cascade' }),
        categoryId: text('category_id')
            .notNull()
            .references(() => categories.id, { onDelete: 'cascade' }),
        unit: text('unit', {
            enum: ['day', 'week', 'month', 'year'],
        }).notNull(),
        frequency: integer('frequency').notNull(),
        anchor: integer('anchor').notNull(),
        due: date('due').notNull(),
        until: date('until'),
        automatic: boolean('automatic').notNull(),
        subscription: boolean('subscription').notNull(),
        paused: boolean('paused').notNull(),
    },
    (t) => [
        index('schedule_owner').on(t.userId),
        index('schedule_due').on(t.automatic, t.paused, t.due),
    ]
)

export const budgets = pgTable(
    'budgets',
    {
        id: text('id').primaryKey(),
        userId: text('user_id').notNull(),
        month: text('month').notNull(),
        categoryId: text('category_id').references(() => categories.id, {
            onDelete: 'cascade',
        }),
        amount: integer('amount').notNull(),
    },
    (t) => [index('budget_owner_month').on(t.userId, t.month)]
)

export const reimbursements = pgTable(
    'reimbursements',
    {
        id: text('id').primaryKey(),
        userId: text('user_id').notNull(),
        person: text('person').notNull(),
        amount: integer('amount').notNull(),
        originalId: text('original_id').references(() => transactions.id, {
            onDelete: 'cascade',
        }),
        settlementId: text('settlement_id').references(() => transactions.id, {
            onDelete: 'set null',
        }),
        created: timestamp('created').notNull().defaultNow(),
    },
    (t) => [index('reimbursement_owner').on(t.userId)]
)

export const merchantRules = pgTable(
    'merchant_rules',
    {
        id: text('id').primaryKey(),
        userId: text('user_id').notNull(),
        pattern: text('pattern').notNull(),
        exact: boolean('exact').notNull(),
        categoryId: text('category_id')
            .notNull()
            .references(() => categories.id, { onDelete: 'cascade' }),
    },
    (t) => [index('merchant_rule_owner').on(t.userId)]
)

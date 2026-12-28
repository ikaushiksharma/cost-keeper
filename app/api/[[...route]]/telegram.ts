import { createId } from '@paralleldrive/cuid2'
import { and, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { clerkMiddleware, getAuth } from '@hono/clerk-auth'
import { db } from '@/db/drizzle'
import { accounts, categories, settings, telegramUsers } from '@/db/schema'
import { handleFinance } from '@/lib/telegram-finance'
import { upsertSettings } from '@/lib/settings'
import {
    answerCallbackQuery,
    parseUpdate,
    sendMessage,
    sendInlineKeyboard,
    setWebhook,
    type TelegramCallbackQuery,
} from '@/lib/telegram'
import {
    createLinkCode,
    isTelegramRequest,
    readLinkCode,
    webhookSecret,
} from '@/lib/telegram-auth'

const HELP_MESSAGE = `🤑 *Cost Keeper Bot*

I help you track expenses right from Telegram\\!

*Commands:*
/start \\- Get started
/link <code> \\- Link your account
/status \\- Check your link status
/accounts \\- List your accounts
/categories \\- List your categories
/setdefaults \\- Set default account/category
/help \\- Show this message

*Reports*
/today /week /month /recent /budget /goals /available /due
/ask How much did I spend on food last month?
/digest daily, weekly, monthly or off
/reminders on or off
/confirm /cancel /undo

*Add transactions:*
Just send me a message like:
• "Spent 50 on groceries"
• "Coffee 5\\.50 from Cash account"
• "Groceries 30 category Food"
• "Dinner 25 from Bank account category Restaurant"
• "Electricity 100 on 2024\\-03\\-15"

You can specify account, category, and date\\!
I'll use your defaults if not specified\\.`

const app = new Hono()
    // Webhook endpoint for Telegram
    .post('/webhook', async (ctx) => {
        const secret = ctx.req.header('X-Telegram-Bot-Api-Secret-Token')
        if (!(await isTelegramRequest(secret))) {
            return ctx.json({ error: 'Unauthorized.' }, 401)
        }

        const body = await ctx.req.json()
        const update = parseUpdate(body)

        // Handle callback queries (inline button presses)
        if (update?.callback_query) {
            if (
                update.callback_query.message?.chat.type !== 'private' ||
                update.callback_query.message.chat.id !==
                    update.callback_query.from.id
            )
                return ctx.json({ ok: true })
            await handleCallbackQuery(update.callback_query)
            return ctx.json({ ok: true })
        }

        if (!update?.message?.text) {
            return ctx.json({ ok: true })
        }

        const { message } = update
        if (
            message.chat.type !== 'private' ||
            message.chat.id !== message.from.id
        )
            return ctx.json({ ok: true })
        const chatId = message.chat.id
        const telegramId = message.from.id.toString()
        const text = update.message.text.trim()

        // Handle commands
        if (
            /^\/(start|help|link|status|accounts|categories|setdefaults)(?:\s|$)/i.test(
                text
            )
        ) {
            await handleCommand(chatId, telegramId, text, message.from.username)
            return ctx.json({ ok: true })
        }

        // Handle transaction message
        const reply = await handleFinance(
            chatId,
            text,
            message.message_id
        ).catch(
            () =>
                'Could not process that request. Check your history before retrying.'
        )
        await sendMessage(chatId, reply.slice(0, 4000))
        return ctx.json({ ok: true })
    })
    // Setup webhook (call this once to configure)
    .post('/setup', async (ctx) => {
        const webhookUrl = `${process.env.NEXT_PUBLIC_APP_URL}/api/telegram/webhook`
        const success = await setWebhook(webhookUrl, await webhookSecret())
        return ctx.json({ success, webhookUrl })
    })
    // Generate a link code for the signed-in user
    .post('/generate-link', clerkMiddleware(), async (ctx) => {
        const auth = getAuth(ctx)

        if (!auth?.userId) {
            return ctx.json({ error: 'Unauthorized.' }, 401)
        }

        return ctx.json({ linkCode: await createLinkCode(auth.userId) })
    })
    // Get telegram link status for the authenticated user
    .get('/status', clerkMiddleware(), async (ctx) => {
        const auth = getAuth(ctx)

        if (!auth?.userId) {
            return ctx.json({ error: 'Unauthorized.' }, 401)
        }

        const [telegramUser] = await db
            .select({
                telegramUsername: telegramUsers.telegramUsername,
            })
            .from(telegramUsers)
            .where(eq(telegramUsers.userId, auth.userId))

        return ctx.json({ data: telegramUser || null })
    })

async function handleCommand(
    chatId: number,
    telegramId: string,
    text: string,
    username?: string
) {
    const [command, ...args] = text.split(' ')

    switch (command.toLowerCase()) {
        case '/start':
            await sendMessage(chatId, HELP_MESSAGE, { parseMode: 'MarkdownV2' })
            break

        case '/help':
            await sendMessage(chatId, HELP_MESSAGE, { parseMode: 'MarkdownV2' })
            break

        case '/link':
            await handleLinkCommand(chatId, telegramId, args[0], username)
            break

        case '/status':
            await handleStatusCommand(chatId, telegramId)
            break

        case '/accounts':
            await handleAccountsCommand(chatId, telegramId)
            break

        case '/categories':
            await handleCategoriesCommand(chatId, telegramId)
            break

        case '/setdefaults':
            await handleSetDefaultsCommand(chatId, telegramId)
            break

        default:
            await sendMessage(
                chatId,
                "I don't recognize that command. Use /help to see available commands."
            )
    }
}

async function handleLinkCommand(
    chatId: number,
    telegramId: string,
    code: string | undefined,
    username?: string
) {
    if (!code) {
        await sendMessage(
            chatId,
            '🔗 To link your account:\n\n' +
                '1. Go to your Cost Keeper app\n' +
                '2. Navigate to Settings > Telegram\n' +
                '3. Click "Generate Link Code"\n' +
                '4. Send me: /link <your-code>'
        )
        return
    }

    try {
        const link = await readLinkCode(code)

        if ('error' in link) {
            await sendMessage(
                chatId,
                link.error === 'expired'
                    ? '❌ This link code has expired. Please generate a new one.'
                    : '❌ Invalid link code. Please generate a new one from the app.'
            )
            return
        }

        const { userId } = link

        // Check if already linked
        const existing = await db
            .select()
            .from(telegramUsers)
            .where(eq(telegramUsers.telegramId, telegramId))

        if (existing.length > 0) {
            // Update existing link
            await db
                .update(telegramUsers)
                .set({
                    userId,
                    telegramUsername: username,
                    pending: null,
                    digest: 'off',
                    reminders: false,
                    lastNotice: null,
                })
                .where(eq(telegramUsers.telegramId, telegramId))
        } else {
            // Create new link
            await db.insert(telegramUsers).values({
                id: createId(),
                telegramId,
                telegramUsername: username,
                userId,
            })
        }

        await sendMessage(
            chatId,
            '✅ Account linked successfully!\n\n' +
                'You can now add transactions by sending messages like:\n' +
                '• "Spent $50 on groceries"\n' +
                '• "Coffee $5.50"\n\n' +
                'Use /accounts to see your accounts and /setdefaults to configure defaults.'
        )
    } catch (error) {
        console.error('Error linking account:', error)
        await sendMessage(
            chatId,
            '❌ Invalid link code. Please generate a new one from the app.'
        )
    }
}

async function handleStatusCommand(chatId: number, telegramId: string) {
    const [user] = await db
        .select()
        .from(telegramUsers)
        .where(eq(telegramUsers.telegramId, telegramId))

    if (!user) {
        await sendMessage(
            chatId,
            '❌ Your Telegram is not linked to any Cost Keeper account.\n\nUse /link to connect your account.'
        )
        return
    }

    // Get defaults from centralized settings
    const [userSettings] = await db
        .select({
            defaultAccountId: settings.defaultAccountId,
            defaultCategoryId: settings.defaultCategoryId,
        })
        .from(settings)
        .where(eq(settings.userId, user.userId))

    let status = '✅ Account linked!\n\n'

    if (userSettings?.defaultAccountId) {
        const [account] = await db
            .select({ name: accounts.name })
            .from(accounts)
            .where(eq(accounts.id, userSettings.defaultAccountId))
        status += `📁 Default Account: ${account?.name || 'Not found'}\n`
    } else {
        status += '📁 Default Account: Not set\n'
    }

    if (userSettings?.defaultCategoryId) {
        const [category] = await db
            .select({ name: categories.name })
            .from(categories)
            .where(eq(categories.id, userSettings.defaultCategoryId))
        status += `🏷️ Default Category: ${category?.name || 'Not found'}\n`
    } else {
        status += '🏷️ Default Category: Not set\n'
    }

    status +=
        '\nUse /setdefaults to change your defaults, or set them in the app Settings.'
    await sendMessage(chatId, status)
}

async function handleAccountsCommand(chatId: number, telegramId: string) {
    const [user] = await db
        .select()
        .from(telegramUsers)
        .where(eq(telegramUsers.telegramId, telegramId))

    if (!user) {
        await sendMessage(
            chatId,
            '❌ Please link your account first using /link'
        )
        return
    }

    const userAccounts = await db
        .select({ id: accounts.id, name: accounts.name })
        .from(accounts)
        .where(
            and(eq(accounts.userId, user.userId), eq(accounts.archived, false))
        )

    if (userAccounts.length === 0) {
        await sendMessage(
            chatId,
            '📁 No accounts found.\n\nCreate accounts in your Cost Keeper app first.'
        )
        return
    }

    const list = userAccounts.map((a, i) => `${i + 1}. ${a.name}`).join('\n')
    await sendMessage(chatId, `📁 *Your Accounts:*\n\n${list}`, {
        parseMode: 'Markdown',
    })
}

async function handleCategoriesCommand(chatId: number, telegramId: string) {
    const [user] = await db
        .select()
        .from(telegramUsers)
        .where(eq(telegramUsers.telegramId, telegramId))

    if (!user) {
        await sendMessage(
            chatId,
            '❌ Please link your account first using /link'
        )
        return
    }

    const userCategories = await db
        .select({ id: categories.id, name: categories.name })
        .from(categories)
        .where(eq(categories.userId, user.userId))

    if (userCategories.length === 0) {
        await sendMessage(
            chatId,
            '🏷️ No categories found.\n\nCreate categories in your Cost Keeper app first.'
        )
        return
    }

    const list = userCategories.map((c, i) => `${i + 1}. ${c.name}`).join('\n')
    await sendMessage(chatId, `🏷️ *Your Categories:*\n\n${list}`, {
        parseMode: 'Markdown',
    })
}

async function handleSetDefaultsCommand(chatId: number, telegramId: string) {
    const [user] = await db
        .select()
        .from(telegramUsers)
        .where(eq(telegramUsers.telegramId, telegramId))

    if (!user) {
        await sendMessage(
            chatId,
            '❌ Please link your account first using /link'
        )
        return
    }

    const userAccounts = await db
        .select({ id: accounts.id, name: accounts.name })
        .from(accounts)
        .where(
            and(eq(accounts.userId, user.userId), eq(accounts.archived, false))
        )

    if (userAccounts.length === 0) {
        await sendMessage(
            chatId,
            '❌ You need to create at least one account in Cost Keeper first.'
        )
        return
    }

    // Create inline keyboard for account selection
    const accountButtons = userAccounts.map((a) => [
        { text: a.name, callback_data: `setaccount_${a.id}` },
    ])

    await sendInlineKeyboard(
        chatId,
        '📁 Select your default account:',
        accountButtons
    )
}

async function handleCallbackQuery(callbackQuery: TelegramCallbackQuery) {
    const { id: queryId, from, message, data } = callbackQuery

    if (!data || !message) {
        await answerCallbackQuery(queryId)
        return
    }

    const chatId = message.chat.id
    const telegramId = from.id.toString()

    // Get the user
    const [user] = await db
        .select()
        .from(telegramUsers)
        .where(eq(telegramUsers.telegramId, telegramId))

    if (!user) {
        await answerCallbackQuery(queryId, {
            text: 'Please link your account first',
            showAlert: true,
        })
        return
    }

    // Handle account selection
    if (data.startsWith('setaccount_')) {
        const accountId = data.replace('setaccount_', '')

        // Verify user owns this account
        const [account] = await db
            .select({ id: accounts.id, name: accounts.name })
            .from(accounts)
            .where(
                and(
                    eq(accounts.userId, user.userId),
                    eq(accounts.id, accountId)
                )
            )

        if (!account) {
            await answerCallbackQuery(queryId, {
                text: 'Account not found',
                showAlert: true,
            })
            return
        }

        // Update default account in centralized settings
        await upsertSettings(user.userId, { defaultAccountId: accountId })

        await answerCallbackQuery(queryId, {
            text: `Default account set to: ${account.name}`,
        })

        // Now show category selection
        const userCategories = await db
            .select({ id: categories.id, name: categories.name })
            .from(categories)
            .where(eq(categories.userId, user.userId))

        if (userCategories.length > 0) {
            const categoryButtons = userCategories.map((c) => [
                { text: c.name, callback_data: `setcategory_${c.id}` },
            ])

            await sendInlineKeyboard(
                chatId,
                `✅ Default account set to: ${account.name}\n\n🏷️ Now select your default category:`,
                categoryButtons
            )
        } else {
            await sendMessage(
                chatId,
                `✅ Default account set to: ${account.name}\n\n` +
                    'No categories found. Create categories in the app to set a default.'
            )
        }
        return
    }

    // Handle category selection
    if (data.startsWith('setcategory_')) {
        const categoryId = data.replace('setcategory_', '')

        // Verify user owns this category
        const [category] = await db
            .select({ id: categories.id, name: categories.name })
            .from(categories)
            .where(
                and(
                    eq(categories.userId, user.userId),
                    eq(categories.id, categoryId)
                )
            )

        if (!category) {
            await answerCallbackQuery(queryId, {
                text: 'Category not found',
                showAlert: true,
            })
            return
        }

        // Update default category in centralized settings
        await upsertSettings(user.userId, { defaultCategoryId: categoryId })

        await answerCallbackQuery(queryId, {
            text: `Default category set to: ${category.name}`,
        })

        await sendMessage(
            chatId,
            `✅ Setup complete!\n\n` +
                `Default category set to: ${category.name}\n\n` +
                'You can now add transactions by sending messages like:\n' +
                '• "Spent $50 on groceries"\n' +
                '• "Coffee $5.50 from Cash account"\n' +
                '• "Dinner $25 category Restaurant"'
        )
        return
    }

    // Unknown callback
    await answerCallbackQuery(queryId)
}

export default app

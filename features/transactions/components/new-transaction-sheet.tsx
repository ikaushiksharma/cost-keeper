import { LoadError } from '@/components/load-error'
import { Loader2 } from 'lucide-react'
import type { z } from 'zod'

import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet'
import { insertTransactionSchema } from '@/db/schema'
import { useCreateAccount } from '@/features/accounts/api/use-create-account'
import { useGetAccounts } from '@/features/accounts/api/use-get-accounts'
import { useCreateCategory } from '@/features/categories/api/use-create-category'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { useGetSettings } from '@/features/settings/api/use-get-settings'
import { useCreateTransaction } from '@/features/transactions/api/use-create-transaction'
import { useNewTransaction } from '@/features/transactions/hooks/use-new-transaction'

import { TransactionForm } from './transaction-form'

const formSchema = insertTransactionSchema.omit({ id: true })

type FormValues = z.infer<typeof formSchema>

export const NewTransactionSheet = () => {
    const { isOpen, onClose } = useNewTransaction()

    const createMutation = useCreateTransaction()
    const categoryMutation = useCreateCategory()
    const categoryQuery = useGetCategories()
    const categoryOptions = (categoryQuery.data ?? []).map((category) => ({
        label: category.name,
        value: category.id,
    }))

    const accountMutation = useCreateAccount()
    const accountQuery = useGetAccounts()
    const accountOptions = (accountQuery.data ?? []).map((account) => ({
        label: account.name,
        value: account.id,
    }))

    const onCreateAccount = (name: string) => accountMutation.mutate({ name })
    const onCreateCategory = (name: string) => categoryMutation.mutate({ name })

    const isPending =
        createMutation.isPending ||
        categoryMutation.isPending ||
        accountMutation.isPending
    const settingsQuery = useGetSettings()
    // Settings only pre-fill defaults. With none saved the form opens with
    // empty account and category, and if settings fail it still opens.
    const isLoading =
        categoryQuery.isLoading ||
        accountQuery.isLoading ||
        settingsQuery.isLoading

    const onSubmit = (values: FormValues) => {
        createMutation.mutate(values, {
            onSuccess: () => {
                onClose()
            },
        })
    }

    return (
        <Sheet open={isOpen || isPending} onOpenChange={onClose}>
            <SheetContent className="space-y-4">
                <SheetHeader>
                    <SheetTitle>New transaction</SheetTitle>

                    <SheetDescription>
                        Record money going out or coming in.
                    </SheetDescription>
                </SheetHeader>

                {(accountQuery.isError || accountQuery.isPaused) &&
                !accountQuery.data ? (
                    <LoadError label="account" query={accountQuery} />
                ) : (categoryQuery.isError || categoryQuery.isPaused) &&
                  !categoryQuery.data ? (
                    <LoadError label="category" query={categoryQuery} />
                ) : isLoading ? (
                    <div className="absolute inset-0 flex items-center justify-center">
                        <Loader2 className="size-4 animate-spin text-muted-foreground" />
                    </div>
                ) : (
                    <TransactionForm
                        defaultValues={{
                            date: new Date(),
                            amount: '',
                            payee: '',
                            notes: '',
                            accountId:
                                settingsQuery.data?.defaultAccountId ||
                                undefined,
                            categoryId:
                                settingsQuery.data?.defaultCategoryId ||
                                undefined,
                        }}
                        onSubmit={onSubmit}
                        disabled={isPending}
                        categoryOptions={categoryOptions}
                        onCreateCategory={onCreateCategory}
                        accountOptions={accountOptions}
                        onCreateAccount={onCreateAccount}
                    />
                )}
            </SheetContent>
        </Sheet>
    )
}

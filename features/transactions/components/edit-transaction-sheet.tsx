import { LoadError } from '@/components/load-error'
import type { z } from 'zod'
import type { transactionRequest } from '@/lib/requests'

import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet'
import { useCreateAccount } from '@/features/accounts/api/use-create-account'
import { useGetAccounts } from '@/features/accounts/api/use-get-accounts'
import { useCreateCategory } from '@/features/categories/api/use-create-category'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { useDeleteTransaction } from '@/features/transactions/api/use-delete-transaction'
import { useEditTransaction } from '@/features/transactions/api/use-edit-transaction'
import { useGetTransaction } from '@/features/transactions/api/use-get-transaction'
import { useOpenTransaction } from '@/features/transactions/hooks/use-open-transaction'
import { useConfirm } from '@/hooks/use-confirm'

import { TransactionForm } from './transaction-form'
import { Loader2 } from 'lucide-react'

type FormValues = z.infer<typeof transactionRequest>

export const EditTransactionSheet = () => {
    const { isOpen, onClose, id } = useOpenTransaction()

    const [ConfirmDialog, confirm] = useConfirm(
        'Delete this transaction?',
        "This can't be undone.",
        { confirmLabel: 'Delete', destructive: true }
    )

    const transactionQuery = useGetTransaction(id)
    const editMutation = useEditTransaction(id)
    const deleteMutation = useDeleteTransaction(id)

    const categoryMutation = useCreateCategory()
    const categoryQuery = useGetCategories()
    const categoryOptions = (categoryQuery.data ?? []).map((category) => ({
        label: `${category.icon ?? ''} ${category.name}`.trim(),
        value: category.id,
    }))

    const accountMutation = useCreateAccount()
    const accountQuery = useGetAccounts(true)
    const accountOptions = (accountQuery.data ?? []).map((account) => ({
        label: account.name,
        value: account.id,
    }))

    const onCreateAccount = (name: string) => accountMutation.mutate({ name })
    const onCreateCategory = (name: string) => categoryMutation.mutate({ name })

    const isPending =
        editMutation.isPending ||
        deleteMutation.isPending ||
        transactionQuery.isLoading ||
        categoryMutation.isPending ||
        accountMutation.isPending

    const isLoading =
        transactionQuery.isLoading ||
        categoryQuery.isLoading ||
        accountQuery.isLoading

    const onSubmit = (values: FormValues) => {
        editMutation.mutate(values, {
            onSuccess: () => {
                onClose()
            },
        })
    }

    const defaultValues = transactionQuery.data
        ? {
              accountId: transactionQuery.data.accountId,
              categoryId: transactionQuery.data.categoryId,
              amount: transactionQuery.data.amount.toString(),
              date: transactionQuery.data.date
                  ? new Date(transactionQuery.data.date)
                  : new Date(),
              payee: transactionQuery.data.payee,
              notes: transactionQuery.data.notes,
          }
        : {
              accountId: '',
              categoryId: '',
              amount: '',
              date: new Date(),
              payee: '',
              notes: '',
          }

    const onDelete = async () => {
        const ok = await confirm()

        if (ok) {
            deleteMutation.mutate(undefined, {
                onSuccess: () => {
                    onClose()
                },
            })
        }
    }

    return (
        <>
            <ConfirmDialog />
            <Sheet open={isOpen || isPending} onOpenChange={onClose}>
                <SheetContent className="space-y-4">
                    <SheetHeader>
                        <SheetTitle>Edit transaction</SheetTitle>

                        <SheetDescription>
                            Edit an existing transaction.
                        </SheetDescription>
                    </SheetHeader>

                    {transactionQuery.isError && !transactionQuery.data ? (
                        <LoadError
                            label="transaction"
                            query={transactionQuery}
                        />
                    ) : accountQuery.isError && !accountQuery.data ? (
                        <LoadError label="account" query={accountQuery} />
                    ) : categoryQuery.isError && !categoryQuery.data ? (
                        <LoadError label="category" query={categoryQuery} />
                    ) : isLoading ? (
                        <div className="absolute inset-0 flex items-center justify-center">
                            <Loader2 className="size-4 text-muted-foreground animate-spin" />
                        </div>
                    ) : (
                        <TransactionForm
                            id={id}
                            defaultValues={defaultValues}
                            onSubmit={onSubmit}
                            disabled={isPending}
                            categoryOptions={categoryOptions}
                            onCreateCategory={onCreateCategory}
                            accountOptions={accountOptions}
                            onCreateAccount={onCreateAccount}
                            onDelete={onDelete}
                        />
                    )}
                </SheetContent>
            </Sheet>
        </>
    )
}

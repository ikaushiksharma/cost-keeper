import { LoadError } from '@/components/load-error'
import { Loader2 } from 'lucide-react'

import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet'
import { useEditAccount } from '@/features/accounts/api/use-edit-account'
import { useDeleteAccount } from '@/features/accounts/api/use-delete-account'
import { useGetAccount } from '@/features/accounts/api/use-get-account'
import { useOpenAccount } from '@/features/accounts/hooks/use-open-account'
import { useConfirm } from '@/hooks/use-confirm'
import { AccountForm, type FormValues } from './account-form'

export const EditAccountSheet = () => {
    const { isOpen, onClose, id } = useOpenAccount()
    const [ConfirmDialog, confirm] = useConfirm(
        'Delete this account?',
        "All transactions in this account will be deleted too. This can't be undone.",
        { confirmLabel: 'Delete', destructive: true }
    )
    const accountQuery = useGetAccount(id)
    const editMutation = useEditAccount(id)
    const deleteMutation = useDeleteAccount(id)

    const isPending = editMutation.isPending || deleteMutation.isPending
    const isLoading = accountQuery.isLoading

    const onSubmit = (values: FormValues) => {
        editMutation.mutate(values, {
            onSuccess: () => {
                onClose()
            },
        })
    }

    const defaultValues = accountQuery.data
        ? {
              type: accountQuery.data.type,
              opening: accountQuery.data.opening,
              archived: accountQuery.data.archived,
              name: accountQuery.data.name,
              excludeFromHome: accountQuery.data.excludeFromHome,
          }
        : {
              name: '',
              excludeFromHome: false,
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
                        <SheetTitle>Edit account</SheetTitle>

                        <SheetDescription>
                            Edit an existing account.
                        </SheetDescription>
                    </SheetHeader>

                    {(accountQuery.isError || accountQuery.isPaused) &&
                    !accountQuery.data ? (
                        <LoadError label="account" query={accountQuery} />
                    ) : isLoading ? (
                        <div className="absolute inset-0 flex items-center justify-center">
                            <Loader2 className="size-4 text-muted-foreground animate-spin" />
                        </div>
                    ) : (
                        <AccountForm
                            id={id}
                            defaultValues={defaultValues}
                            onSubmit={onSubmit}
                            disabled={isPending}
                            onDelete={onDelete}
                        />
                    )}
                </SheetContent>
            </Sheet>
        </>
    )
}

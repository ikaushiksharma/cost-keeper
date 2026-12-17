import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet'
import { useCreateAccount } from '@/features/accounts/api/use-create-account'
import { useNewAccount } from '@/features/accounts/hooks/use-new-account'

import { AccountForm, type FormValues } from './account-form'

export const NewAccountSheet = () => {
    const { isOpen, onClose } = useNewAccount()
    const mutation = useCreateAccount()

    const onSubmit = (values: FormValues) => {
        mutation.mutate(values, {
            onSuccess: () => {
                onClose()
            },
        })
    }
    return (
        <Sheet open={isOpen || mutation.isPending} onOpenChange={onClose}>
            <SheetContent className="space-y-4">
                <SheetHeader>
                    <SheetTitle>New account</SheetTitle>

                    <SheetDescription>
                        Create a new account to track your transactions.
                    </SheetDescription>
                </SheetHeader>
                <AccountForm
                    defaultValues={{
                        name: '',
                        excludeFromHome: false,
                    }}
                    onSubmit={onSubmit}
                    disabled={mutation.isPending}
                />
            </SheetContent>
        </Sheet>
    )
}

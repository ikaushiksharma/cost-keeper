import type { z } from 'zod'
import type { categoryRequest } from '@/lib/requests'

import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet'
import { useCreateCategory } from '@/features/categories/api/use-create-category'
import { useNewCategory } from '@/features/categories/hooks/use-new-category'

import { CategoryForm } from './category-form'

type FormValues = z.infer<typeof categoryRequest>

export const NewCategorySheet = () => {
    const { isOpen, onClose } = useNewCategory()
    const mutation = useCreateCategory()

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
                    <SheetTitle>New category</SheetTitle>

                    <SheetDescription>
                        Create a new category to organize your transactions.
                    </SheetDescription>
                </SheetHeader>

                <CategoryForm
                    defaultValues={{
                        name: '',
                    }}
                    onSubmit={onSubmit}
                    disabled={mutation.isPending}
                />
            </SheetContent>
        </Sheet>
    )
}

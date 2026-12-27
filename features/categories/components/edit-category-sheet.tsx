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
import { insertCategorySchema } from '@/db/schema'
import { useDeleteCategory } from '@/features/categories/api/use-delete-category'
import { useEditCategory } from '@/features/categories/api/use-edit-category'
import { useGetCategory } from '@/features/categories/api/use-get-category'
import { useOpenCategory } from '@/features/categories/hooks/use-open-category'
import { useConfirm } from '@/hooks/use-confirm'

import { CategoryForm } from './category-form'

const formSchema = insertCategorySchema.pick({
    icon: true,
    color: true,
    name: true,
})

type FormValues = z.infer<typeof formSchema>

export const EditCategorySheet = () => {
    const { isOpen, onClose, id } = useOpenCategory()

    const [ConfirmDialog, confirm] = useConfirm(
        'Delete this category?',
        'Transactions in it will become uncategorized.',
        { confirmLabel: 'Delete', destructive: true }
    )

    const categoryQuery = useGetCategory(id)
    const editMutation = useEditCategory(id)
    const deleteMutation = useDeleteCategory(id)

    const isPending = editMutation.isPending || deleteMutation.isPending

    const isLoading = categoryQuery.isLoading

    const onSubmit = (values: FormValues) => {
        editMutation.mutate(values, {
            onSuccess: () => {
                onClose()
            },
        })
    }

    const defaultValues = categoryQuery.data
        ? {
              icon: categoryQuery.data.icon,
              color: categoryQuery.data.color,
              name: categoryQuery.data.name,
          }
        : {
              name: '',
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
                        <SheetTitle>Edit category</SheetTitle>

                        <SheetDescription>
                            Edit an existing category.
                        </SheetDescription>
                    </SheetHeader>

                    {(categoryQuery.isError || categoryQuery.isPaused) &&
                    !categoryQuery.data ? (
                        <LoadError label="category" query={categoryQuery} />
                    ) : isLoading ? (
                        <div className="absolute inset-0 flex items-center justify-center">
                            <Loader2 className="size-4 text-muted-foreground animate-spin" />
                        </div>
                    ) : (
                        <CategoryForm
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

import { zodResolver } from '@hookform/resolvers/zod'
import { Trash2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'

import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import {
    Form,
    FormControl,
    FormDescription,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { convertAmountToMilliunits } from '@/lib/utils'
import { accountTypes, insertAccountSchema } from '@/db/schema'

const formSchema = insertAccountSchema.pick({
    type: true,
    opening: true,
    archived: true,
    name: true,
    excludeFromHome: true,
})

export type FormValues = z.infer<typeof formSchema>

type AccountFormProps = {
    id?: string
    defaultValues?: FormValues
    onSubmit: (values: FormValues) => void
    onDelete?: () => void
    disabled?: boolean
}

export const AccountForm = ({
    id,
    defaultValues,
    onSubmit,
    onDelete,
    disabled,
}: AccountFormProps) => {
    const form = useForm<FormValues>({
        resolver: zodResolver(formSchema),
        defaultValues,
    })

    const handleSubmit = (values: FormValues) => {
        onSubmit(values)
    }

    const handleDelete = () => {
        onDelete?.()
    }
    return (
        <Form {...form}>
            <form
                onSubmit={form.handleSubmit(handleSubmit)}
                autoCapitalize="off"
                autoComplete="off"
                className="space-y-4 pt-4"
            >
                <FormField
                    name="name"
                    control={form.control}
                    disabled={disabled}
                    render={({ field }) => (
                        <FormItem>
                            <FormLabel>Name</FormLabel>

                            <FormControl>
                                <Input
                                    placeholder="e.g. Cash, Bank, Credit Card"
                                    {...field}
                                />
                            </FormControl>

                            <FormMessage />
                        </FormItem>
                    )}
                />

                <label className="block text-sm">
                    Account type
                    <select
                        className="mt-1 w-full rounded-md border bg-background p-2"
                        {...form.register('type')}
                    >
                        {accountTypes.map((t) => (
                            <option key={t}>{t}</option>
                        ))}
                    </select>
                </label>
                <label htmlFor="opening-balance" className="block text-sm">
                    Opening balance ₹
                    <Input
                        id="opening-balance"
                        type="number"
                        step=".001"
                        min="-2147483.647"
                        max="2147483.647"
                        defaultValue={(defaultValues?.opening || 0) / 1000}
                        onChange={(e) =>
                            form.setValue(
                                'opening',
                                convertAmountToMilliunits(
                                    Number(e.target.value)
                                )
                            )
                        }
                    />
                    <span className="text-xs text-muted-foreground">
                        Before the first transaction. Enter debt as a negative
                        amount.
                    </span>
                </label>
                {id && (
                    <label className="flex gap-2 text-sm">
                        <input type="checkbox" {...form.register('archived')} />
                        Archive · hide from new entries. History and existing
                        schedules stay active.
                    </label>
                )}
                <FormField
                    name="excludeFromHome"
                    control={form.control}
                    render={({ field }) => (
                        <FormItem className="flex items-start gap-3 space-y-0">
                            <FormControl>
                                <Checkbox
                                    className="mt-1"
                                    disabled={disabled}
                                    checked={field.value ?? false}
                                    onCheckedChange={field.onChange}
                                />
                            </FormControl>
                            <div className="space-y-1">
                                <FormLabel>Exclude from homepage</FormLabel>
                                <FormDescription>
                                    Hide this account from homepage totals,
                                    charts and filters. Its transactions stay
                                    available in Transactions.
                                </FormDescription>
                            </div>
                        </FormItem>
                    )}
                />

                <Button className="w-full" disabled={disabled}>
                    {id ? 'Save changes' : 'Create account'}
                </Button>

                {!!id && (
                    <Button
                        type="button"
                        disabled={disabled}
                        onClick={handleDelete}
                        className="w-full"
                        variant="destructive-ghost"
                    >
                        <Trash2 className="size-4" />
                        Delete account
                    </Button>
                )}
            </form>
        </Form>
    )
}

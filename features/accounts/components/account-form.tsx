import { zodResolver } from '@hookform/resolvers/zod'
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'

import { Field } from '@/components/field'
import { MoneyInput } from '@/components/money-input'
import { Picker } from '@/components/picker'
import { SwitchRow } from '@/components/switch-row'
import { Button } from '@/components/ui/button'
import {
    Form,
    FormControl,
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
    const [opening, setOpening] = useState(
        defaultValues?.opening ? String(defaultValues.opening / 1000) : ''
    )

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

                <FormField
                    name="type"
                    control={form.control}
                    render={({ field }) => (
                        <Field label="Account type">
                            {(fieldId) => (
                                <Picker
                                    id={fieldId}
                                    disabled={disabled}
                                    value={field.value ?? 'Bank'}
                                    onChange={field.onChange}
                                    options={accountTypes.map((type) => ({
                                        value: type,
                                        label: type,
                                    }))}
                                />
                            )}
                        </Field>
                    )}
                />
                <Field
                    label="Opening balance"
                    hint="What it held before your first entry here. For a card or loan, enter what you owe with a minus."
                >
                    {(fieldId) => (
                        <MoneyInput
                            id={fieldId}
                            allowNegative
                            disabled={disabled}
                            value={opening}
                            onChange={(value) => {
                                setOpening(value)
                                form.setValue(
                                    'opening',
                                    convertAmountToMilliunits(
                                        Number(value) || 0
                                    )
                                )
                            }}
                        />
                    )}
                </Field>
                <div className="divide-y rounded-md border">
                    <FormField
                        name="excludeFromHome"
                        control={form.control}
                        render={({ field }) => (
                            <SwitchRow
                                label="Hide from Overview"
                                hint="Leaves it out of Overview totals and charts. Reports still count it."
                                disabled={disabled}
                                checked={field.value ?? false}
                                onChange={field.onChange}
                            />
                        )}
                    />
                    {id && (
                        <FormField
                            name="archived"
                            control={form.control}
                            render={({ field }) => (
                                <SwitchRow
                                    label="Archive"
                                    hint="Hides it when you add entries. Its history and recurring payments carry on."
                                    disabled={disabled}
                                    checked={field.value ?? false}
                                    onChange={field.onChange}
                                />
                            )}
                        />
                    )}
                </div>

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

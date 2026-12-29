import { zodResolver } from '@hookform/resolvers/zod'
import { Check, Trash2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import type { z } from 'zod'

import { CategoryIcon } from '@/components/category-icon'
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
import { insertCategorySchema } from '@/db/schema'
import { cn } from '@/lib/utils'

const formSchema = insertCategorySchema.pick({
    icon: true,
    color: true,
    name: true,
})

// Mid-tone, so they stay visible on both the light and the dark theme.
const COLORS = [
    { value: '#0d9488', name: 'Teal' },
    { value: '#16a34a', name: 'Green' },
    { value: '#ca8a04', name: 'Yellow' },
    { value: '#ea580c', name: 'Orange' },
    { value: '#dc2626', name: 'Red' },
    { value: '#db2777', name: 'Pink' },
    { value: '#9333ea', name: 'Purple' },
    { value: '#2563eb', name: 'Blue' },
    { value: '#64748b', name: 'Grey' },
]
const ICONS = [
    ...['🍱', '☕', '🛒', '🏠', '🚕', '⛽', '✈️', '🎬'],
    ...['🛍️', '💊', '💼', '💡', '💰', '🎓', '🎁', '🏋️'],
    ...['📱', '👕', '🐾', '👶', '🔧', '🧾', '📈', '🍻'],
]

type FormValues = z.infer<typeof formSchema>

type CategoryFormProps = {
    id?: string
    defaultValues?: FormValues
    onSubmit: (values: FormValues) => void
    onDelete?: () => void
    disabled?: boolean
}

export const CategoryForm = ({
    id,
    defaultValues,
    onSubmit,
    onDelete,
    disabled,
}: CategoryFormProps) => {
    const form = useForm<FormValues>({
        resolver: zodResolver(formSchema),
        defaultValues,
    })
    const { name, icon, color } = form.watch()
    const custom = !!color && !COLORS.some((option) => option.value === color)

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
                className="space-y-5 pt-4"
            >
                <CategoryIcon
                    name={name}
                    icon={icon}
                    color={color}
                    className="size-14 text-2xl"
                />
                <FormField
                    name="name"
                    control={form.control}
                    disabled={disabled}
                    render={({ field }) => (
                        <FormItem>
                            <FormLabel>Name</FormLabel>

                            <FormControl>
                                <Input
                                    placeholder="e.g. Food or Travel"
                                    {...field}
                                />
                            </FormControl>

                            <FormMessage />
                        </FormItem>
                    )}
                />

                <fieldset className="space-y-2" disabled={disabled}>
                    <legend className="text-sm font-medium">Icon</legend>
                    <div className="grid grid-cols-8 gap-1.5">
                        {ICONS.map((option) => (
                            <button
                                key={option}
                                type="button"
                                aria-label={option}
                                aria-pressed={icon === option}
                                onClick={() =>
                                    form.setValue(
                                        'icon',
                                        icon === option ? null : option
                                    )
                                }
                                className={cn(
                                    'flex aspect-square items-center justify-center rounded-md border text-lg transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                    icon === option &&
                                        'border-brand bg-brand-soft'
                                )}
                            >
                                {option}
                            </button>
                        ))}
                    </div>
                </fieldset>
                <fieldset className="space-y-2" disabled={disabled}>
                    <legend className="text-sm font-medium">Color</legend>
                    <div className="flex flex-wrap items-center gap-2">
                        {COLORS.map(({ value, name }) => (
                            <button
                                key={value}
                                type="button"
                                aria-label={name}
                                aria-pressed={color === value}
                                onClick={() =>
                                    form.setValue(
                                        'color',
                                        color === value ? null : value
                                    )
                                }
                                className="flex size-8 items-center justify-center rounded-full text-white ring-offset-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:ring-2 aria-pressed:ring-foreground"
                                style={{ backgroundColor: value }}
                            >
                                {color === value && (
                                    <Check className="size-4" />
                                )}
                            </button>
                        ))}
                        <label className="relative flex h-8 cursor-pointer items-center gap-2 rounded-full border px-3 text-xs font-medium transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-accent">
                            {custom && (
                                <span
                                    className="size-3.5 rounded-full"
                                    style={{ backgroundColor: color ?? '' }}
                                />
                            )}
                            Custom
                            <input
                                type="color"
                                aria-label="Custom color"
                                className="absolute inset-0 cursor-pointer opacity-0"
                                value={color || COLORS[0].value}
                                onChange={(e) =>
                                    form.setValue('color', e.target.value)
                                }
                            />
                        </label>
                    </div>
                </fieldset>
                <Button className="w-full" disabled={disabled}>
                    {id ? 'Save changes' : 'Create category'}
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
                        Delete category
                    </Button>
                )}
            </form>
        </Form>
    )
}

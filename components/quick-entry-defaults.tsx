'use client'

import { LoadError } from '@/components/load-error'
import { Skeleton } from '@/components/ui/skeleton'
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card'
import { Field } from '@/components/field'
import { Picker } from '@/components/picker'
import { useGetAccounts } from '@/features/accounts/api/use-get-accounts'
import { useGetCategories } from '@/features/categories/api/use-get-categories'
import { useGetSettings } from '@/features/settings/api/use-get-settings'
import { useUpdateSettings } from '@/features/settings/api/use-update-settings'

const NONE = { value: '', label: 'None' }

export function QuickEntryDefaults() {
    const accountsQuery = useGetAccounts()
    const categoriesQuery = useGetCategories()
    const settingsQuery = useGetSettings()
    const updateSettingsMutation = useUpdateSettings()

    const accountOptions = (accountsQuery.data ?? []).map((account) => ({
        label: account.name,
        value: account.id,
    }))

    const categoryOptions = (categoriesQuery.data ?? []).map((category) => ({
        label: `${category.icon ?? ''} ${category.name}`,
        value: category.id,
    }))

    const isLoading =
        settingsQuery.isLoading ||
        accountsQuery.isLoading ||
        categoriesQuery.isLoading
    const isPending = updateSettingsMutation.isPending
    const settings = settingsQuery.data

    if (
        (settingsQuery.isError || settingsQuery.isPaused) &&
        !settingsQuery.data
    )
        return <LoadError label="defaults" query={settingsQuery} />
    if (
        (accountsQuery.isError || accountsQuery.isPaused) &&
        !accountsQuery.data
    )
        return <LoadError label="accounts" query={accountsQuery} />
    if (
        (categoriesQuery.isError || categoriesQuery.isPaused) &&
        !categoriesQuery.data
    )
        return <LoadError label="categories" query={categoriesQuery} />
    return (
        <Card>
            <CardHeader>
                <CardTitle>Transaction defaults</CardTitle>
                <CardDescription>
                    Used by Quick Add, the Telegram bot and the new transaction
                    form whenever you don&apos;t say otherwise.
                </CardDescription>
            </CardHeader>
            <CardContent>
                {isLoading ? (
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Skeleton className="h-16" />
                        <Skeleton className="h-16" />
                    </div>
                ) : (
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Default account">
                            {(id) => (
                                <Picker
                                    id={id}
                                    value={settings?.defaultAccountId ?? ''}
                                    onChange={(value) =>
                                        updateSettingsMutation.mutate({
                                            defaultAccountId: value || null,
                                        })
                                    }
                                    options={[NONE, ...accountOptions]}
                                    disabled={isPending}
                                />
                            )}
                        </Field>
                        <Field label="Default category">
                            {(id) => (
                                <Picker
                                    id={id}
                                    value={settings?.defaultCategoryId ?? ''}
                                    onChange={(value) =>
                                        updateSettingsMutation.mutate({
                                            defaultCategoryId: value || null,
                                        })
                                    }
                                    options={[NONE, ...categoryOptions]}
                                    disabled={isPending}
                                />
                            )}
                        </Field>
                    </div>
                )}
            </CardContent>
        </Card>
    )
}

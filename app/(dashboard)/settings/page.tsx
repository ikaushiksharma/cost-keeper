'use client'

import { MerchantRules } from '@/features/automation/merchant-rules'
import { LoadError } from '@/components/load-error'

import { QuickEntryDefaults } from '@/components/quick-entry-defaults'
import { TelegramSettings } from '@/components/telegram-settings'
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { SwitchRow } from '@/components/switch-row'
import { useGetSettings } from '@/features/settings/api/use-get-settings'
import { useUpdateSettings } from '@/features/settings/api/use-update-settings'

const PreferencesCard = () => {
    const settingsQuery = useGetSettings()
    const updateMutation = useUpdateSettings()

    if (
        (settingsQuery.isError || settingsQuery.isPaused) &&
        !settingsQuery.data
    )
        return <LoadError label="settings" query={settingsQuery} />
    return (
        <Card>
            <CardHeader>
                <CardTitle>Preferences</CardTitle>
                <CardDescription>
                    Changes save as soon as you make them.
                </CardDescription>
            </CardHeader>
            <CardContent>
                {settingsQuery.isLoading ? (
                    <Skeleton className="h-20" />
                ) : (
                    <div className="rounded-md border">
                        <SwitchRow
                            label="Record the time too"
                            hint="Show a time picker next to the date when adding or editing a transaction."
                            checked={
                                // Reflect the pending value right away instead of
                                // snapping back until the refetch lands.
                                updateMutation.isPending &&
                                updateMutation.variables?.dateTimeMode !==
                                    undefined
                                    ? !!updateMutation.variables.dateTimeMode
                                    : !!settingsQuery.data?.dateTimeMode
                            }
                            disabled={updateMutation.isPending}
                            onChange={(checked) =>
                                updateMutation.mutate({ dateTimeMode: checked })
                            }
                        />
                    </div>
                )}
            </CardContent>
        </Card>
    )
}

const Page = () => {
    return (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:gap-6">
            <div className="space-y-4 lg:space-y-6">
                <PreferencesCard />
                <QuickEntryDefaults />
                <MerchantRules />
            </div>
            <TelegramSettings />
        </div>
    )
}

export default Page

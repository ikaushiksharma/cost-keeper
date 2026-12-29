export type SettingsValues = {
    dateTimeMode?: boolean
    defaultAccountId?: string | null
    defaultCategoryId?: string | null
}

// What a user gets before they have ever saved a setting. The table defaults
// the id columns to '' which would violate their foreign keys, so a first
// insert must always pass explicit nulls.
export const DEFAULT_SETTINGS = {
    dateTimeMode: false,
    defaultAccountId: null,
    defaultCategoryId: null,
} satisfies Required<SettingsValues>

import type Icon from '@/components/icons/Icon.vue'
import { SETTINGS_TABS, type SettingsTab } from '@/utils/settingsSearch'
import { SETTINGS_SECTION_FIELDS } from './settingsSections'

const icons = {
  general: 'home',
  agreement: 'document',
  features: 'bolt',
  security: 'shield',
  users: 'user',
  gateway: 'server',
  payment: 'creditCard',
  email: 'mail',
  backup: 'database',
} as const satisfies Record<SettingsTab, InstanceType<typeof Icon>['$props']['name']>

// Navigation, keyboard traversal and search share one canonical tab order.
export const SETTINGS_TAB_REGISTRY = SETTINGS_TABS.map(key => ({ key, icon: icons[key] }))

// Backup owns its drafts and has no fields in the system settings response.
export const SETTINGS_FORM_TABS = SETTINGS_TABS.filter(key => SETTINGS_SECTION_FIELDS[key].length > 0)

export interface SettingsTabEditor {
  readonly dirty?: boolean
  readonly valid?: boolean
  readonly busy?: boolean
  save?(): Promise<unknown>
  validate?(): string | null | undefined
  discard?(): void
}

export const panelLoaders = {
  general: () => import('./general/GeneralPanel.vue'),
  agreement: () => import('./general/AgreementPanel.vue'),
  features: () => import('./features/FeaturesPanel.vue'),
  security: () => import('./security/SecurityPanel.vue'),
  users: () => import('./users/UsersPanel.vue'),
  gateway: () => import('./gateway/GatewayPanel.vue'),
  payment: () => import('./payment/PaymentPanel.vue'),
  email: () => import('./email/EmailPanel.vue'),
  backup: () => import('./backup/BackupSettings.vue'),
} satisfies Record<SettingsTab, () => Promise<{ default: unknown }>>

import targets, { type SettingTarget } from 'virtual:admin-settings-index'
import { schedulerWeights } from '@/features/admin-settings/gateway/schedulerWeights'
import { ADMIN_SIDEBAR_ITEMS, SMART_OPS_MENU_ITEMS, USER_SIDEBAR_ITEMS } from '@/constants/smartOpsMenu'
import { ticketFields, tickets } from '@/features/admin-settings/features/supportTicketConfig'
import { emailCodeLimits } from './emailCodeProtection'

// These controls use computed/imported rows. Keep their source of truth in the editor.
const fields: SettingTarget[] = [
  ...targets,
  ...schedulerWeights.map(({ key, label }) => ({ tab: 'gateway', section: 'scheduling', id: key, label })),
  ...emailCodeLimits.map(({ key }) => ({
    tab: 'security', section: 'email-code-protection', id: `emailCodeProtection.${key}`, label: `admin.settings.emailCodeProtection.${key}`,
  })),
  ...[...USER_SIDEBAR_ITEMS, ...ADMIN_SIDEBAR_ITEMS, ...SMART_OPS_MENU_ITEMS].map(({ label }) => ({
    tab: 'features', section: 'smart-ops-sidebar', id: label, label,
  })),
  ...ticketFields.map(({ label, hint }) => ({
    tab: 'features', section: 'features-support-tickets', id: `features.supportTickets.${label}`,
    label: `${tickets}.${label}`, hint: hint ? `${tickets}.${hint}` : undefined,
  })),
]
export default fields

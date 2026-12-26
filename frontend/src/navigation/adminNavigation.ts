// Keep paths and translation keys independent of icons, stores and the current locale.
export const ADMIN_LINKS = {
  usage: { path: '/admin/usage', label: 'nav.usage' },
  subscriptions: { path: '/admin/subscriptions', label: 'nav.subscriptions' },
  orders: { path: '/admin/orders', label: 'nav.orderManagement' },
  proxies: { path: '/admin/proxies', label: 'nav.proxies' },
  securityAudit: { path: '/admin/security-audit', label: 'nav.securityAudit' },
} as const

export const SECURITY_AUDIT = {
  riskControl: { path: '/admin/risk-control', label: 'nav.contentModeration' },
  promptAudit: { path: '/admin/prompt-audit', label: 'nav.promptAudit' },
  safetyPromptAudit: { path: '/admin/safety-prompt-audit', label: 'admin.safetyPromptAudit.nav' },
  ipAudit: { path: '/admin/ip-audit', label: 'ipAudit.title' },
} as const

// IP audit has its own access policy and remains available without risk control.
export function securityAuditItems(riskControlEnabled: boolean) {
  return riskControlEnabled ? Object.values(SECURITY_AUDIT) : [SECURITY_AUDIT.ipAudit]
}

// A cached admin switch cannot override a public closure. The merchant pilot can.
export function adminOrdersAvailable(
  publicPaymentEnabled: boolean | undefined, adminPaymentEnabled: boolean, merchantTestAccess: boolean,
): boolean {
  return publicPaymentEnabled === false ? merchantTestAccess : adminPaymentEnabled || merchantTestAccess
}

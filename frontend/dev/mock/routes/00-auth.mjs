import { ago, person } from '../fixtures.mjs'
import community from './00-community.mjs'

const terms = `适用于 API.ritel.si 的全部服务。继续使用即表示你接受以下条款。

## 账户

你要对账户下的所有请求负责。请不要把密钥放进公开仓库，也不要转借他人。

- 一人一个账户，团队请使用**团队**功能。
- 发现密钥泄露时立即停用，并[联系我们](mailto:support@example.test)。

## 计费

请求按模型价格和实际用量扣费，余额不足时请求会被拒绝。

| 项目 | 说明 |
| --- | --- |
| 充值 | 实时到账，不设有效期 |
| 退款 | 未使用的余额可在 14 天内申请 |

> 价格变动会提前 7 天公告。

### 禁止的用途

1. 绕过上游服务的安全限制。
2. 批量注册或转售账户。
`
const docs = [{ id: 'terms', title: '服务条款', content_md: terms }, { id: 'privacy', title: '隐私政策', content_md: '' }]
const connect = { enabled: true, binding: null, pending: null }
const me = role => ({
  ...person(role), email_bound: true, linuxdo_bound: true, avatar_source: null, username_source: 'linuxdo',
  auth_bindings: {
    email: { bound: true, note_key: 'profile.authBindings.notes.emailManagedFromProfile' },
    linuxdo: { bound: true, can_unbind: true, display_name: 'ritel_demo', subject_hint: 'rit***42', note_key: 'profile.authBindings.notes.canUnbind' },
    dingtalk: { bound: false, can_bind: true }, qq: { bound: false, can_bind: true }, oidc: { bound: false, can_bind: true }, wechat: { bound: false, can_bind: true },
  },
})

export default (context) => {
  const { path, method, role } = context
  if (path === '/settings/public') return {
    ...community(context), passkey_enabled: true, linuxdo_oauth_enabled: true, dingtalk_oauth_enabled: true, oidc_oauth_enabled: true, oidc_oauth_provider_name: 'Astra ID', qq_oauth_enabled: true, wechat_oauth_enabled: true,
    login_agreement_enabled: false, login_agreement_updated_at: '2026-11-02', login_agreement_documents: docs,
  }
  if ((path === '/user/profile' || path === '/auth/me') && role !== 'public') return me(role)
  if (path === '/user/totp/status') return { enabled: false, enabled_at: null, feature_enabled: true }
  if (path === '/user/totp/verification-method') return { method: 'password' }
  if (path === '/user/totp/setup') return { secret: 'JBSWY3DPEHPK3PXP', qr_code_url: 'otpauth://totp/API.ritel.si:demo?secret=JBSWY3DPEHPK3PXP', setup_token: 'mock', countdown: 300 }
  if (path === '/user/passkeys' && method === 'GET') return [
    { id: 1, name: 'MacBook 触控 ID', created_at: ago(90_000), last_used_at: ago(120), backup: true },
    { id: 2, name: '安全密钥', created_at: ago(200_000), backup: false },
  ]
  if (path === '/user/qqbot/binding') return connect
  if (path === '/user/qqbot/binding-code') return { code: 'K7Q2-9XMA' }
  if (path === '/setup/test-db' || path === '/setup/test-redis' || path === '/setup/install') return {}
}

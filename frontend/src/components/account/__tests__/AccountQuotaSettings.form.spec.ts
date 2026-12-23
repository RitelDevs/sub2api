import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import type { Account } from '@/types'
import AccountQuotaSettings from '../AccountQuotaSettings.vue'
import QuotaLimitCard from '../QuotaLimitCard.vue'
import { useAccountQuotaForm } from '../useAccountQuotaForm'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/api/admin', () => ({
  adminAPI: {
    accounts: { getManagementCapabilities: async () => ({ account_quota_notify_enabled: true }) },
    tlsFingerprintProfiles: { list: async () => [{ id: 9, name: 'Profile 9' }] },
  },
}))

function mountQuota(account: Pick<Account, 'platform' | 'type'>) {
  let quota!: ReturnType<typeof useAccountQuotaForm>
  const wrapper = mount(defineComponent({
    setup() {
      quota = useAccountQuotaForm()
      return () => h(AccountQuotaSettings, { account, fields: quota.fields })
    },
  }))
  return { wrapper, quota }
}

describe('shared account quota fields', () => {
  it('writes quota card events and clears notifications when the creation form resets', async () => {
    const { wrapper, quota } = mountQuota({ platform: 'anthropic', type: 'bedrock' })
    await flushPromises()
    const card = wrapper.getComponent(QuotaLimitCard)
    expect(card.props('quotaNotifyGlobalEnabled')).toBe(true)
    card.vm.$emit('update:dailyLimit', 30)
    card.vm.$emit('update:quotaNotifyDailyEnabled', true)
    card.vm.$emit('update:quotaNotifyDailyThreshold', 4)
    await nextTick()
    const extra = {}
    quota.writeLimits(extra, 'create')
    expect(extra).toMatchObject({ quota_daily_limit: 30, quota_notify_daily_enabled: true, quota_notify_daily_threshold: 4 })
    quota.load()
    await nextTick()
    expect(card.props('quotaNotifyDailyEnabled')).toBeNull()
    expect(card.props('dailyLimit')).toBeNull()
    wrapper.unmount()
  })

  it('keeps message queuing independent of RPM and validates only active relay addresses', async () => {
    const account = { platform: 'anthropic', type: 'setup-token' } as const
    const { wrapper, quota } = mountQuota(account)
    await quota.loadProfiles()
    await wrapper.get('[role="radio"][aria-checked="true"]').trigger('keydown', { key: 'ArrowRight' })
    await wrapper.get('[aria-label="admin.accounts.quotaControl.tlsFingerprint.label"]').trigger('click')
    await wrapper.get('select').setValue('9')
    expect(quota.anthropicExtra()).toEqual({
      user_msg_queue_mode: 'throttle', enable_tls_fingerprint: true, tls_fingerprint_profile_id: 9,
    })
    const relay = wrapper.get('[aria-label="admin.accounts.quotaControl.customBaseUrl.label"]')
    await relay.trigger('click')
    await wrapper.get('input[type="url"]').setValue('ftp://invalid.example')
    expect(quota.validate(account)).toBe('admin.accounts.quotaControl.customBaseUrl.urlHint')
    await relay.trigger('click')
    expect(quota.validate(account)).toBe('')
    expect(quota.anthropicExtra()).not.toHaveProperty('custom_base_url')
    wrapper.unmount()
  })
})

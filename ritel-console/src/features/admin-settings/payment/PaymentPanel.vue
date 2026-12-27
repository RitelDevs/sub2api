<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { getPaymentVisibleMethodSourceOptions } from '@/api/admin/settings'
import RechargeBonusTierEditor from '@/components/admin/settings/RechargeBonusTierEditor.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ImageUpload from '@/components/common/ImageUpload.vue'
import Input from '@/components/common/Input.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import TextArea from '@/components/common/TextArea.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import BalanceRetailSettings from '@/components/payment/BalanceRetailSettings.vue'
import BEpusdtManager from '@/components/payment/BEpusdtManager.vue'
import BinanceUIDRateSettings from '@/components/payment/BinanceUIDRateSettings.vue'
import PaymentProviderDialog from '@/components/payment/PaymentProviderDialog.vue'
import PaymentProviderList from '@/components/payment/PaymentProviderList.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores'
import { formatBalanceRechargeMultiplier } from '@/utils/rechargeBonus'
import type { SettingsForm } from '../settingsForm'
import { retailPricingSettings } from './retailPricingSettings'
import { usePaymentProviders } from './usePaymentProviders'

const props = defineProps<{ form: SettingsForm; savedPaymentFeeRate: number | undefined; active: boolean }>()
const form = props.form
const authStore = useAuthStore()
const { t, locale } = useI18n()
const { t: panelText } = useI18n({
  useScope: 'local',
  messages: {
    zh: {
      pricing: '充值与订阅定价', orders: '金额与订单限制', checkout: '商品名称与支付帮助', alipay: '支付宝移动端支付',
      immediate: '实例更改立即生效，放弃草稿也无法撤销。',
      unavailable: '无法加载服务商列表。',
    },
    'zh-Hant-HK': {
      pricing: '儲值與訂閱定價', orders: '金額與訂單限制', checkout: '商品名稱與付款說明', alipay: '支付寶流動裝置付款',
      immediate: '實例變更即時生效，捨棄草稿也無法撤銷。',
      unavailable: '無法載入服務商清單。',
    },
    en: {
      pricing: 'Top-up and subscription pricing', orders: 'Amount and order limits', checkout: 'Product name and payment help', alipay: 'Alipay on mobile',
      immediate: 'Provider changes take effect immediately. Discarding the settings draft won’t undo them.',
      unavailable: 'Couldn’t load payment providers.',
    },
  },
})

const {
  providers, loading, loadFailed, busy, loadProviders, pendingNames, dirty, discard, save,
  allPaymentTypes, providerKeyOptions, enabledProviderKeyOptions, togglePaymentType,
  dialog, editing, showEditor, saving, openCreateProvider, openEditProvider, saveProvider,
  toggleField, toggleType, reorderProviders,
  deleting, deletingBusy, confirmDeleteProvider, deleteProvider,
} = usePaymentProviders(form, () => props.active)

defineExpose({ dirty, save, discard, busy })

const isChinese = computed(() => locale.value.startsWith('zh'))
const paymentGuideHref = computed(() =>
  `https://github.com/Wei-Shaw/sub2api/blob/main/docs/PAYMENT${isChinese.value ? '_CN' : ''}.md`,
)
const paymentMethodsHref = computed(() =>
  `${paymentGuideHref.value}#${isChinese.value ? '支持的支付方式' : 'supported-payment-methods'}`,
)
const visibleMethods = (['alipay', 'wxpay'] as const).map(method => ({
  method,
  key: `payment_visible_method_${method}_source` as const,
  options: getPaymentVisibleMethodSourceOptions(method),
}))
const uidNotice = computed(() => {
  if (form.payment_enabled_types.includes('okx_pay')) return NEW_FEATURE_NOTICES.okxUIDPayment
  if (form.payment_enabled_types.includes('binance_pay')) return NEW_FEATURE_NOTICES.binanceUIDPayment
  return undefined
})

const retail = computed({
  get: () => retailPricingSettings(form),
  set: value => { Object.assign(form, value) },
})
const limits = [
  { field: 'payment_min_amount', label: 'minAmount' },
  { field: 'payment_max_amount', label: 'maxAmount' },
  { field: 'payment_daily_limit', label: 'dailyLimit' },
] as const
const alipayOptions = [
  { field: 'payment_alipay_force_qrcode', label: 'alipayForceQRCode' },
  { field: 'payment_alipay_mobile_precreate_deep_link', label: 'alipayMobilePrecreateDeepLink' },
] as const
const productName = computed(() =>
  `${form.payment_product_name_prefix || 'Sub2API'} 100 ${form.payment_product_name_suffix || 'CNY'}`,
)

function setFee(value: string) {
  const rounded = Math.round((Number(value) || 0) * 100) / 100
  form.payment_recharge_fee_rate = Math.min(100, Math.max(0, rounded))
}
</script>

<template>
  <!-- BaseDialog teleports both dialogs to body. Also isolate inline dialog renders. -->
  <div class="open-page payment-panel" @submit.stop>
    <section class="open-settings-section">
      <header>
        <AppHeading as="h2" id="settings-section-payment" tabindex="-1">
          {{ t('admin.settings.payment.title') }}
        </AppHeading>
        <a class="payment-link" :href="paymentGuideHref" target="_blank" rel="noopener noreferrer">
          {{ t('admin.settings.payment.configGuide') }}
          <Icon name="externalLink" size="sm" aria-hidden="true" />
        </a>
      </header>
      <div class="settings-section-fields space-y-5">
        <div class="flex items-center justify-between gap-4">
          <div>
            <span class="font-medium">{{ t('admin.settings.payment.enabled') }}</span>
            <p class="input-hint">{{ t('admin.settings.payment.enabledHint') }}</p>
          </div>
          <Toggle v-model="form.payment_enabled" :aria-label="t('admin.settings.payment.enabled')" />
        </div>
        <div v-if="form.payment_enabled" role="group" aria-labelledby="payment-types-title">
          <AppHeading id="payment-types-title" as="h3" variant="subsection">
            {{ t('admin.settings.payment.enabledPaymentTypes') }}
          </AppHeading>
          <p class="input-hint" id="payment-types-hint">
            {{ t('admin.settings.payment.enabledPaymentTypesHint') }}
          </p>
          <p v-if="pendingNames.length" role="status" class="mt-2 text-sm font-medium text-[var(--ritel-orange-deep)]">
            {{ t('admin.settings.payment.pendingDisables', { names: pendingNames.join(', ') }) }}
          </p>
          <div class="mt-3 flex flex-wrap gap-2">
            <div v-for="type in allPaymentTypes" :key="type.value" class="inline-flex max-w-full items-center gap-1">
              <button
                type="button"
                class="chip min-w-0 whitespace-normal"
                :aria-pressed="form.payment_enabled_types.includes(type.value)"
                :aria-describedby="form.payment_enabled_types.includes(type.value) ? 'payment-types-hint' : undefined"
                :disabled="busy || (loadFailed && form.payment_enabled_types.includes(type.value))"
                :data-testid="type.value === 'bepusdt' ? 'bepusdt-payment-type' : undefined"
                @click="togglePaymentType(type.value)"
              >
                {{ type.label }}
              </button>
              <NewFeatureBadge v-if="type.notice" :notice-id="type.notice" :user-id="authStore.user?.id" />
            </div>
          </div>
          <div class="mt-4" data-testid="payment-visible-method-routing">
            <div class="payment-fields">
              <label v-for="{ method, key, options } in visibleMethods" :key="method" class="input-label">
                {{ t(`payment.methods.${method}`) }} · {{ t('admin.settings.paymentVisibleMethods.sourceLabel') }}
                <select
                  :id="`payment-visible-${method}-source`" v-model="form[key]" class="input mt-1"
                  :data-testid="`payment-visible-${method}-source`" aria-describedby="payment-source-hint"
                >
                  <option v-for="option in options" :key="option.value" :value="option.value">
                    {{ isChinese ? option.labelZh : option.labelEn }}
                  </option>
                </select>
              </label>
            </div>
            <p id="payment-source-hint" class="input-hint">{{ t('admin.settings.paymentVisibleMethods.sourceHint') }}</p>
          </div>
          <a class="payment-link" :href="paymentMethodsHref" target="_blank" rel="noopener noreferrer">
            {{ t('admin.settings.payment.findProvider') }}
            <Icon name="externalLink" size="sm" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>

    <template v-if="form.payment_enabled">
      <section v-if="loadFailed" class="open-section flex flex-wrap items-center justify-between gap-3" role="alert">
        <span>{{ panelText('unavailable') }}</span>
        <button type="button" class="btn btn-secondary" :disabled="loading" @click="loadProviders">
          {{ t('common.retry') }}
        </button>
      </section>
      <fieldset v-else class="min-w-0" :disabled="busy" :aria-busy="busy" :aria-label="t('admin.settings.payment.providerManagement')">
        <p class="input-hint mb-2">{{ panelText('immediate') }}</p>
        <PaymentProviderList
          :providers="providers"
          :global-fee-rate="props.savedPaymentFeeRate"
          :loading="loading"
          :can-create="form.payment_enabled_types.length > 0"
          :enabled-payment-types="form.payment_enabled_types"
          :all-payment-types="allPaymentTypes"
          :redirect-label="t('admin.settings.payment.easypayRedirect')"
          :user-id="authStore.user?.id"
          @refresh="loadProviders"
          @create="openCreateProvider"
          @edit="openEditProvider"
          @delete="confirmDeleteProvider"
          @toggle-field="toggleField"
          @toggle-type="toggleType"
          @reorder="reorderProviders"
        />
      </fieldset>
      <BinanceUIDRateSettings v-if="uidNotice" :user-id="authStore.user?.id" :notice-id="uidNotice" />
      <BEpusdtManager v-if="form.payment_enabled_types.includes('bepusdt')" :user-id="authStore.user?.id" />

      <section class="open-settings-section">
        <AppHeading as="h2">{{ panelText('pricing') }}</AppHeading>
        <div class="settings-section-fields space-y-5">
          <BalanceRetailSettings v-model="retail" />
          <div v-if="!form.balance_retail_pricing_enabled" class="payment-fields">
            <div>
              <Input
                id="payment-multiplier" type="number" step="0.000001" min="0.000001"
                :label="t('admin.settings.payment.balanceRechargeMultiplier')"
                :hint="t('admin.settings.payment.balanceRechargeMultiplierHint')"
                :model-value="form.payment_balance_recharge_multiplier || ''"
                @update:model-value="form.payment_balance_recharge_multiplier = Number($event) || 1"
              />
              <output for="payment-multiplier" class="payment-preview">
                {{ t('admin.settings.payment.balanceRechargePreview', {
                  usd: formatBalanceRechargeMultiplier(Number(form.payment_balance_recharge_multiplier) || 1),
                }) }}
              </output>
            </div>
            <div>
              <Input
                id="payment-fee" data-testid="payment-global-fee-rate" type="number" step="0.01" min="0" max="100"
                :label="t('admin.settings.payment.rechargeFeeRate')" :hint="t('admin.settings.payment.rechargeFeeRateHint')"
                :model-value="form.payment_recharge_fee_rate ?? ''" @update:model-value="setFee"
              >
                <template #suffix>%</template>
              </Input>
              <output v-if="form.payment_recharge_fee_rate > 0" for="payment-fee" class="payment-preview">
                {{ t('admin.settings.payment.rechargeFeePreview', { fee: Number(form.payment_recharge_fee_rate).toFixed(2) }) }}
              </output>
            </div>
          </div>
          <fieldset data-testid="recharge-fee-waivers" aria-describedby="payment-waiver-hint">
            <legend class="input-label mb-2">
              {{ t('admin.settings.payment.waiverTitle') }}
              <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.rechargeFeeWaiver" :user-id="authStore.user?.id" />
            </legend>
            <div class="payment-fields">
              <label class="input-label">
                {{ t('admin.settings.payment.waiverRegular') }}
                <input v-model.number="form.payment_recharge_fee_waiver_min" type="number" min="0" step="0.01" class="input mt-1" data-testid="ordinary-waiver-min" />
              </label>
              <label class="input-label">
                {{ t('admin.settings.payment.waiverUSDT') }}
                <input v-model.number="form.payment_usdt_recharge_fee_waiver_min" type="number" min="0" step="0.01" class="input mt-1" data-testid="usdt-waiver-min" />
              </label>
            </div>
            <p id="payment-waiver-hint" class="input-hint">{{ t('admin.settings.payment.waiverHint') }}</p>
          </fieldset>
          <Input
            id="payment-subscription-rate" type="number" step="0.01" min="0"
            :label="t('admin.settings.payment.subscriptionUsdToCnyRate')"
            :hint="t('admin.settings.payment.subscriptionUsdToCnyRateHint')"
            :placeholder="t('admin.settings.payment.subscriptionUsdToCnyRateDisabled')"
            :model-value="form.payment_subscription_usd_to_cny_rate || ''"
            @update:model-value="form.payment_subscription_usd_to_cny_rate = Number($event) || 0"
          />
        </div>
      </section>

      <RechargeBonusTierEditor
        v-model="form.payment_recharge_bonus_tiers"
        v-model:mode="form.payment_recharge_bonus_mode"
        v-model:notice="form.payment_recharge_bonus_notice"
      />

      <section class="open-settings-section">
        <AppHeading as="h2">{{ panelText('orders') }}</AppHeading>
        <div class="settings-section-fields space-y-5">
          <div class="payment-fields">
            <Input
              v-for="{ field, label } in limits" :key="field" :id="field" type="number" step="0.01" min="0"
              :label="t(`admin.settings.payment.${label}`)"
              :placeholder="field === 'payment_min_amount' ? '1' : t('admin.settings.payment.noLimit')"
              :hint="field === 'payment_min_amount' ? t('admin.settings.payment.minAmountDefault') : undefined"
              :model-value="form[field] || ''" @update:model-value="form[field] = Number($event) || 0"
            />
          </div>
          <div class="payment-fields">
            <div>
              <label for="payment-timeout" class="input-label">{{ t('admin.settings.payment.orderTimeout') }}</label>
              <input id="payment-timeout" v-model.number="form.payment_order_timeout_minutes" type="number" min="1" required class="input" />
              <p class="input-hint">{{ t('admin.settings.payment.orderTimeoutHint') }}</p>
            </div>
            <label>
              <span class="input-label">{{ t('admin.settings.payment.maxPendingOrders') }}</span>
              <input v-model.number="form.payment_max_pending_orders" type="number" min="1" class="input" />
            </label>
            <label>
              <span class="input-label">{{ t('admin.settings.payment.loadBalanceStrategy') }}</span>
              <select v-model="form.payment_load_balance_strategy" class="input">
                <option value="round-robin">{{ t('admin.settings.payment.strategyRoundRobin') }}</option>
                <option value="least-amount">{{ t('admin.settings.payment.strategyLeastAmount') }}</option>
              </select>
            </label>
          </div>
          <div class="flex items-center justify-between gap-4">
            <div>
              <span class="font-medium">{{ t('admin.settings.payment.cancelRateLimit') }}</span>
              <p class="input-hint">{{ t('admin.settings.payment.cancelRateLimitHint') }}</p>
            </div>
            <Toggle v-model="form.payment_cancel_rate_limit_enabled" :aria-label="t('admin.settings.payment.cancelRateLimit')" />
          </div>
          <fieldset
            v-show="form.payment_cancel_rate_limit_enabled" class="payment-fields payment-window"
            :disabled="!form.payment_cancel_rate_limit_enabled" :aria-label="t('admin.settings.payment.cancelRateLimit')"
          >
            <label>
              <span class="input-label">{{ t('admin.settings.payment.cancelRateLimitWindowMode') }}</span>
              <select v-model="form.payment_cancel_rate_limit_window_mode" class="input" :aria-label="t('common.windowMode')">
                <option value="rolling">{{ t('admin.settings.payment.cancelRateLimitWindowModeRolling') }}</option>
                <option value="fixed">{{ t('admin.settings.payment.cancelRateLimitWindowModeFixed') }}</option>
              </select>
            </label>
            <label>
              <span class="input-label">{{ t('admin.settings.payment.cancelRateLimitWindow') }}</span>
              <input v-model.number="form.payment_cancel_rate_limit_window" type="number" min="1" required class="input" />
            </label>
            <label>
              <span class="input-label">{{ t('admin.settings.payment.cancelRateLimitUnit') }}</span>
              <select v-model="form.payment_cancel_rate_limit_unit" class="input" :aria-label="t('common.timeUnit')">
                <option value="minute">{{ t('admin.settings.payment.cancelRateLimitUnitMinute') }}</option>
                <option value="hour">{{ t('admin.settings.payment.cancelRateLimitUnitHour') }}</option>
                <option value="day">{{ t('admin.settings.payment.cancelRateLimitUnitDay') }}</option>
              </select>
            </label>
            <label>
              <span class="input-label">{{ t('admin.settings.payment.cancelRateLimitMax') }}</span>
              <input v-model.number="form.payment_cancel_rate_limit_max" type="number" min="1" required class="input" />
            </label>
          </fieldset>
        </div>
      </section>

      <details class="open-section">
        <summary class="font-medium">{{ panelText('alipay') }}</summary>
        <div class="mt-4 space-y-4">
          <div v-for="{ field, label } in alipayOptions" :key="field" class="flex items-center justify-between gap-4">
            <div>
              <span class="font-medium">{{ t(`admin.settings.payment.${label}`) }}</span>
              <p class="input-hint">{{ t(`admin.settings.payment.${label}Hint`) }}</p>
            </div>
            <Toggle :model-value="!!form[field]" :aria-label="t(`admin.settings.payment.${label}`)" @update:model-value="form[field] = $event" />
          </div>
        </div>
      </details>

      <details class="open-section">
        <summary class="flex-wrap gap-x-4 font-medium">
          {{ panelText('checkout') }}
          <output class="text-sm text-ink-muted" :aria-label="t('admin.settings.payment.preview')">{{ productName }}</output>
        </summary>
        <div class="mt-4 space-y-5">
          <div class="payment-fields">
            <Input v-model="form.payment_product_name_prefix" :label="t('admin.settings.payment.productNamePrefix')" placeholder="Sub2API" />
            <Input v-model="form.payment_product_name_suffix" :label="t('admin.settings.payment.productNameSuffix')" placeholder="CNY" />
          </div>
          <div class="payment-fields payment-help">
            <fieldset class="min-w-0">
              <legend class="input-label">{{ t('admin.settings.payment.helpImage') }}</legend>
              <ImageUpload
                v-model="form.payment_help_image_url"
                :upload-label="t('admin.settings.site.uploadImage')" :remove-label="t('admin.settings.site.remove')"
                :placeholder="t('admin.settings.payment.helpImagePlaceholder')"
              />
            </fieldset>
            <TextArea
              v-model="form.payment_help_text" :rows="3" :label="t('admin.settings.payment.helpText')"
              :placeholder="t('admin.settings.payment.helpTextPlaceholder')"
            />
          </div>
        </div>
      </details>
    </template>

    <section class="open-settings-section">
      <div class="flex flex-wrap items-center gap-2">
        <AppHeading as="h2" id="settings-section-payment-catfk" tabindex="-1">{{ t('admin.settings.payment.catfkEnabled') }}</AppHeading>
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.catfkRecharge" :user-id="authStore.user?.id" />
      </div>
      <div class="settings-section-fields space-y-4">
        <div class="flex items-center justify-between gap-4">
          <p id="catfk-enabled-hint" class="text-sm text-ink-muted">{{ t('admin.settings.payment.catfkHint') }}</p>
          <Toggle v-model="form.catfk_enabled" :aria-label="t('admin.settings.payment.catfkEnabled')" aria-describedby="catfk-enabled-hint" data-testid="catfk-enabled-toggle" />
        </div>
        <div v-if="form.catfk_enabled">
          <label class="input-label" for="catfk-shop-url">{{ t('admin.settings.payment.catfkShop') }}</label>
          <input id="catfk-shop-url" v-model.trim="form.catfk_shop_url" class="input" type="url" placeholder="https://catfk.com/shop/store/category" />
        </div>
      </div>
    </section>

    <PaymentProviderDialog
      ref="dialog"
      :show="showEditor" :saving="saving" :editing="editing"
      :global-fee-rate="props.savedPaymentFeeRate"
      :all-key-options="providerKeyOptions" :enabled-key-options="enabledProviderKeyOptions"
      :all-payment-types="allPaymentTypes" :redirect-label="t('admin.settings.payment.easypayRedirect')"
      :user-id="authStore.user?.id"
      @close="showEditor = false" @save="saveProvider"
    />
    <ConfirmDialog
      :show="!!deleting" :busy="deletingBusy" danger
      :title="t('admin.settings.payment.deleteProvider')" :message="t('admin.settings.payment.deleteProviderConfirm')"
      :confirm-text="t('common.delete')" @confirm="deleteProvider" @cancel="deleting = null"
    >
      <p v-if="deleting" class="break-words font-medium">{{ deleting.name }}</p>
    </ConfirmDialog>
  </div>
</template>

<style scoped>
.payment-panel { overflow-wrap: anywhere; }
.payment-link {
  display: inline-flex;
  align-items: center;
  gap: .375rem;
  min-height: 44px;
  font-size: .875rem;
  font-weight: 550;
  color: var(--ritel-primary);
}
.payment-link:hover { text-decoration: underline; }
.payment-link svg { flex: none; }
.payment-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
  gap: 1rem;
}
.payment-fields > * { min-width: 0; }
.payment-window { grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr)); }
.payment-help { grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr)); }
.payment-help :deep(.flex.items-center) { flex-wrap: wrap; }
.payment-preview { display: block; margin-top: .5rem; font-size: .875rem; font-weight: 550; color: var(--ritel-primary); }
</style>

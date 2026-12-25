<template>
  <BaseDialog
    :show="!resetting" :title="row ? p('edit') : p('add')" :description="row?.model"
    width="wide" :close-on-escape="!busy" :show-close-button="!busy" @close="emit('close')"
  >
    <form id="global-price-edit" class="space-y-4 text-sm" novalidate @submit.prevent="save">
      <SegmentedControl v-model="section" :options="sections" :label="p('profileAndPricing')" test-id-prefix="catalog-tab" />

      <div v-show="section === 'profileTitle'" class="space-y-4">
        <div class="grid gap-3 sm:grid-cols-2">
          <label>
            {{ p('model') }}
            <input v-model.trim="form.model" required maxlength="512" :readonly="!!row" class="input mt-1 w-full font-mono" />
          </label>
          <label>
            {{ p('provider') }}
            <input v-model.trim="form.provider" maxlength="128" class="input mt-1 w-full" />
          </label>
        </div>
        <section class="space-y-4" data-testid="catalog-profile-editor">
          <SwitchField v-model="draft.profileEnabled" :label="p('profileEnable')" :hint="p('profileHint')" />
          <div v-if="draft.profileEnabled" class="grid gap-3 sm:grid-cols-2">
            <label>
              {{ p('displayName') }}
              <input v-model.trim="profile.display_name" data-testid="profile-name" class="input mt-1 w-full" maxlength="128" />
            </label>
            <label>
              {{ p('displayProvider') }}
              <input v-model.trim="profile.provider" data-testid="profile-provider" :placeholder="form.provider" class="input mt-1 w-full" maxlength="128" />
            </label>
            <label>
              {{ p('icon') }}
              <div class="mt-1 flex items-center gap-2">
                <PlazaModelIcon :platform="form.provider || 'openai'" :icon="profile.icon" class="shrink-0" />
                <input v-model.trim="profile.icon" data-testid="profile-icon" list="catalog-icons" class="input min-w-0 flex-1" maxlength="40" />
              </div>
              <datalist id="catalog-icons"><option v-for="icon in platformOptions" :key="icon.id" :value="icon.id">{{ icon.display_name }}</option></datalist>
            </label>
            <label>
              {{ p('profileStatus') }}
              <select v-model="profile.status" class="input mt-1 w-full">
                <option v-for="(label, status) in profileLabels" :key="status" :value="status">{{ p(label) }}</option>
              </select>
            </label>
            <label>
              {{ p('tags') }}
              <input v-model="profile.tags" class="input mt-1 w-full" />
            </label>
            <label>
              {{ p('endpoints') }}
              <input v-model="profile.endpoints" class="input mt-1 w-full" placeholder="/v1/responses, /v1/messages" />
            </label>
            <label class="sm:col-span-2">
              {{ p('description') }}
              <textarea v-model="profile.description" class="input mt-1 w-full" rows="3" maxlength="4096" />
            </label>
          </div>
        </section>
        <p v-if="profileOnly" class="input-hint" data-testid="catalog-profile-only">{{ p('profileOnly') }}</p>
        <button type="button" class="btn btn-ghost btn-sm" @click="section = 'tariffTitle'">{{ p('reviewTariff') }}</button>
      </div>

      <div v-show="section === 'tariffTitle'" class="space-y-4" data-testid="catalog-tariff-editor">
        <SwitchField v-model="draft.tariffEnabled" :label="p('tariffEnable')" :hint="`${p('ledgerCurrency')} · ${currency(row)}`" />
        <div v-if="draft.tariffEnabled" class="grid items-end gap-3 sm:grid-cols-2">
          <label>
            {{ p('tariffMode') }}
            <select v-model="draft.mode" data-testid="tariff-mode" class="input mt-1 w-full">
              <option value="token">{{ p('tokenMode') }}</option>
              <option value="per_request">{{ p('requestMode') }}</option>
              <option value="expression">{{ p('expressionMode') }}</option>
            </select>
          </label>
          <label v-if="fixed">
            {{ p('perRequest') }}
            <input v-model="amounts.per_request" data-testid="tariff-per_request" class="input mt-1 w-full" type="number" required min="0" step="any" />
          </label>
          <label v-if="draft.mode === 'expression'">
            {{ p('timeZone') }}
            <input v-model.trim="draft.timezone" data-testid="tariff-timezone" class="input mt-1 w-full" placeholder="Asia/Shanghai" />
          </label>
        </div>
        <p v-if="fixed" class="input-hint">{{ p('fixedHint') }}</p>
        <template v-else>
          <fieldset class="min-w-0">
            <legend class="mb-2 font-medium">{{ p('unit') }}</legend>
            <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label v-for="key in rates" :key="key" class="min-w-0">
                {{ p(key) }}
                <input v-model.number="form[key]" required type="number" min="0" max="1000000000" step="any" class="input mt-1 w-full" />
              </label>
            </div>
          </fieldset>
          <p v-if="!draft.tariffEnabled" class="input-hint">{{ p('unitHelp') }}</p>
          <template v-else>
            <p class="input-hint">{{ p('tariffHint') }}</p>
            <fieldset v-for="group in rateGroups" :key="group.label">
              <legend class="mb-2 font-medium">{{ p(group.label) }}</legend>
              <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <label v-for="key in group.fields" :key="key" class="flex min-w-0 flex-col justify-end">
                  {{ p(rateLabels[key]) }}
                  <input v-model="amounts[key]" :data-testid="'tariff-' + key" class="input mt-1 w-full" type="number" min="0" step="any" :placeholder="p('inherit')" />
                </label>
              </div>
            </fieldset>
            <div v-if="draft.mode === 'expression'" class="space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-1">
                <label class="font-medium" for="price-expression">{{ p('expression') }}</label>
                <button type="button" class="btn btn-ghost btn-sm" @click="draft.expression = 'choose(hour&lt;8,base*0.5,base)'">{{ p('peakTemplate') }}</button>
              </div>
              <textarea id="price-expression" v-model="draft.expression" data-testid="tariff-expression" class="input w-full font-mono" rows="3" />
              <p class="input-hint">{{ p('expressionHelp') }} {{ p('otherCacheWrite') }}</p>
            </div>
          </template>
        </template>
        <button type="button" class="btn btn-ghost btn-sm" @click="section = 'quoteTitle'">{{ p('quoteTitle') }}</button>
      </div>
    </form>
    <form v-show="section === 'quoteTitle'" class="mt-4 space-y-4 text-sm" data-testid="catalog-quote" novalidate @submit.prevent="runQuote">
      <p class="input-hint">{{ p('quoteHint') }}</p>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label v-for="key in visibleUsage" :key="key" class="flex min-w-0 flex-col justify-end">
          <span>{{ p(usageLabels[key]) }} <code class="text-ink-muted">{{ key }}</code></span>
          <input
            v-model="quote.quantities[key]" :data-testid="'usage-' + key" type="number"
            :min="key === 'requests' ? 1 : 0" step="1" :placeholder="key === 'requests' ? '1' : '0'" class="input mt-1 w-full"
          />
        </label>
        <label v-if="storageEnabled" class="flex min-w-0 flex-col justify-end">
          {{ p('storageHours') }}
          <input v-model="quote.storageHours" data-testid="usage-storage" type="number" min="0" step="any" placeholder="0" class="input mt-1 w-full" />
        </label>
      </div>
      <label v-if="draft.tariffEnabled && draft.mode === 'expression'" class="block">
        {{ p('quoteAt') }}
        <input v-model="quote.at" data-testid="quote-at" type="datetime-local" class="input mt-1 w-full" />
      </label>
      <button type="submit" class="btn btn-tonal" :disabled="busy || quoteBusy" :aria-busy="quoteBusy">
        {{ p(quoteBusy ? 'ongoing' : 'quoteButton') }}
      </button>
      <div v-if="result" role="status" class="space-y-1 rounded-3xl bg-surface-2 p-4 tabular-nums">
        <p class="font-semibold text-ink">{{ p('quoteAmount') }} · {{ result.currency }} {{ formatPrice(result.amount, locale) }}</p>
        <p v-if="!fixed" class="input-hint">{{ p('quoteBase') }} · {{ result.currency }} {{ formatPrice(result.base, locale) }}</p>
        <p v-if="storageEnabled" class="input-hint">{{ p('storageSubtotal') }} · {{ result.currency }} {{ formatPrice(result.storage ?? 0, locale) }}</p>
      </div>
    </form>
    <template #footer>
      <p v-if="validation || error" role="alert" class="input-error-text w-full">{{ validation || error }}</p>
      <button v-if="row?.source === 'manual'" type="button" class="btn btn-ghost mr-auto text-[var(--ritel-danger)]"
        :disabled="busy" @click="resetting = true">{{ p('reset') }}</button>
      <button class="btn btn-secondary" :disabled="busy" @click="emit('close')">{{ p('cancel') }}</button>
      <button type="submit" form="global-price-edit" class="btn btn-primary" :disabled="busy">{{ p(profileOnly ? 'saveProfile' : 'save') }}</button>
    </template>
  </BaseDialog>
  <ConfirmDialog :show="resetting" :title="p('reset')" :message="p('confirmReset')" :busy="busy" danger
    :confirm-text="p('reset')" :cancel-text="p('cancel')" @cancel="resetting = false" @confirm="emit('reset')">
    <strong class="break-all">{{ row?.model }}</strong>
    <p v-if="error" role="alert" class="input-error-text">{{ error }}</p>
  </ConfirmDialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import PlazaModelIcon from '@/components/modelPlaza/PlazaModelIcon.vue'
import { listPlatforms } from '@/constants/platformCatalog'
import {
  priceCatalogAPI as api, type PriceRow, type PriceEdit, type PriceProfileEdit, type PriceQuote,
} from '@/api/admin/priceCatalog'
import { currency, formatPrice, profileLabels, rates } from '@/features/price-catalog/catalogPricing'
import {
  buildEdit, buildQuote, createPriceDraft, fixedPrice, hasStorage, pricingState, profileEdit,
  rateGroups, rateLabels, usageKeys, usageLabels, type QuoteInput,
} from '@/features/price-catalog/priceDraft'

const props = defineProps<{ row: PriceRow | null; error: string; busy: boolean }>()
const emit = defineEmits<{ close: []; reset: []; save: [edit: PriceEdit | PriceProfileEdit] }>()
const { t, locale } = useI18n()
const p = (key: string) => t('priceCatalog.' + key)
const resetting = ref(false)
const sectionKeys = ['profileTitle', 'tariffTitle', 'quoteTitle'] as const
const section = ref<typeof sectionKeys[number]>('profileTitle')
const sections = computed(() => sectionKeys.map(value => ({ value, label: p(value) })))
const platformOptions = listPlatforms()
const validation = ref('')
const draft = reactive(createPriceDraft(props.row))
const { form, profile, amounts } = draft
const fixed = computed(() => fixedPrice(draft))
const storageEnabled = computed(() => hasStorage(draft))
const initialState = pricingState(draft)
const profileOnly = computed(() => !!props.row && (!!props.row.profile || draft.profileEnabled) && pricingState(draft) === initialState)

function failure(error: unknown) {
  return typeof error === 'object' && error && 'message' in error ? String(error.message) : p('failed')
}

function save() {
  if (props.busy) return
  validation.value = ''
  try {
    emit('save', profileOnly.value && props.row ? profileEdit(draft, props.row, p) : buildEdit(draft, props.row, p))
  } catch (error) {
    validation.value = failure(error)
  }
}

const visibleUsage = computed(() => usageKeys(draft))
const quote = reactive<QuoteInput>({ quantities: {}, storageHours: '', at: '' })
const quoteBusy = ref(false)
const result = ref<PriceQuote | null>(null)
let version = 0
watch([draft, quote], () => {
  version++
  result.value = null
  validation.value = ''
}, { deep: true, flush: 'sync' })

async function runQuote() {
  if (quoteBusy.value || props.busy) return
  validation.value = ''
  result.value = null
  const snapshot = version
  try {
    const payload = buildQuote(draft, props.row, quote, p)
    quoteBusy.value = true
    const response = await api.quote(payload)
    if (snapshot === version) result.value = response
    else validation.value = p('quoteStale')
  } catch (error) {
    validation.value = snapshot === version ? failure(error) : p('quoteStale')
  } finally {
    quoteBusy.value = false
  }
}
</script>

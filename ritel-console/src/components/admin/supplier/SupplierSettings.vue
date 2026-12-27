<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores/auth'
import AppHeading from '@/components/common/AppHeading.vue'
import LoadingRegion from '@/components/common/LoadingRegion.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import type { Confirmation } from '@/composables/useConfirmation'
import type { SupplierRead } from '@/features/admin-supplier/useSupplierAccess'
import type { SupplierMutation } from '@/features/admin-supplier/useSupplierMutation'
import { useBindingSettings } from '@/features/admin-supplier/useBindingSettings'
import BindingTargets from './BindingTargets.vue'

const props = defineProps<{ busy: boolean; read: SupplierRead; mutate: SupplierMutation; confirm: Confirmation['request'] }>()
const emit = defineEmits<{ unavailable: [] }>()
const { t } = useI18n()
const auth = useAuthStore()
const { data, draft, dirty, invalid, locked, state, loading, verifying, error, load, save, verify } = useBindingSettings(props.read, props.mutate, props.confirm, () => emit('unavailable'))
const selected = ref('')
const platforms = computed(() => [...new Set(data.value?.groups.map(group => group.platform))])
const remaining = computed(() => data.value?.suppliers.filter(s => draft.value?.overrides[s.id] === undefined) ?? [])
const disabled = computed(() => props.busy || verifying.value || loading.value)
function override() {
  if (!selected.value || !draft.value || !remaining.value.some(s => String(s.id) === selected.value)) return
  draft.value.overrides[selected.value] = []
  selected.value = ''
}
async function refresh() {
  if (disabled.value || (dirty.value && !await props.confirm({ message: t('supplierPortal.discardWarning'), confirmText: t('supplierPortal.discard') }))) return
  selected.value = ''
  await load()
}
void load()
defineExpose({ dirty })
</script>

<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex min-w-0 items-center gap-2">
        <AppHeading>{{ t('supplierPortal.rules') }}</AppHeading>
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.supplierOperations" :user-id="auth.user?.id" />
      </div>
      <RefreshButton :disabled="disabled" :spinning="loading" :label="t('supplierPortal.reloadRules')" @click="refresh" />
    </div>
    <LoadingRegion v-if="loading"><div class="skeleton h-36" /></LoadingRegion>
    <div v-else-if="error" role="alert" class="open-section flex flex-wrap items-center justify-between gap-3">
      {{ t('supplierPortal.settingsFailed') }}
      <button type="button" class="btn btn-secondary" :disabled="disabled" @click="refresh">{{ t('common.retry') }}</button>
    </div>
    <form v-else-if="draft && data" class="space-y-4" @submit.prevent="save(t('supplierPortal.saveWarning'), t('supplierPortal.applyBindings'))">
      <fieldset class="min-w-0 space-y-4" :disabled="disabled || locked">
        <p class="text-sm text-ink-muted">{{ t('supplierPortal.matchHint') }}</p>
        <datalist id="supplier-platforms"><option v-for="platform in platforms" :key="platform" :value="platform" /></datalist>
        <ol v-if="draft.rules.length" class="segmented">
          <li v-for="(rule, index) in draft.rules" :key="index" class="grid min-w-0 items-start gap-4 bg-surface p-5 lg:grid-cols-[1fr_1fr_1.5fr_auto]">
            <label class="min-w-0"><span class="input-label">{{ t('supplierPortal.platform') }}</span>
              <input v-model.trim="rule.platform" class="input" list="supplier-platforms" required />
            </label>
            <label class="min-w-0"><span class="input-label">{{ t('supplierPortal.prefix') }}</span>
              <input v-model="rule.model_pattern" class="input" :placeholder="t('supplierPortal.allModels')" />
            </label>
            <BindingTargets v-model="rule.group_ids" :groups="data.groups" />
            <button type="button" class="btn btn-ghost text-error" :aria-label="t('supplierPortal.removeRule', { number: index + 1 })" @click="draft.rules.splice(index, 1)">{{ t('common.remove') }}</button>
          </li>
        </ol>
        <button type="button" class="btn btn-secondary" @click="draft.rules.push({ platform: '', model_pattern: '', group_ids: [] })">{{ t('supplierPortal.addRule') }}</button>
        <AppHeading>{{ t('supplierPortal.overrides') }}</AppHeading>
        <p class="text-sm text-ink-muted">{{ t('supplierPortal.overrideHint') }}</p>
        <ul v-if="Object.keys(draft.overrides).length" class="segmented">
          <li v-for="(_, id) in draft.overrides" :key="id" class="grid min-w-0 items-start gap-4 bg-surface p-5 lg:grid-cols-[1fr_1.5fr_auto]">
            <span class="font-semibold [overflow-wrap:anywhere]">{{ data.suppliers.find(s => s.id === Number(id))?.name }} #{{ id }}</span>
            <div class="min-w-0">
              <BindingTargets v-model="draft.overrides[id]" :groups="data.groups" />
              <p v-if="!draft.overrides[id].length" class="input-hint">{{ t('supplierPortal.noAutoBind') }}</p>
            </div>
            <button type="button" class="btn btn-ghost text-error" :aria-label="`${t('supplierPortal.clearOverride')} #${id}`" @click="delete draft.overrides[id]">{{ t('supplierPortal.clearOverride') }}</button>
          </li>
        </ul>
        <div v-if="remaining.length" class="flex flex-wrap items-center gap-3">
          <select v-model="selected" class="input min-w-0 max-w-full sm:!w-auto" :aria-label="t('supplierPortal.choose')">
            <option value="" disabled>{{ t('supplierPortal.choose') }}</option>
            <option v-for="supplier in remaining" :key="supplier.id" :value="String(supplier.id)">{{ supplier.name }} · #{{ supplier.id }}</option>
          </select>
          <button type="button" class="btn btn-secondary" :disabled="!selected" @click="override">{{ t('supplierPortal.addOverride') }}</button>
        </div>
      </fieldset>
      <div class="flex flex-wrap items-center gap-3">
        <template v-if="locked">
          <p role="alert">{{ t(state === 'conflict' ? 'supplierPortal.conflict' : 'supplierPortal.unverified') }}</p>
          <button v-if="state === 'unverified'" type="button" class="btn btn-secondary" :disabled="disabled" @click="verify">{{ t('supplierPortal.verify') }}</button>
          <button v-else type="button" class="btn btn-secondary" :disabled="disabled" @click="refresh">{{ t('supplierPortal.reloadRules') }}</button>
        </template>
        <template v-else>
          <button type="submit" class="btn btn-primary" :disabled="disabled || !dirty || invalid">{{ t('supplierPortal.saveRules') }}</button>
          <p v-if="invalid" role="alert" class="text-error">{{ t('supplierPortal.invalidRule') }}</p>
          <p v-else-if="!dirty && state === 'saved'" role="status">{{ t('common.saved') }}</p>
        </template>
      </div>
    </form>
  </section>
</template>

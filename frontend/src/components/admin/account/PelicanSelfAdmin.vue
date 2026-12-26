<template>
  <BaseDialog show width="extra-wide" :title="t('pelicanTests.self.admin')" :show-close-button="!saving"
    :close-on-escape="!saving" @close="emit('close')">
    <div class="mb-5 flex flex-wrap items-center gap-2">
      <SegmentedControl v-model="view" :label="t('pelicanTests.self.admin')" :options="views"
        test-id-prefix="self-admin" :disabled="saving" />
      <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.pelicanSelfTests" :user-id="auth.user?.id" />
    </div>
    <PelicanSelfWorks v-if="view === 'records'" scope="admin" :groups="groups" />
    <template v-else>
      <LoadingSpinner v-if="!draft && !error" />
      <form v-if="draft" id="pelican-self-admin" class="space-y-5" @submit.prevent="save">
        <SwitchField v-model="draft.enabled" :disabled="saving" data-testid="self-enabled"
          :label="t('pelicanTests.self.enable')" :hint="t('pelicanTests.self.adminHint')"
          :warning="galleryEnabled === false ? t('pelicanTests.self.requiresGallery') : undefined" />
        <fieldset :disabled="saving">
          <legend class="mb-2 font-medium">{{ t('pelicanTests.self.groups') }}</legend>
          <LoadingSpinner v-if="groupsLoading" size="sm" />
          <p v-else-if="groupsLoadFailed" role="alert" class="flex flex-wrap items-center gap-2 text-sm text-[var(--ritel-danger)]">
            {{ t('pelicanTests.editor.groupsLoadFailed') }}
            <button type="button" class="btn btn-secondary" @click="emit('retryGroups')">{{ t('common.retry') }}</button>
          </p>
          <div v-else-if="eligible.length" class="choice-list">
            <label v-for="group in eligible" :key="group.id">
              <input v-model="draft.group_ids" type="checkbox" :value="group.id">
              <span>{{ group.name }}</span>
              <span class="ml-auto text-xs text-ink-muted">{{ platformLabel(group.platform) }}</span>
            </label>
          </div>
          <p v-else class="text-sm text-ink-muted">{{ t('pelicanTests.self.noGroups') }}</p>
        </fieldset>
      </form>
      <p v-if="error" role="alert" class="mt-3 text-sm text-[var(--ritel-danger)]">{{ error }}</p>
    </template>
    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="saving" @click="emit('close')">{{ t('common.close') }}</button>
      <template v-if="view === 'settings'">
        <button v-if="draft" class="btn btn-primary" type="submit" form="pelican-self-admin" :disabled="!canSave">
          {{ t(saving ? 'pelicanTests.showcase.saving' : 'common.save') }}
        </button>
        <button v-else-if="error" type="button" class="btn btn-secondary" @click="load">{{ t('common.retry') }}</button>
      </template>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SegmentedControl from '@/components/brand/SegmentedControl.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import SwitchField from '@/components/common/SwitchField.vue'
import PelicanSelfWorks from '@/components/user/pelican/PelicanSelfWorks.vue'
import { pelicanSelf, type SelfSettings } from '@/api/pelicanSelf'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import type { AdminGroup } from '@/types'
import { platformLabel } from '@/utils/platformColors'

const props = defineProps<{
  groups: AdminGroup[]
  galleryEnabled?: boolean
  groupsLoading?: boolean
  groupsLoadFailed?: boolean
}>()
const emit = defineEmits<{ close: []; retryGroups: [] }>()
const { t } = useI18n()
const app = useAppStore()
const auth = useAuthStore()
const view = ref('settings')
const views = computed(() => ['settings', 'records'].map(value => ({ value, label: t(`pelicanTests.self.${value}`) })))
const error = ref('')
const draft = ref<SelfSettings>()
const saving = ref(false)
const eligible = computed(() => props.groups.filter(g => !g.codex_cli_only && ['openai', 'anthropic', 'grok', 'kimi', 'zhipu', 'deepseek', 'minimax', 'opencode_go'].includes(g.platform)))
const selected = computed(() => eligible.value.filter(g => draft.value?.group_ids.includes(g.id)).map(g => g.id))
const canSave = computed(() => !!draft.value && !saving.value && !props.groupsLoading && !props.groupsLoadFailed
  && (!draft.value.enabled || selected.value.length > 0))

async function load() {
  error.value = ''
  try {
    draft.value = await pelicanSelf.settings()
  } catch {
    error.value = t('pelicanTests.loadError')
  }
}
onMounted(load)

async function save() {
  if (!draft.value || !canSave.value) return
  saving.value = true
  error.value = ''
  try {
    await pelicanSelf.save({ enabled: draft.value.enabled, group_ids: selected.value })
    app.showSuccess(t('pelicanTests.showcase.saved'))
    emit('close')
  } catch {
    error.value = t('pelicanTests.showcase.saveFailed')
  } finally {
    saving.value = false
  }
}
</script>

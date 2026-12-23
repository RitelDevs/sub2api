<template>
  <div class="space-y-3 border-t pt-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0 flex-1 basis-52">
        <div class="flex flex-wrap items-center gap-2">
          <label :id="scope + '-video-read-label'" class="input-label mb-0 flex items-center gap-2">
            <input
              v-if="scope === 'bulk'"
              id="bulk-edit-codex-video-read-bridge-enabled"
              v-model="applyBridge"
              type="checkbox"
            />
            {{ t(prefix + 'codexVideoReadBridge') }}
          </label>
          <NewFeatureBadge
            v-if="userId != null"
            :notice-id="NEW_FEATURE_NOTICES.codexVideoReadBridge"
            :user-id="userId"
          />
        </div>
        <p class="mt-1 text-xs leading-5 text-ink-muted">
          {{ t(prefix + (scope === 'channel' ? 'codexVideoReadBridgeHint' : 'codexVideoReadBridgeDesc')) }}
        </p>
      </div>
      <div class="w-44 shrink-0">
        <Select
          v-model="mode"
          :aria-label="t(prefix + 'codexVideoReadBridge')"
          :data-testid="scope + '-codex-video-read-bridge-select'"
          :disabled="scope === 'bulk' && !applyBridge"
          :options="options"
        />
      </div>
    </div>
    <template v-if="scope !== 'channel'">
      <div class="flex items-center justify-between gap-4">
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <label :id="scope + '-video-audio-label'" class="input-label mb-0 flex items-center gap-2">
              <input
                v-if="scope === 'bulk'"
                id="bulk-edit-codex-video-read-audio-enabled"
                v-model="applyAudio"
                type="checkbox"
              />
              {{ t('admin.accounts.openai.codexVideoReadAudio') }}
            </label>
            <NewFeatureBadge
              v-if="userId != null"
              :notice-id="NEW_FEATURE_NOTICES.codexVideoReadAudio"
              :user-id="userId"
            />
          </div>
          <p class="mt-1 text-xs leading-5 text-ink-muted">
            {{ t('admin.accounts.openai.codexVideoReadAudioDesc') }}
          </p>
        </div>
        <Toggle
          v-model="audio"
          :aria-labelledby="scope + '-video-audio-label'"
          :data-testid="scope + '-codex-video-read-audio'"
          :disabled="scope === 'bulk' && !applyAudio"
          class="disabled:cursor-not-allowed disabled:opacity-50"
        />
      </div>
      <p class="text-xs font-medium text-ink-muted" role="status">
        {{ summary }}
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import Select from '@/components/common/Select.vue'
import Toggle from '@/components/common/Toggle.vue'
import type { VideoReadMode } from '@/utils/codexVideoRead'

const props = defineProps<{
  scope: 'create' | 'edit' | 'bulk' | 'channel'
  userId?: number | null
}>()
const mode = defineModel<VideoReadMode>('mode', { required: true })
const audio = defineModel<boolean>('audio', { default: false })
const applyBridge = defineModel<boolean>('applyBridge', { default: false })
const applyAudio = defineModel<boolean>('applyAudio', { default: false })
const { t } = useI18n()
const prefix = computed(() => props.scope === 'channel' ? 'admin.channels.form.' : 'admin.accounts.openai.')
const options = computed(() => [
  { value: 'inherit', label: t(prefix.value + 'codexVideoReadBridgeInherit') },
  { value: 'enabled', label: t(prefix.value + 'codexVideoReadBridgeEnabled') },
  { value: 'disabled', label: t(prefix.value + 'codexVideoReadBridgeDisabled') },
])
const summary = computed(() => {
  const bulk = props.scope === 'bulk'
  const bridge = bulk && !applyBridge.value ? t('admin.accounts.openai.codexVideoReadBridgeUnchanged')
    : mode.value === 'inherit' ? t('admin.accounts.openai.codexVideoReadBridgeBadgeInherit')
    : mode.value === 'enabled' ? t('admin.accounts.openai.codexVideoReadBridgeBadgeEnabled')
    : t('admin.accounts.openai.codexVideoReadBridgeBadgeDisabled')
  const track = bulk && !applyAudio.value ? t('admin.accounts.openai.codexVideoReadAudioUnchanged')
    : audio.value ? t('admin.accounts.openai.codexVideoReadWithAudio') : t('admin.accounts.openai.codexVideoReadFramesOnly')
  return [bridge, track].join(' · ')
})
</script>

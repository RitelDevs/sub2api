<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0 flex-1 basis-52">
        <div class="flex flex-wrap items-center gap-2">
          <label :for="bulk ? 'bulk-edit-codex-video-read-bridge-enabled' : `${scope}-video-read`"
            :id="`${scope}-video-read-label`" class="input-label mb-0 flex items-center gap-2">
            <input v-if="bulk" id="bulk-edit-codex-video-read-bridge-enabled" v-model="applyBridge" type="checkbox" />
            {{ t(prefix + 'codexVideoReadBridge') }}
          </label>
          <NewFeatureBadge v-if="userId != null" :user-id="userId"
            :notice-id="apiKey ? NEW_FEATURE_NOTICES.apiKeyVideoRead : NEW_FEATURE_NOTICES.codexVideoReadBridge" />
        </div>
        <p :id="`${scope}-video-read-hint`" class="input-hint">{{ t(prefix + description) }}</p>
      </div>
      <select :id="`${scope}-video-read`" v-model="mode" class="input sm:w-44" :disabled="bulk && !applyBridge"
        :aria-labelledby="`${scope}-video-read-label`" :aria-describedby="`${scope}-video-read-hint`"
        :data-testid="`${scope}-codex-video-read-bridge-select`">
        <option v-for="option in options" :key="option" :value="option">{{ t(prefix + optionKeys[option]) }}</option>
      </select>
    </div>
    <div v-if="scope !== 'channel' && !apiKey" class="flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0 flex-1 basis-52">
        <div class="flex flex-wrap items-center gap-2">
          <label :id="`${scope}-video-audio-label`" :for="bulk ? 'bulk-edit-codex-video-read-audio-enabled' : `${scope}-video-audio`"
            class="input-label mb-0 flex items-center gap-2">
            <input v-if="bulk" id="bulk-edit-codex-video-read-audio-enabled" v-model="applyAudio" type="checkbox" />
            {{ t('admin.accounts.openai.codexVideoReadAudio') }}
          </label>
          <NewFeatureBadge v-if="userId != null" :notice-id="NEW_FEATURE_NOTICES.codexVideoReadAudio" :user-id="userId" />
        </div>
        <div :id="`${scope}-video-audio-hint`" class="input-hint">
          <p>{{ t('admin.accounts.openai.codexVideoReadAudioDesc') }}</p>
          <p class="flex items-center gap-2">
            {{ t('admin.accounts.openai.codexVideoReadAutoHint') }}
            <NewFeatureBadge v-if="userId != null" :notice-id="NEW_FEATURE_NOTICES.codexVideoAutoAudio" :user-id="userId" />
          </p>
        </div>
      </div>
      <select :id="`${scope}-video-audio`" v-model="audio" class="input sm:w-44" :disabled="bulk && !applyAudio"
        :aria-labelledby="`${scope}-video-audio-label`" :aria-describedby="`${scope}-video-audio-hint`"
        :data-testid="`${scope}-codex-video-read-audio`">
        <option v-for="(label, value) in audioLabels" :key="value" :value="value">{{ label }}</option>
      </select>
    </div>
    <p v-if="scope !== 'channel'" class="text-sm font-medium text-ink-muted" role="status">{{ summary }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import type { VideoAudioMode, VideoReadMode } from '@/utils/codexVideoRead'

const props = defineProps<{
  scope: 'create' | 'edit' | 'bulk' | 'channel'
  userId?: number | null
  apiKey?: boolean
}>()
const mode = defineModel<VideoReadMode>('mode', { required: true })
const audio = defineModel<VideoAudioMode>('audio', { default: 'frames' })
const applyBridge = defineModel<boolean>('applyBridge', { default: false })
const applyAudio = defineModel<boolean>('applyAudio', { default: false })
const { t } = useI18n()
const bulk = computed(() => props.scope === 'bulk')
const prefix = computed(() => props.scope === 'channel' ? 'admin.channels.form.' : 'admin.accounts.openai.')
const description = computed(() => props.apiKey ? 'codexVideoReadBridgeApiKeyDesc'
  : props.scope === 'channel' ? 'codexVideoReadBridgeHint' : 'codexVideoReadBridgeDesc')
const optionKeys = {
  inherit: 'codexVideoReadBridgeInherit', enabled: 'codexVideoReadBridgeEnabled', disabled: 'codexVideoReadBridgeDisabled'
}
const options = computed<VideoReadMode[]>(() => props.apiKey ? ['disabled', 'enabled'] : ['inherit', 'enabled', 'disabled'])
const audioLabels = computed<Record<VideoAudioMode, string>>(() => ({
  frames: t('admin.accounts.openai.codexVideoReadFramesOnly'),
  auto: t('admin.accounts.openai.codexVideoReadAutoAudio'),
  required: t('admin.accounts.openai.codexVideoReadWithAudio')
}))
const summary = computed(() => {
  const bridge = bulk.value && !applyBridge.value ? t('admin.accounts.openai.codexVideoReadBridgeUnchanged')
    : mode.value === 'inherit' ? t('admin.accounts.openai.codexVideoReadBridgeBadgeInherit')
    : mode.value === 'enabled' ? t('admin.accounts.openai.codexVideoReadBridgeBadgeEnabled')
    : t('admin.accounts.openai.codexVideoReadBridgeBadgeDisabled')
  if (props.apiKey) return bridge
  const track = bulk.value && !applyAudio.value ? t('admin.accounts.openai.codexVideoReadAudioUnchanged')
    : audioLabels.value[audio.value]
  return [bridge, track].join(' · ')
})
</script>

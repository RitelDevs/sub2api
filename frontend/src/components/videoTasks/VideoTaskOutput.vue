<template>
  <section class="grid min-w-0 grid-cols-1 content-start gap-3 rounded-[26px] p-4" :class="error || playbackError ? 'card-tone-orange' : 'bg-surface-2'" :data-output="output.id">
    <video v-if="url && !playbackError" :src="url" controls playsinline preload="metadata" class="max-h-[60vh] w-full rounded-[18px] bg-black" :aria-label="t('videoTasks.output', { number: index + 1 })" @error="playbackError = true" />
    <p v-if="error || playbackError" role="alert" class="px-1">{{ t('videoTasks.mediaError') }}</p>
    <div class="flex flex-wrap items-center justify-between gap-2 pl-1">
      <AppHeading as="h3" variant="minor">{{ t('videoTasks.output', { number: index + 1 }) }}</AppHeading>
      <div class="flex flex-wrap gap-2">
        <a v-if="url" :href="url" :download="filename" class="btn btn-secondary min-h-11" data-testid="video-download"><Icon name="download" size="sm" />{{ t('videoTasks.download') }}</a>
        <button v-if="!url || playbackError" type="button" class="btn btn-tonal min-h-11 !whitespace-normal" :disabled="loading || !visible" data-testid="video-load" @click="load">
          {{ loading ? t('videoTasks.loading') : (error || playbackError ? t('videoTasks.retryMedia') : t('videoTasks.preview')) }}
        </button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import AppHeading from '@/components/common/AppHeading.vue'
import { videoTasksAPI, type VideoOutput } from '@/api/videoTasks'

const props = defineProps<{ taskId: string; output: VideoOutput; index: number; visible: boolean }>()
const { t } = useI18n()
const url = ref(''), loading = ref(false), error = ref(false), playbackError = ref(false)
const extension = ref('mp4')
const filename = computed(() => `video-${props.taskId}-${props.output.id}.${extension.value}`)
let controller: AbortController | undefined, generation = 0
function release() {
  generation++; controller?.abort(); loading.value = false
  if (url.value) URL.revokeObjectURL(url.value)
  url.value = ''
  error.value = false
  playbackError.value = false
}
async function load() {
  release()
  if (!props.visible) return
  const current = generation
  const request = controller = new AbortController()
  loading.value = true
  try {
    const blob = await videoTasksAPI.media(props.taskId, props.output.id, request.signal)
    if (request.signal.aborted || current !== generation) return
    extension.value = blob.type.includes('webm') ? 'webm' : 'mp4'
    url.value = URL.createObjectURL(blob)
  } catch { if (!request.signal.aborted && current === generation) error.value = true }
  finally { if (current === generation) loading.value = false }
}
watch(() => [props.taskId, props.output.id, props.visible], () => {
  release()
  if (props.visible && props.index === 0) void load()
})
onMounted(() => { if (props.visible && props.index === 0) void load() })
onUnmounted(release)
</script>

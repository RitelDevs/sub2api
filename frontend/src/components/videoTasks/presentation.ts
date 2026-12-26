import { useI18n } from 'vue-i18n'
import type { VideoTask } from '@/api/videoTasks'
import type { BadgeTone } from '@/components/common/StatusBadge.vue'

const tones = new Map<string, BadgeTone>([
  ['completed', 'success'], ['failed', 'danger'], ['in_progress', 'info'], ['queued', 'warning'],
  ['submitted', 'info'], ['cancelled', 'neutral'], ['unknown', 'neutral'],
])
export const statuses = Array.from(tones.keys())

export function useVideoPresentation() {
  const { t } = useI18n()
  function badge(value: string) {
    const status = value === 'processing' || value === 'running' ? 'in_progress' : tones.has(value) ? value : 'unknown'
    return { status, label: t(`videoTasks.statuses.${status}`), tone: tones.get(status) }
  }
  function action(task: VideoTask) {
    if (task.outputs?.length || task.status === 'completed') return t('videoTasks.viewResult')
    if (task.status === 'failed' || task.status === 'cancelled') return t('videoTasks.recovery')
    return t('videoTasks.checkStatus')
  }
  const duration = (ms: number | null) => ms == null ? t('videoTasks.unknown') : `${(ms / 1000).toFixed(1)} s`
  const keyName = (id: number, name: string) => name || `${t('videoTasks.unnamedKey')} #${id}`
  return { badge, action, keyName, duration }
}

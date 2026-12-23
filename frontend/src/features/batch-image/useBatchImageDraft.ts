import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BatchImageReferenceImage, BatchImageSubmitItem } from '@/api/batchImage'
import { useAppStore } from '@/stores/app'
import { cleanId } from './batchImageDomain'

export const MAX_OUTPUTS = 200
export const MAX_PER_PROMPT = 4
export const formats = { 'image/png': 'PNG', 'image/jpeg': 'JPEG', 'image/webp': 'WebP' }

export function referenceLimit(model: string) {
  if (/pro-image/i.test(model)) return 14
  if (/flash-image/i.test(model)) return 3
  return 0
}

// The service expands a repeated ID to id_01, id_02, … before checking uniqueness.
function outputIds(id: string, count: number) {
  return count === 1 ? [id] : Array.from({ length: count }, (_, i) => `${id}_${String(i + 1).padStart(2, '0')}`)
}

function blankPrompt() {
  return { text: '', id: '', count: 1, references: [] as BatchImageReferenceImage[] }
}

export function useBatchImageDraft(model: () => string) {
  const app = useAppStore()
  const { t } = useI18n()
  const rows = ref<BatchImageSubmitItem[]>([])
  const draft = reactive(blankPrompt())
  const limit = computed(() => referenceLimit(model()))
  const reading = ref(false)
  let reader: FileReader | undefined
  onScopeDispose(() => {
    reader?.abort()
    reader = undefined
  })
  watch(limit, max => { draft.references.splice(max) })

  const reserved = computed(() => new Set(rows.value.flatMap(row => [
    row.custom_id, ...outputIds(row.custom_id, row.output_count ?? 1),
  ])))
  const pending = computed<BatchImageSubmitItem | null>(() => {
    const prompt = draft.text.trim()
    if (!prompt) return null
    const count = Math.min(MAX_PER_PROMPT, Math.max(1, Math.floor(draft.count) || 1))
    const base = cleanId(draft.id) || `img_${String(rows.value.length + 1).padStart(3, '0')}`
    let id = base
    let suffix = 2
    while (reserved.value.has(id) || outputIds(id, count).some(value => reserved.value.has(value))) {
      id = `${base}_${suffix++}`
    }
    const item: BatchImageSubmitItem = { custom_id: id, prompt }
    if (count > 1) item.output_count = count
    if (draft.references.length) item.reference_images = [...draft.references]
    return item
  })
  const items = computed(() => pending.value ? [...rows.value, pending.value] : rows.value)
  const outputs = computed(() => items.value.reduce((sum, row) => sum + (row.output_count ?? 1), 0))
  const issue = computed(() => {
    if (outputs.value > MAX_OUTPUTS) return 'tooManyOutputImages'
    if (items.value.some(row => (row.reference_images?.length ?? 0) > limit.value)) return 'tooManyReferenceImages'
    return null
  })

  function add() {
    if (!pending.value || reading.value || issue.value) return
    rows.value.push(pending.value)
    Object.assign(draft, blankPrompt())
  }

  async function attach(event: Event) {
    const input = event.target as HTMLInputElement
    const files = Array.from(input.files ?? [])
    input.value = ''
    if (!files.length || reading.value) return
    const slots = limit.value - draft.references.length
    if (!limit.value) return app.showError(t('batchImage.create.modelNoReferenceImages'))
    if (slots <= 0) return app.showError(t('batchImage.create.refLimitReached', { limit: limit.value }))
    if (files.length > slots) app.showError(t('batchImage.create.refLimitExceededIgnored', { limit: limit.value }))
    reading.value = true
    try {
      for (const file of files.slice(0, slots)) {
        if (!Object.prototype.hasOwnProperty.call(formats, file.type)) {
          app.showError(t('batchImage.create.refFormatUnsupported'))
          continue
        }
        if (file.size > 10 * 1024 * 1024) {
          app.showError(t('batchImage.create.refFileTooLarge', { name: file.name }))
          continue
        }
        const current = new FileReader()
        reader = current
        const result = await new Promise<string | null>(resolve => {
          current.onload = () => resolve(String(current.result).split(',')[1])
          current.onerror = () => resolve(null)
          current.onabort = () => resolve(null)
          try { current.readAsDataURL(file) } catch { resolve(null) }
        })
        if (!reader) break
        if (!result) app.showError(t('common.fileReadFailed'))
        else if (draft.references.length < limit.value) {
          draft.references.push({ id: file.name, type: 'reference', mime_type: file.type, data: result })
        }
      }
    } finally {
      reader = undefined
      reading.value = false
    }
  }
  return { rows, draft, limit, items, outputs, issue, reading, add, attach }
}

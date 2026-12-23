import { ref } from 'vue'
import { buildModelMappingObject, splitModelMappingObject, type ModelMappingEntry } from '@/composables/useModelWhitelist'

// Editing can round-trip both kinds of entry. New accounts and bulk replacements
// send only the visible mode. Whether an empty result clears a field belongs to the caller.
export function useAccountModels(policy: 'combined' | 'selected') {
  const allowedModels = ref<string[]>([])
  const modelMappings = ref<ModelMappingEntry[]>([])
  const modelRestrictionMode = ref<'whitelist' | 'mapping'>('whitelist')
  const openAICompactModelMappings = ref<ModelMappingEntry[]>([])

  function loadModelRestrictionFromMapping(raw?: Record<string, unknown>) {
    const parsed = splitModelMappingObject(raw)
    allowedModels.value = parsed.allowedModels
    modelMappings.value = parsed.modelMappings
    modelRestrictionMode.value = parsed.modelMappings.length && !parsed.allowedModels.length ? 'mapping' : 'whitelist'
  }

  function buildModelRestrictionMapping() {
    return buildModelMappingObject(policy === 'combined' ? policy : modelRestrictionMode.value, allowedModels.value, modelMappings.value)
  }

  function buildOpenAICompactModelMapping() {
    return buildModelMappingObject('mapping', [], openAICompactModelMappings.value)
  }

  // 部分导入会携带上游返回的映射。编辑时空草稿必须移除旧键，批量替换则由调用方写 {}。
  function writeModelMappings(
    credentials: Record<string, unknown>,
    target: 'standard' | 'compact' | 'both',
    empty: 'keep' | 'delete'
  ) {
    function write(key: string, mapping: Record<string, string> | null | undefined) {
      if (mapping) credentials[key] = mapping
      else if (empty === 'delete') delete credentials[key]
    }
    if (target !== 'compact') write('model_mapping', buildModelRestrictionMapping())
    if (target !== 'standard') write('compact_model_mapping', buildOpenAICompactModelMapping())
  }

  return {
    modelRestrictionMode, allowedModels, modelMappings, openAICompactModelMappings,
    loadModelRestrictionFromMapping, buildModelRestrictionMapping, buildOpenAICompactModelMapping, writeModelMappings
  }
}

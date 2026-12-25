import { ref } from 'vue'
import type { Account, AccountPlatform } from '@/types'
import { buildModelMappingObject, splitModelMappingObject, type ModelMappingEntry } from '@/composables/useModelWhitelist'

export function usesLegacyAllowedModels(platform: AccountPlatform) {
  return platform === 'ollama_cloud' || platform === 'typesafe'
}

// Editing can round-trip both kinds of entry. New accounts and bulk replacements
// send only the visible mode. Whether an empty result clears a field belongs to the caller.
export function useAccountModels(policy: 'combined' | 'selected') {
  const allowedModels = ref<string[]>([])
  const modelMappings = ref<ModelMappingEntry[]>([])
  const modelRestrictionMode = ref<'whitelist' | 'mapping'>('whitelist')
  const openAICompactModelMappings = ref<ModelMappingEntry[]>([])

  function loadModelRestrictionFromMapping(raw?: Record<string, unknown>, account?: Pick<Account, 'platform' | 'extra'>) {
    const parsed = splitModelMappingObject(raw)
    const legacy = account?.extra?.allowed_models
    if (account && usesLegacyAllowedModels(account.platform) && Array.isArray(legacy) &&
        !parsed.allowedModels.length && !parsed.modelMappings.length) {
      const models = legacy.filter((model): model is string => typeof model === 'string').map(model => model.trim())
      parsed.allowedModels = [...new Set(models.filter(Boolean))]
    }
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

import { computed, onScopeDispose, reactive, ref, shallowRef, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { AdminGroup, AdminUser, UserAttributeDefinition } from '@/types'
import { buildApiKeyGroupFilterOptions } from '@/views/admin/apiKeyGroupFilterOptions'

const valuesKey = 'user-filter-values'
const visibleKey = 'user-visible-filters'
const builtIn = ['role', 'status', 'group', 'apiKeyGroup'] as const
type BuiltIn = typeof builtIn[number]
type FilterKey = BuiltIn | `attr_${number}`
interface Filters {
  role: AdminUser['role'] | ''
  status: AdminUser['status'] | ''
  group: string
  apiKeyGroup: number | null
  attributes: Record<number, string>
}

function read(key: string) {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') }
  catch { return null }
}
function isId(value: number) { return Number.isSafeInteger(value) && value > 0 }
function restore() {
  const saved = read(valuesKey)
  const fields = read(visibleKey)
  const visible = new Set<FilterKey>()
  if (Array.isArray(fields)) {
    for (const key of fields) {
      if (builtIn.includes(key) || (typeof key === 'string' && /^attr_[1-9]\d*$/.test(key) && isId(Number(key.slice(5))))) visible.add(key)
    }
  }
  const values: Filters = {
    role: ['admin', 'observer', 'user'].includes(saved?.role) ? saved.role : '',
    status: ['active', 'disabled'].includes(saved?.status) ? saved.status : '',
    group: typeof saved?.group === 'string' ? saved.group : '',
    apiKeyGroup: isId(saved?.apiKeyGroup) ? saved.apiKeyGroup : null,
    attributes: {}
  }
  // Older clients persisted the two keys independently. Never apply an invisible constraint.
  for (const key of builtIn) if (values[key]) visible.add(key)
  if (saved?.attributes && typeof saved.attributes === 'object' && !Array.isArray(saved.attributes)) {
    for (const [key, value] of Object.entries(saved.attributes)) {
      const id = Number(key)
      if (String(id) === key && isId(id) && typeof value === 'string' && value) {
        values.attributes[id] = value
        visible.add(`attr_${id}`)
      }
    }
  }
  return { visible, values }
}

// Empty results are cached too. Only start group requests when a field or cell needs them.
function useCatalog<T>(load: () => Promise<T[]>, items: Ref<T[]> = shallowRef<T[]>([])) {
  const failed = ref(false)
  const loading = ref(false)
  let ready = false
  let revision = 0
  onScopeDispose(() => { revision++ })
  async function reload() {
    const request = ++revision
    failed.value = false
    loading.value = true
    try {
      const result = await load()
      if (revision !== request) return
      ready = true
      items.value = result
    } catch {
      if (revision === request) failed.value = true
    } finally {
      if (revision === request) loading.value = false
    }
  }
  function ensure() {
    if (!loading.value && !ready && !failed.value) void reload()
  }
  return reactive({ items, loading, failed, ensure, reload })
}

export function useUserFilters(definitions: Ref<UserAttributeDefinition[]>) {
  const { t } = useI18n()
  const { visible, values } = reactive(restore())
  const search = ref('')
  const groups = useCatalog<AdminGroup>(() => adminAPI.groups.getAll())
  const keyGroups = useCatalog<AdminGroup>(() => adminAPI.groups.getAllIncludingInactive())
  const attributes = useCatalog(async () => (await adminAPI.userAttributes.listEnabledDefinitions()).filter(def => def.enabled), definitions)
  const options = computed(() => [
    { key: 'role', name: t('admin.users.columns.role') },
    { key: 'status', name: t('admin.users.columns.status') },
    { key: 'group', name: t('admin.users.authorizedGroupFilter') },
    { key: 'apiKeyGroup', name: t('admin.users.apiKeyGroupFilter') },
    ...definitions.value.map(def => ({ key: `attr_${def.id}` as const, name: def.name }))
  ] as const)
  const groupOptions = computed(() => [
    { value: '', label: t('admin.users.allAuthorizedGroups') },
    ...groups.items.filter(group => group.status === 'active' && group.is_exclusive && group.subscription_type === 'standard')
      .map(group => ({ value: group.name, label: group.name }))
  ])
  const keyGroupOptions = computed(() => buildApiKeyGroupFilterOptions(keyGroups.items, {
    all: t('admin.users.allApiKeyGroups'), exclusive: t('admin.users.apiKeyGroupExclusive'),
    public: t('admin.users.apiKeyGroupPublic'), subscription: t('admin.users.apiKeyGroupSubscription'),
    disabled: t('admin.users.apiKeyGroupDisabled')
  }).map(option => ({ ...option })))

  // Keep draft text out of append, sort and retry requests until explicitly applied.
  function snapshot() {
    const attrs = Object.entries(values.attributes).filter(([, value]) => value)
    return {
      role: values.role || undefined, status: values.status || undefined,
      group_name: values.group || undefined, api_key_group_id: values.apiKeyGroup ?? undefined,
      attributes: attrs.length ? Object.fromEntries(attrs) : undefined,
      search: search.value.trim() || undefined
    }
  }
  const applied = shallowRef(snapshot())
  const activeCount = computed(() => builtIn.filter(key => values[key]).length + Object.values(values.attributes).filter(Boolean).length)
  const filtered = computed(() => Object.values(applied.value).some(Boolean))
  function apply() {
    const next = snapshot()
    if (JSON.stringify(next) !== JSON.stringify(applied.value)) applied.value = next
    try {
      localStorage.setItem(visibleKey, JSON.stringify([...visible]))
      localStorage.setItem(valuesKey, JSON.stringify(values))
    } catch { /* Storage may be blocked. Keep working in memory. */ }
  }
  function setSearch(value: string) { search.value = value }
  function setField<K extends BuiltIn>(field: K, value: Filters[K]) {
    values[field] = value
    apply()
  }
  function setAttribute(id: number, value: string) { values.attributes[id] = value }
  function toggle(key: FilterKey) {
    if (!visible.delete(key)) visible.add(key)
    else if (key === 'apiKeyGroup') values.apiKeyGroup = null
    else if (key === 'role' || key === 'status' || key === 'group') values[key] = ''
    else delete values.attributes[Number(key.slice(5))]
    apply()
  }
  function clear() {
    search.value = ''
    Object.assign(values, { role: '', status: '', group: '', apiKeyGroup: null, attributes: {} })
    apply()
  }
  watch(definitions, defs => {
    const known = new Set(defs.map(def => def.id))
    let changed = false
    for (const key of visible) {
      if (!key.startsWith('attr_')) continue
      const id = Number(key.slice(5))
      if (!known.has(id)) {
        visible.delete(key)
        delete values.attributes[id]
        changed = true
      }
    }
    if (changed) apply()
  })
  watch(() => visible.has('group'), enabled => { if (enabled) groups.ensure() }, { immediate: true })
  watch(() => visible.has('apiKeyGroup'), enabled => { if (enabled) keyGroups.ensure() }, { immediate: true })
  attributes.ensure()
  return reactive({ search, visible, values, options, groups, keyGroups, groupOptions, keyGroupOptions, attributes,
    activeCount, filtered, applied, setSearch, setField, setAttribute, apply, clear, toggle })
}
export type UserFilters = ReturnType<typeof useUserFilters>

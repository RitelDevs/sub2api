import { inject, onScopeDispose, provide, shallowReactive, watch, computed, type InjectionKey } from 'vue'

type Owners = Map<string, readonly symbol[]>
const scopeKey: InjectionKey<Owners> = Symbol('notice-scope')

/** 表格的每一行都会渲染同一个「新」标记。放在同一范围里时，只有第一处显示。 */
export function provideNoticeScope() { provide(scopeKey, shallowReactive(new Map())) }

export function useNoticeOwner(noticeId: () => string) {
  const owners = inject(scopeKey, null)
  if (!owners) return computed(() => true)
  const owner = Symbol('notice')
  function release(id: string) {
    const rest = (owners!.get(id) ?? []).filter(item => item !== owner)
    if (rest.length) owners!.set(id, rest)
    else owners!.delete(id)
  }
  watch(noticeId, (id, old) => {
    if (old) release(old)
    owners.set(id, [...(owners.get(id) ?? []), owner])
  }, { immediate: true })
  onScopeDispose(() => release(noticeId()))
  return computed(() => owners.get(noticeId())?.[0] === owner)
}

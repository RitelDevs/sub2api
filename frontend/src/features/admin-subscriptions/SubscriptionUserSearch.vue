<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, useId } from 'vue'
import { onClickOutside } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import Icon from '@/components/icons/Icon.vue'
import { useOwnedPopover } from '@/composables/overlayLifecycle'
import { useKeyedDebouncedSearch } from '@/composables/useKeyedDebouncedSearch'
import type { SubscriptionUser } from './subscriptions'

const props = defineProps<{
  purpose: 'filter' | 'assign'
  selected?: SubscriptionUser | null
  excluded?: SubscriptionUser[]
  disabled?: boolean
  id?: string
}>()
const emit = defineEmits<{ select: [user: SubscriptionUser | null] }>()
const { t } = useI18n()
const history = computed(() => props.purpose === 'filter')
const label = computed(() => t(history.value ? 'admin.users.searchUsers' : 'admin.subscriptions.form.user'))
const selectedLabel = computed(() => props.selected ? props.selected.email || `#${props.selected.id}` : '')
const draft = ref<string | null>(null)
const results = shallowRef<SubscriptionUser[]>([])
const loading = ref(false)
const root = ref<HTMLElement>()
const input = ref<HTMLInputElement>()
const panel = ref<HTMLElement>()
const panelId = useId()
const open = ref(false)

function close() { open.value = false }
useOwnedPopover(open, { root: () => panel.value, trigger: () => input.value, close })
onClickOutside(root, close)

function publishResults(users: SubscriptionUser[]) {
  results.value = users
  loading.value = false
}

const search = useKeyedDebouncedSearch<SubscriptionUser[]>({
  async search(keyword) {
    if (history.value && props.selected && keyword !== selectedLabel.value) emit('select', null)
    if (!keyword) return []
    // Usage history includes deleted accounts. Only current users can receive subscriptions.
    if (history.value) return adminAPI.usage.searchUsers(keyword)
    const response = await adminAPI.users.list(1, 30, { search: keyword, sort_by: 'email', sort_order: 'asc' })
    return response.items
  },
  onSuccess: (_, users) => publishResults(users),
  onError: () => publishResults([])
})

const keyword = computed({
  get: () => draft.value ?? selectedLabel.value,
  set(value: string) {
    draft.value = value
    const term = value.trim()
    // Clear the assignment synchronously, even if the form is submitted before debounce.
    if (!history.value && props.selected && term !== selectedLabel.value) emit('select', null)
    results.value = []
    open.value = loading.value = !!term
    search.trigger(props.purpose, term)
  }
})

async function moveFocus(event: KeyboardEvent) {
  if (event.isComposing || !draft.value?.trim()) return
  event.preventDefault()
  open.value = true
  await nextTick()
  const choices = Array.from(panel.value?.querySelectorAll<HTMLButtonElement>('button:enabled') ?? [])
  if (!choices.length) return
  const index = choices.findIndex(button => button === event.target)
  const next = event.key === 'ArrowDown' ? index + 1 : index < 0 ? choices.length - 1 : index - 1
  if (choices[next]) choices[next].focus()
  else input.value?.focus()
}

function choose(user: SubscriptionUser | null) {
  if (props.disabled) return
  input.value?.focus()
  search.clearAll()
  draft.value = null
  publishResults([])
  close()
  emit('select', user)
}
</script>

<template>
  <div ref="root" class="relative" @keydown.down="moveFocus" @keydown.up="moveFocus"
    @focusout="!root?.contains($event.relatedTarget as Node | null) && close()">
    <Icon v-if="history" name="search" size="sm" class="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-muted" />
    <input
      :id="id" ref="input" v-model="keyword" type="text" autocomplete="off" class="input !pr-12"
      :class="{ '!pl-11': history }" :disabled="disabled" :aria-label="label"
      :placeholder="history ? label : t('admin.usage.searchUserPlaceholder')"
      :aria-controls="open ? panelId : undefined"
      @focus="!root?.contains($event.relatedTarget as Node | null) && (open = !!draft?.trim())"
    />
    <button
      v-if="selected" type="button" class="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full hover:bg-surface-4"
      :disabled="disabled" :aria-label="t(history ? 'common.clear' : 'consoleFields.remove')" @click="choose(null)"
    >
      <Icon name="x" size="sm" />
    </button>
    <div v-if="open" :id="panelId" ref="panel" class="dropdown left-0 top-full mt-1 w-full overflow-auto" :class="history ? 'max-h-72' : 'max-h-60'">
      <p v-if="loading || !results.length" role="status" class="px-3.5 py-2 text-ink-muted">
        {{ t(loading ? 'common.loading' : 'common.noOptionsFound') }}
      </p>
      <button
        v-for="user in results" :key="user.id" type="button" class="dropdown-item min-h-11 justify-between disabled:opacity-50"
        :disabled="disabled || excluded?.some(item => item.id === user.id)" @mousedown.prevent @click="choose(user)"
      >
        <span class="min-w-0 truncate">{{ user.email }}</span><span class="text-ink-muted">#{{ user.id }}</span>
      </button>
    </div>
  </div>
</template>

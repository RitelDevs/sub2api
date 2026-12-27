<template>
  <div class="space-y-2" data-testid="announcement-user-picker">
    <div class="relative">
      <input
        v-model="query"
        type="text"
        autocomplete="off"
        class="input"
        :aria-label="t('admin.announcements.form.searchUsersPlaceholder')"
        :placeholder="t('admin.announcements.form.searchUsersPlaceholder')"
        data-testid="announcement-user-search"
        @input="handleSearch"
        @keydown.enter="handleEnter"
        @focus="showResults = query.trim() !== ''"
        @blur="showResults = false"
      />
      <div
        v-if="showResults && searched"
        class="dropdown left-0 right-0 top-full mt-1 max-h-56 overflow-y-auto"
      >
        <!-- mousedown.prevent 让输入框不失焦，click 才能落到选项上 -->
        <button
          v-for="user in results"
          :key="user.id"
          type="button"
          class="dropdown-item"
          data-testid="announcement-user-option"
          @mousedown.prevent
          @click="addUser(user)"
        >
          <span class="text-ink-muted">#{{ user.id }}</span>
          <span>{{ user.username || user.email }}</span>
          <span v-if="user.username" class="truncate text-sm text-ink-muted">{{ user.email }}</span>
          <Icon v-if="modelValue.includes(user.id)" name="check" size="sm" class="ml-auto shrink-0" />
        </button>
        <div v-if="results.length === 0" class="px-4 py-3 text-ink-muted">
          {{ t('admin.announcements.form.noUsersFound') }}
        </div>
      </div>
    </div>

    <div v-if="modelValue.length > 0" class="flex flex-wrap gap-2">
      <span
        v-for="id in modelValue"
        :key="id"
        class="inline-flex min-h-9 items-center gap-1.5 rounded-[14px] bg-surface-3 pl-3 text-sm font-medium"
        data-testid="announcement-user-chip"
      >
        <span class="text-ink-muted">#{{ id }}</span>
        <span>{{ userLabel(id) }}</span>
        <button
          type="button"
          class="grid h-9 w-9 place-items-center rounded-[14px] hover:bg-surface-2"
          :aria-label="`remove user ${id}`"
          @click="removeUser(id)"
        >
          <Icon name="x" size="xs" />
        </button>
      </span>
    </div>
    <p v-else class="text-sm text-ink-muted">
      {{ t('admin.announcements.form.noUsersSelected') }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { AdminUser } from '@/types'
import Icon from '@/components/icons/Icon.vue'

const props = defineProps<{
  modelValue: number[]
}>()

const emit = defineEmits<{
  'update:modelValue': [value: number[]]
}>()

const { t } = useI18n()

const query = ref('')
const results = ref<AdminUser[]>([])
const searched = ref(false)
const showResults = ref(false)

// 已选用户的展示信息；null 表示按 ID 查不到。编辑已有公告时只有 ID，按需补查。
const users = ref<Record<number, { email: string; username: string } | null>>({})
const requested = new Set<number>()

const remember = (user: AdminUser) => {
  users.value[user.id] = { email: user.email, username: user.username || '' }
}

watch(
  () => props.modelValue,
  (ids) => {
    for (const id of ids) {
      if (id in users.value || requested.has(id)) continue
      requested.add(id)
      adminAPI.users
        .getById(id, true)
        .then(remember)
        .catch(() => {
          users.value[id] = null
        })
    }
  },
  { immediate: true }
)

const userLabel = (id: number) => {
  const user = users.value[id]
  if (user === null) return t('admin.announcements.form.userUnavailable')
  if (!user) return '…'
  return user.username ? `${user.username} (${user.email})` : user.email
}

let searchTimer: ReturnType<typeof setTimeout> | undefined
let searchSeq = 0

const handleSearch = () => {
  clearTimeout(searchTimer)
  const keyword = query.value.trim()
  if (!keyword) {
    searchSeq++
    results.value = []
    searched.value = false
    showResults.value = false
    return
  }
  searchTimer = setTimeout(async () => {
    const seq = ++searchSeq
    try {
      const res = await adminAPI.users.list(1, 10, { search: keyword })
      if (seq !== searchSeq) return
      results.value = res.items
    } catch {
      if (seq !== searchSeq) return
      results.value = []
    }
    searched.value = true
    showResults.value = true
  }, 300)
}

const addUser = (user: AdminUser) => {
  remember(user)
  if (!props.modelValue.includes(user.id)) {
    emit('update:modelValue', [...props.modelValue, user.id])
  }
  searchSeq++
  query.value = ''
  results.value = []
  searched.value = false
  showResults.value = false
}

// 选择框在公告表单里：回车只选中第一个搜索结果，不能触发表单提交。
const handleEnter = (event: KeyboardEvent) => {
  if (event.isComposing) return
  event.preventDefault()
  if (results.value.length > 0) addUser(results.value[0])
}

const removeUser = (id: number) => {
  emit('update:modelValue', props.modelValue.filter((existing) => existing !== id))
}

onBeforeUnmount(() => clearTimeout(searchTimer))
</script>

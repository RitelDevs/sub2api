<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { deleteUpstreamChannel, getUpstreamChannel, saveUpstreamChannel, type UpstreamChannel } from '@/api/admin/upstreamChannels'

const props = defineProps<{ id: number }>()
const emit = defineEmits<{ close: []; saved: [removedId?: number] }>()
const { t } = useI18n()
const draft = ref<UpstreamChannel>()
const busy = ref(false), confirmed = ref(false), needsRead = ref(false)
const latest = ref(''), error = ref('')
let alive = true
const invalid = computed(() => !draft.value || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(draft.value.code) ||
  !draft.value.name.trim() || Array.from(draft.value.name.trim()).length > 100 || Array.from(draft.value.remark.trim()).length > 500)
watch(draft, () => { confirmed.value = false }, { deep: true })
async function readLatest() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  confirmed.value = false
  try {
    const fresh = await getUpstreamChannel(draft.value?.id || props.id)
    if (!draft.value) draft.value = { ...fresh }
    else {
      latest.value = `${fresh.name} · ${fresh.remark}`
      draft.value.revision = fresh.revision
      draft.value.members = fresh.members
      needsRead.value = false
    }
  } catch { error.value = 'upstreamEntities.failed' }
  finally { busy.value = false }
}
async function save(remove: boolean) {
  const channel = draft.value
  if (busy.value || !channel || !confirmed.value || needsRead.value || (remove ? !channel.id || channel.members : invalid.value)) return
  busy.value = true
  error.value = ''
  try {
    if (remove) {
      await deleteUpstreamChannel(channel.id, channel.revision)
    } else {
      const name = channel.name.trim(), remark = channel.remark.trim()
      const written = await saveUpstreamChannel(channel.id, { code: channel.code, name, remark, revision: channel.revision, confirm: true })
      channel.id = written.id
      channel.revision = written.revision
      const fresh = await getUpstreamChannel(written.id)
      if (fresh.id !== written.id || fresh.code !== channel.code || fresh.name !== name || fresh.remark !== remark || fresh.revision !== written.revision) {
        throw new Error('Channel readback mismatch')
      }
    }
    if (alive) emit('saved', remove ? channel.id : undefined)
  } catch (cause) {
    const e = cause as { status?: number; response?: { status?: number } }
    needsRead.value = !!channel.id
    confirmed.value = false
    error.value = remove ? 'upstreamEntities.deleteBlocked' : (e.status ?? e.response?.status) === 409 ? 'upstreamEntities.conflict' : 'upstreamEntities.readbackFailed'
  } finally { busy.value = false }
}
onMounted(() => {
  if (props.id) void readLatest()
  else draft.value = { id: 0, code: '', name: '', remark: '', revision: 0, members: 0 }
})
onBeforeUnmount(() => { alive = false })
</script>

<template>
  <BaseDialog show :title="t(draft?.id || id ? 'upstreamEntities.edit' : 'upstreamEntities.create')" @close="!busy && emit('close')">
    <div class="space-y-4">
      <div v-if="error" role="alert" data-testid="channel-entity-error" class="text-sm text-[var(--ritel-danger)]">
        {{ t(error) }} <button v-if="!draft" type="button" class="btn btn-secondary" @click="readLatest">{{ t('common.retry') }}</button>
      </div>
      <div v-if="!draft && busy" role="status" class="skeleton h-24" :aria-label="t('common.loading')" />
      <div v-if="draft" data-testid="channel-entity-draft" class="space-y-4">
        <label class="block">{{ t('upstreamEntities.code') }}<input v-model="draft.code" class="input mt-1 w-full" maxlength="64" :disabled="!!draft.id || busy" data-testid="channel-code" /></label>
        <label class="block">{{ t('upstreamEntities.name') }}<input v-model="draft.name" class="input mt-1 w-full" :disabled="busy" data-testid="channel-name" /></label>
        <label class="block">{{ t('upstreamEntities.remark') }}<textarea v-model="draft.remark" class="input mt-1 w-full" :disabled="busy" data-testid="channel-remark" /></label>
        <p class="text-sm text-ink-muted">{{ t('upstreamEntities.validation') }}</p>
        <p v-if="latest" class="whitespace-pre-wrap break-words">{{ t('upstreamEntities.currentRemark') }} · {{ latest }}</p>
        <p v-if="draft.id">{{ t('upstreamEntities.impact') }} {{ draft.members }} {{ t('upstreamEntities.accountsUnit') }}</p>
        <label class="flex items-start gap-2"><input v-model="confirmed" type="checkbox" :disabled="busy || needsRead" data-testid="confirm-channel-edit" />{{ t(draft.id ? 'upstreamEntities.confirmEdit' : 'upstreamEntities.confirmNewChannel') }}</label>
        <p v-if="draft.id && draft.members" class="text-sm text-ink-muted">{{ t('upstreamEntities.deleteBlocked') }}</p>
      </div>
    </div>
    <template #footer>
      <div v-if="draft" class="flex flex-wrap justify-end gap-2">
        <button v-if="draft.id" class="btn btn-danger mr-auto" :disabled="busy || needsRead || !!draft.members || !confirmed" data-testid="delete-upstream-channel" @click="save(true)">{{ t('upstreamEntities.delete') }}</button>
        <button v-if="draft.id" class="btn btn-secondary" :disabled="busy" @click="readLatest">{{ t('upstreamEntities.readLatest') }}</button>
        <button class="btn btn-secondary" :disabled="busy" @click="emit('close')">{{ t('upstreamEntities.cancel') }}</button>
        <button class="btn btn-primary" :disabled="busy || invalid || needsRead || !confirmed" data-testid="save-upstream-channel" @click="save(false)">{{ t('upstreamEntities.save') }}</button>
      </div>
    </template>
  </BaseDialog>
</template>

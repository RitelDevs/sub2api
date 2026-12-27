<template>
  <section class="space-y-4" data-testid="account-channel-binding">
    <div v-if="!opened" class="flex flex-wrap items-center justify-between gap-3">
      <span class="input-label mb-0">{{ t('upstreamEntities.accountChannel') }}</span>
      <button type="button" class="btn btn-tonal btn-sm" :disabled="!valid || busy" data-testid="open-channel-bindings" @click="load(false)">{{ t('upstreamEntities.change') }}</button>
    </div>
    <p v-if="!valid" class="input-hint">{{ t('upstreamEntities.bounded') }}</p>
    <template v-if="opened">
      <UpstreamChannelSelector v-model="target" :disabled="busy" allow-keep :selected="bindings.find(b => b.channel_id === target)?.channel" @update:model-value="confirmed = false" />
      <ul class="max-h-48 space-y-1 overflow-auto text-sm"><li v-for="b in bindings" :key="b.account_id"><span class="font-semibold">{{ b.account_name }}</span> <span class="text-ink-muted">#{{ b.account_id }}</span> · {{ b.channel ? `${b.channel.name} · ${b.channel.code}` : t('upstreamEntities.unbound') }}</li></ul>
      <label class="flex items-start gap-2 text-sm"><input v-model="confirmed" type="checkbox" data-testid="confirm-channel-binding" :disabled="busy" /><span>{{ t('upstreamEntities.confirmBinding') }} {{ bindings.length }} {{ t('upstreamEntities.accountsUnit') }} #{{ target }}<br><span class="text-ink-muted">{{ t('upstreamEntities.history') }}</span></span></label>
      <div class="flex flex-wrap gap-2"><button type="button" class="btn btn-tonal btn-sm" data-testid="save-channel-binding" :disabled="busy || !confirmed || target < 0 || needsRead || bindings.length !== accountIds.length" @click="save">{{ t('upstreamEntities.save') }}</button><button type="button" class="btn btn-ghost btn-sm" :disabled="busy" @click="cancel">{{ t('upstreamEntities.cancel') }}</button><button type="button" class="btn btn-ghost btn-sm" :disabled="busy" data-testid="reload-channel-bindings" @click="load(true)">{{ t('upstreamEntities.readLatest') }}</button></div>
    </template>
    <p v-if="error" role="alert" class="text-sm text-[var(--ritel-danger)]" data-testid="binding-error">{{ error }}</p><p v-if="saved" role="status" class="text-sm">{{ t('upstreamEntities.saved') }}</p>
  </section>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { bindChannelAccounts, readChannelBindings, type ChannelBinding } from '@/api/admin/upstreamChannels'
import UpstreamChannelSelector from './UpstreamChannelSelector.vue'
const props = defineProps<{ accountIds: number[] }>()
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n()
const bindings = ref<ChannelBinding[]>([]), target = ref(-1), confirmed = ref(false), opened = ref(false), busy = ref(false), error = ref(''), saved = ref(false), needsRead = ref(false)
const valid = computed(() => props.accountIds.length > 0 && props.accountIds.length <= 100 && new Set(props.accountIds).size === props.accountIds.length)
let generation = 0
onBeforeUnmount(() => { generation++ })
watch(() => props.accountIds.join(','), () => { generation++; busy.value = false; opened.value = false; bindings.value = []; target.value = -1; confirmed.value = false; saved.value = false; needsRead.value = false })
async function load(preserve: boolean) {
 if (!valid.value || busy.value) return
 const request = ++generation, ids = [...props.accountIds]
 busy.value = true; error.value = ''; saved.value = false
 try { const next = await readChannelBindings(ids); if (request !== generation) return; if (next.length !== ids.length) throw new Error('incomplete'); bindings.value = next; opened.value = true; confirmed.value = false; needsRead.value = false; if (!preserve) target.value = -1 }
 catch { if (request === generation) error.value = t('upstreamEntities.failed') } finally { if (request === generation) busy.value = false }
}
function cancel() { opened.value = false; target.value = -1; confirmed.value = false; error.value = ''; saved.value = false }
async function save() {
 if (!confirmed.value || target.value < 0 || busy.value || needsRead.value) return
 const request = ++generation, ids = [...props.accountIds], targetId = target.value
 busy.value = true; error.value = ''; saved.value = false
 try {
  const written = await bindChannelAccounts(targetId, bindings.value)
  if (request !== generation) return
  needsRead.value = true
  const readback = await readChannelBindings(ids)
  if (request !== generation) return
  if (readback.length !== bindings.value.length || readback.some(b => b.channel_id !== targetId || b.revision !== written.find(w => w.account_id === b.account_id)?.revision)) throw new Error('readback')
  bindings.value = readback; saved.value = true; needsRead.value = false; confirmed.value = false; emit('saved')
 } catch (cause) { if (request !== generation) return; const e = cause as { status?: number; response?: { status?: number } }; needsRead.value = true; error.value = t((e.status ?? e.response?.status) === 409 ? 'upstreamEntities.conflict' : 'upstreamEntities.readbackFailed') }
 finally { if (request === generation) busy.value = false }
}
</script>

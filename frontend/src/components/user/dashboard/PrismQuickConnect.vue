<template>
  <div ref="root" class="quick-connect" @focusout="onFocusOut">
    <button ref="trigger" type="button" class="connect-launch" :aria-expanded="open" :aria-controls="panelId"
      aria-haspopup="dialog" @click="open ? close() : (open = true)">
      <Icon name="link" size="sm" />{{ text.connect }}
    </button>
    <section v-show="open" :id="panelId" ref="panel" class="connect-strip" :aria-label="text.connect" role="dialog" tabindex="-1">
    <header>
      <h2>{{ !loading && !error && !current ? text.firstKey : text.connect }}</h2>
      <button class="close-connect" type="button" :aria-label="t('common.close')" :title="t('common.close')" @click="closeAndFocus"><Icon name="x" size="sm" /></button>
    </header>
    <p v-if="loading" role="status">{{ text.loading }}</p>
    <p v-else-if="error" role="alert">
      {{ text.error }} <button type="button" @click="emit('retry')">{{ text.retry }}</button>
    </p>
    <template v-else-if="current">
      <div class="connect-row">
        <label>
          <span>{{ text.selectedKey }}</span>
          <select :value="current.key.id" @change="pickKey">
            <option v-for="choice in choices" :key="choice.key.id" :value="choice.key.id">
              {{ choice.key.name }} · {{ choice.key.group?.name || `#${choice.key.id}` }}
            </option>
          </select>
          <Icon class="select-arrow" name="chevronDown" size="sm" aria-hidden="true" />
        </label>
        <router-link v-if="current.issue" :to="keyPath" class="connect-action">{{ text.keys }}</router-link>
        <button v-else type="button" class="connect-action" @click="emit('connect', current.key)">
          {{ text.configure }}<Icon name="arrowRight" size="sm" />
        </button>
      </div>
      <p v-if="current.issue" class="connect-warning" role="status">
        {{ text.issues[current.issue] }}<span v-if="resetLabel"> · {{ text.reset }} {{ resetLabel }}</span>
      </p>
      <router-link
        v-else-if="lastOpened === current.key.id"
        class="connect-check"
        :to="{ path: '/usage', query: { appearance: 'prism', view: 'records', api_key_id: current.key.id } }"
      >{{ text.check }} <Icon name="arrowRight" size="xs" /></router-link>
    </template>
    <template v-else>
      <p v-if="groupsLoading" role="status">{{ text.loading }}</p>
      <p v-else-if="groupsError" role="alert">
        {{ text.error }} <button type="button" @click="emit('retryGroups')">{{ text.retry }}</button>
      </p>
      <div v-else-if="group" class="connect-row">
        <label>
          <span>{{ text.group }}</span>
          <select :value="group.id" :disabled="creating || creationUnknown" @change="groupId = Number(($event.target as HTMLSelectElement).value)">
            <option v-for="entry in groups" :key="entry.id" :value="entry.id">{{ entry.name }}</option>
          </select>
          <Icon class="select-arrow" name="chevronDown" size="sm" aria-hidden="true" />
        </label>
        <button type="button" class="connect-action" :disabled="creating || creationUnknown" @click="emit('create', group)">
          {{ creating ? copy.creating : text.createAndConnect }}<Icon name="arrowRight" size="sm" />
        </button>
      </div>
      <p v-else>{{ copy.noGroups }}</p>
      <p v-if="createError" class="connect-warning" role="alert">
        {{ creationUnknown ? copy.createUnknown : copy.createFailed }}
        <router-link v-if="creationUnknown" :to="keyPath">{{ text.keys }}</router-link>
      </p>
    </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { onClickOutside } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useOwnedPopover } from '@/composables/overlayLifecycle'
import Icon from '@/components/icons/Icon.vue'
import { keyAccessIssue, overviewWords } from '@/design/console/prism/workspace/overview'
import type { ApiKey, Group } from '@/types'
import { useOverviewCopy } from './overviewCopy'

const props = defineProps<{
  now?: number
  keys: ApiKey[]
  groups: Group[]
  loading: boolean
  error: boolean
  groupsLoading: boolean
  groupsError: boolean
  creating: boolean
  creationUnknown: boolean
  createError: boolean
  lastOpened?: number
}>()
const emit = defineEmits<{ connect: [key: ApiKey]; create: [group: Group]; retry: []; retryGroups: []; dismiss: [] }>()
const { locale, t } = useI18n()
const root = ref<HTMLElement>()
const panel = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const panelId = useId()
const open = ref(false)
function close() {
  if (!open.value) return
  open.value = false
  emit('dismiss')
}
function closeAndFocus() {
  close()
  trigger.value?.focus()
}
function onFocusOut(event: FocusEvent) {
  if (event.relatedTarget instanceof Node && !root.value?.contains(event.relatedTarget)) close()
}
useOwnedPopover(open, { root: () => panel.value, trigger: () => trigger.value, close })
onClickOutside(root, close)
const text = computed(() => overviewWords(locale.value))
const copy = useOverviewCopy()
const keyPath = '/keys?appearance=prism'
const groupId = ref<number>()
const keyId = ref<number>()
const group = computed(() => props.groups.find(entry => entry.id === groupId.value) ?? props.groups[0])
const choices = computed(() => props.keys.map(key => ({
  key,
  issue: keyAccessIssue(key, props.now) ?? (!key.group?.platform || key.group.status === 'inactive' ? 'unassigned' as const : null),
})))
const current = computed(() => choices.value.find(entry => entry.key.id === keyId.value)
  ?? choices.value.find(entry => !entry.issue) ?? choices.value[0])
const pending = computed(() => props.loading || (!current.value && (props.groupsLoading || props.creating)))
// Keep the popover as the keyboard anchor while its action is disabled or replaced.
watch(pending, loading => {
  const active = document.activeElement
  if (open.value && loading && panel.value?.contains(active) && !active?.matches('.close-connect')) {
    panel.value.focus({ preventScroll: true })
  }
})
watch([open, pending], async ([visible], [wasVisible]) => {
  if (!visible) return
  await nextTick()
  if (!open.value || !panel.value || (wasVisible && document.activeElement !== panel.value)) return
  const target = panel.value.querySelector<HTMLElement>('select:enabled, [role="alert"] button, [role="alert"] a') ?? panel.value
  target.focus({ preventScroll: true })
})
function pickKey(event: Event) {
  keyId.value = Number((event.target as HTMLSelectElement).value)
}
const resetLabel = computed(() => {
  const entry = current.value
  if (!entry || (entry.issue !== '5h' && entry.issue !== '1d' && entry.issue !== '7d')) return ''
  const reset = entry.key[`reset_${entry.issue}_at`]
  if (!reset || !Number.isFinite(Date.parse(reset))) return ''
  return new Intl.DateTimeFormat(locale.value, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(reset))
})
</script>

<style scoped>
.quick-connect { position: relative; justify-self: end; min-width: 0; }
.connect-launch {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  position: relative;
  isolation: isolate;
  gap: 9px;
  padding: 0 20px;
  min-height: 42px;
  font: 550 14px/1.4 var(--po-sans);
  color: var(--console-on-accent);
  background: var(--console-accent);
  border: 0;
  border-radius: 10px;
  box-shadow: inset 0 1px 0 #ffffff25;
  cursor: pointer;
  white-space: nowrap;
}
.connect-launch::before {
  content: '';
  pointer-events: none;
  position: absolute;
  inset: -1px;
  padding: 2px;
  background: linear-gradient(112deg, #5194ff, #abe7ff 27%, #ba97f6 48%, #ee9db4 72%, #f2c979);
  border-radius: inherit;
  mask: linear-gradient(black 0 0) content-box, linear-gradient(black 0 0);
  mask-composite: exclude;
  opacity: 0;
}
.connect-launch:focus-visible::before, .connect-launch[aria-expanded='true']::before { opacity: 1; }
@media (hover: hover) and (pointer: fine) { .connect-launch:hover::before { opacity: 1; } }
.connect-strip {
  position: absolute;
  inset: calc(100% + 10px) 0 auto auto;
  z-index: 1;
  width: min(370px, 100cqi);
  max-height: min(70dvh, 480px);
  overflow: auto;
  display: grid;
  gap: 12px;
  min-width: 0;
  padding: 16px;
  background: var(--surface-1);
  color: var(--foreground);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: var(--elevation-1), 0 14px 46px #0003;
  transform-origin: top right;
  font: 500 14px/1.5 var(--po-sans);
}
.connect-strip header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.close-connect { display: grid; place-items: center; min-width: 34px; min-height: 34px; color: var(--secondary-foreground); border-radius: 7px; }
.close-connect:hover { background: var(--hover-wash); }
.quick-connect :is(button, select, a):focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.connect-strip h2 { font: 550 17px/1.35 var(--po-sans); margin: 0; }
.connect-row, .connect-row label { display: grid; gap: 12px; min-width: 0; }
.connect-row label { position: relative; gap: 6px; }
.connect-row .select-arrow { position: absolute; inset-inline-end: 12px; bottom: 13px; pointer-events: none; }
.connect-row label > span { color: var(--secondary-foreground); font-size: 13px; }
.connect-row select {
  flex: 1;
  min-width: 0;
  width: 100%;
  appearance: none;
  cursor: pointer;
  background: var(--surface-1);
  color: inherit;
  text-overflow: ellipsis;
  border: 1px solid var(--border);
  border-radius: 8px;
  min-height: 42px;
  padding: 6px 10px;
  padding-inline-end: 38px;
}
.connect-row .connect-action, .connect-check {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 42px;
  cursor: pointer;
  text-decoration: none;
}
.connect-row .connect-action {
  background: var(--foreground);
  color: var(--background);
  border: 0;
  border-radius: 8px;
  padding: 8px 19px;
  font-weight: 600;
}
.connect-action:disabled { cursor: default; opacity: .6; }
.connect-check, .connect-strip p { margin: 0; color: var(--secondary-foreground); font-size: 13px; }
.connect-check { justify-self: start; min-height: 32px; }
.connect-strip p :is(a, button), .connect-check:hover { text-decoration: underline; text-underline-offset: 3px; }
.connect-strip .connect-warning { color: color-mix(in srgb, var(--warning) 65%, var(--foreground)); }
@container overview (max-width: 790px) {
  .connect-launch { padding-inline: 15px; font-size: 13px; min-height: 40px; }
  .connect-row select { flex: none; font-size: 16px; }
  .connect-row .connect-action, .connect-row select, .connect-check { min-height: 44px; }
  .connect-row .select-arrow { bottom: 14px; }
}
@container overview (max-width: 340px) {
  .connect-launch { font-size: 12px; padding-inline: 12px; }
}
@media (prefers-reduced-motion: no-preference) {
  [data-motion='true'] .connect-strip { animation: connect-drop 200ms var(--po-motion); }
  [data-motion='true'] :is(.connect-launch, .connect-action), [data-motion='true'] .connect-launch::before { transition: transform 160ms var(--po-motion), opacity 160ms ease-out; }
  [data-motion='true'] :is(.connect-launch, .connect-action):active:not(:disabled) { transform: scale(.98); }
}
@keyframes connect-drop { from { opacity: 0; transform: translateY(-5px) scale(.98); } }
</style>

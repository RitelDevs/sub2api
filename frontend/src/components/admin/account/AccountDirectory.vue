<template>
  <div class="account-directory" :data-inspecting="inspecting || undefined">
    <section :aria-label="t('admin.accounts.directory.label')" class="directory-list">
      <div class="directory-columns" aria-hidden="true">
        <span>{{ t('admin.accounts.columns.name') }}</span>
        <span class="row-groups">{{ t('admin.accounts.columns.groups') }}</span>
        <span>{{ t('admin.accounts.columns.schedulable') }}</span>
      </div>
      <DocumentRows as="ul" :items="rows" item-key="id" :estimate-height="64">
        <template #default="{ item }">
          <button type="button" class="directory-row" :aria-pressed="activeId === item.id" :aria-controls="detailId" @click="inspect(item.id, $event)">
            <span class="row-identity"><strong>{{ item.name }}</strong><small>{{ item.platform }} <span aria-hidden="true">·</span> <code>#{{ item.id }}</code></small></span>
            <span class="row-groups">{{ item.groups }}</span>
            <span class="row-state" :data-on="item.schedulable"><i aria-hidden="true" />{{ t(item.schedulable ? 'common.enabled' : 'common.disabled') }}</span>
            <Icon name="chevronRight" size="xs" class="row-arrow" aria-hidden="true" />
          </button>
        </template>
      </DocumentRows>
    </section>
    <aside v-if="current" :id="detailId" class="account-inspector" :aria-labelledby="`${detailId}-title`">
      <div class="inspector-heading">
        <Icon name="server" size="lg" aria-hidden="true" />
        <code>{{ current.platform }} / #{{ current.id }}</code>
      </div>
      <h2 ref="detailHeading" :id="`${detailId}-title`" tabindex="-1">{{ current.name }}</h2>
      <dl>
        <div><dt>{{ t('admin.accounts.columns.status') }}</dt><dd><slot name="status" /></dd></div>
        <div><dt>{{ t('admin.accounts.columns.groups') }}</dt><dd>{{ current.groups }}</dd></div>
        <div><dt>{{ t('admin.accounts.columns.capacity') }}</dt><dd><slot name="capacity" /></dd></div>
        <div><dt>{{ t('admin.accounts.columns.priority') }}</dt><dd>{{ current.priority }}</dd></div>
      </dl>
      <div class="inspector-actions">
        <button type="button" class="console-control" @click="emit('stats', current.id)"><Icon name="chart" size="sm" aria-hidden="true" />{{ t('admin.accounts.viewStats') }}</button>
        <button type="button" class="inspector-edit" @click="emit('edit', current.id)">{{ t('admin.accounts.editAccount') }}<Icon name="arrowRight" size="sm" aria-hidden="true" /></button>
      </div>
      <button v-if="lastTrigger" type="button" class="return-to-directory" @click="returnToRow">{{ t('admin.accounts.directory.back') }}</button>
    </aside>
  </div>
</template>

<script lang="ts">
export interface AccountDirectoryRow {
  id: number
  name: string
  platform: string
  groups: string
  schedulable: boolean
  priority: number
}
</script>

<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import DocumentRows from '@/components/common/DocumentRows.vue'
import Icon from '@/components/icons/Icon.vue'

const props = defineProps<{ rows: AccountDirectoryRow[]; activeId?: number }>()
const emit = defineEmits<{ inspect: [id: number]; stats: [id: number]; edit: [id: number] }>()
const { t } = useI18n()
const current = computed(() => props.rows.find(row => row.id === props.activeId))
const detailId = `account-directory-${useId()}`
const detailHeading = ref<HTMLElement | null>(null)
const inspecting = ref(false)
const lastTrigger = ref<HTMLButtonElement | null>(null)

async function inspect(id: number, event: Event) {
  lastTrigger.value = event.currentTarget as HTMLButtonElement
  inspecting.value = true
  emit('inspect', id)
  await nextTick()
  detailHeading.value?.focus({ preventScroll: true })
  if (window.matchMedia('(max-width: 820px)').matches) detailHeading.value?.scrollIntoView({ block: 'center' })
}

async function returnToRow() {
  inspecting.value = false
  await nextTick()
  const list = document.getElementById(detailId)?.closest('.account-directory')
  const trigger = lastTrigger.value?.isConnected ? lastTrigger.value : list?.querySelector<HTMLButtonElement>('.directory-row[aria-pressed="true"]')
  trigger?.focus()
}
</script>

<style scoped>
.account-directory { container: account-directory / inline-size; display: grid; grid-template-columns: minmax(0, 1.8fr) minmax(280px, 1fr); align-items: start; gap: var(--console-gap); }
.directory-list { min-width: 0; }
.directory-list ul { list-style: none; margin: 0; padding: 0; }
.directory-row, .directory-columns { display: grid; align-items: center; grid-template-columns: minmax(9rem, 1.5fr) minmax(0, 1fr) minmax(4rem, auto) 14px; gap: 12px; }
.directory-columns { min-height: 40px; padding-inline: 15px; border-bottom: 1px solid var(--console-line); font-size: .76rem; color: var(--console-muted); }
.directory-row { width: 100%; min-height: 68px; padding: 9px 15px; background: transparent; border: 0; border-bottom: 1px solid var(--console-line); color: var(--console-text); text-align: start; font: inherit; cursor: pointer; }
.directory-row[aria-pressed='true'] { background: var(--console-selected); }
.row-identity { display: grid; gap: 3px; min-width: 0; }
.row-identity strong { font-size: .96rem; font-weight: 580; overflow-wrap: anywhere; }
.row-identity small, .row-groups { font-size: .78rem; color: var(--console-muted); overflow-wrap: anywhere; }
.row-identity code, .inspector-heading code { font-family: var(--ritel-mono); font-size: .76rem; }
.row-state { display: inline-flex; gap: 7px; align-items: center; color: var(--console-muted); font-size: .8rem; }
.row-state i { flex: none; width: 6px; height: 6px; border-radius: 50%; border: 1px solid currentColor; }
.row-state[data-on=true] i { background: var(--console-success); border-color: var(--console-success); }
.row-arrow { color: var(--console-muted); }
.account-inspector { min-width: 0; border: 1px solid var(--console-line); background: var(--console-panel-solid); padding: clamp(18px, 2.2vw, 30px); border-radius: var(--console-radius); }
.inspector-heading, .inspector-actions { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 7px 12px; }
.inspector-heading { color: var(--console-muted); }
.account-inspector h2 { margin: 18px 0; font: 500 clamp(25px, 2.4vw, 36px)/1.18 var(--ritel-display, Georgia, serif); overflow-wrap: anywhere; }
.account-inspector dl { margin: 0; }
.account-inspector dl > div { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding-block: 10px; border-top: 1px solid var(--console-line); font-size: .85rem; }
.account-inspector dt { flex: none; color: var(--console-muted); }
.account-inspector dd { margin: 0; min-width: 0; text-align: end; overflow-wrap: anywhere; }
.inspector-actions { margin-top: 18px; }
.inspector-edit, .return-to-directory { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 42px; border: 0; background: transparent; color: var(--console-accent-ink); font: inherit; font-size: .84rem; cursor: pointer; }
.return-to-directory { display: none; margin: 8px auto 0; text-decoration: underline; text-underline-offset: .25em; }
@media (hover:hover) { .directory-row:not([aria-pressed='true']):hover { background: var(--console-panel-solid); } .inspector-edit:hover { text-decoration: underline; text-underline-offset: .25em; } }
@media (max-width: 820px) {
  .account-directory { grid-template-columns: minmax(0, 1fr); }
  .account-directory:not([data-inspecting]) .account-inspector, .account-directory[data-inspecting] .directory-list { display: none; }
  .return-to-directory { display: flex; }
}
@container account-directory (max-width: 560px) { .directory-row, .directory-columns { grid-template-columns: minmax(0, 1fr) auto 12px; padding-inline: 8px; gap: 8px; } .row-groups { display: none; } }
</style>

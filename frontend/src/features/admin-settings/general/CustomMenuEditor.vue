<script setup lang="ts">
import { nextTick, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHeading from '@/components/common/AppHeading.vue'
import ImageUpload from '@/components/common/ImageUpload.vue'
import NewFeatureBadge from '@/components/common/NewFeatureBadge.vue'
import StatusBadge from '@/components/common/StatusBadge.vue'
import { NEW_FEATURE_NOTICES } from '@/constants/newFeatureNotices'
import { useAuthStore } from '@/stores'
import type { CustomMenuItem } from '@/types'
import { getCustomMenuLabel } from '@/utils/customMenu'
import DraftRows from './DraftRows.vue'

const items = defineModel<CustomMenuItem[]>({ required: true })
const authStore = useAuthStore()
const { t, locale } = useI18n()
const fieldLabelScope = useId()
const names = [
  { field: 'label_zh', id: 120, label: 'nameZh', testId: 'custom-menu-label-zh' },
  { field: 'label_en', id: 121, label: 'nameEn', testId: 'custom-menu-label-en' },
  { field: 'label', id: 122, label: 'fallbackName', testId: 'custom-menu-label-fallback' },
] as const

function addMenuItem() {
  items.value.push({
    id: '', label: '', label_zh: '', label_en: '', icon_svg: '', url: '',
    visibility: 'user', sort_order: items.value.length,
  })
}

function reindex() {
  items.value.forEach((item, index) => { item.sort_order = index })
}

function removeMenuItem(index: number) {
  items.value.splice(index, 1)
  reindex()
}

async function moveMenuItem(index: number, direction: -1 | 1, event: MouseEvent) {
  const target = index + direction
  const list = items.value
  if (target < 0 || target >= list.length) return
  const button = event.currentTarget as HTMLButtonElement
  const [item] = list.splice(index, 1)
  list.splice(target, 0, item)
  reindex()
  await nextTick()
  // Browsers may drop focus when moving the open details element.
  if (button.disabled) button.closest('details')?.querySelector('summary')?.focus()
  else button.focus()
}
</script>

<template>
  <section class="open-settings-section" aria-labelledby="settings-section-custom-menu">
    <header>
      <div class="flex flex-wrap items-center gap-2">
        <AppHeading id="settings-section-custom-menu" variant="section" as="h2" tabindex="-1">
          {{ t('admin.settings.customMenu.title') }}
        </AppHeading>
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.oauthApplications" :user-id="authStore.user?.id" />
        <NewFeatureBadge :notice-id="NEW_FEATURE_NOTICES.sidebarVisibility" :user-id="authStore.user?.id" />
      </div>
      <p class="input-hint">{{ t('admin.settings.customMenu.description') }}</p>
    </header>
    <DraftRows
      class="settings-section-fields"
      :items="items"
      :add-label="t('admin.settings.customMenu.add')"
      add-test-id="custom-menu-add"
      :remove-label="t('admin.settings.customMenu.remove')"
      @add="addMenuItem"
      @remove="removeMenuItem"
    >
      <template #summary="{ item, index }">
        <span class="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <span class="min-w-0 flex-1 basis-40 [overflow-wrap:anywhere]">
            <span class="block font-medium">{{ getCustomMenuLabel(item, locale) || t('admin.settings.customMenu.itemLabel', { n: index + 1 }) }}</span>
            <span v-if="item.url" class="block text-sm text-ink-muted">{{ item.url }}</span>
          </span>
          <StatusBadge
            :status="item.visibility"
            :label="t(item.visibility === 'admin' ? 'admin.settings.customMenu.visibilityAdmin' : 'admin.settings.customMenu.visibilityUser')"
            :tone="item.visibility === 'admin' ? 'violet' : 'neutral'"
          />
        </span>
      </template>
      <template #default="{ item, index }">
        <div class="grid gap-4 lg:grid-cols-2">
          <label v-for="name in names" :key="name.field" class="min-w-0">
            <span :id="`field-${fieldLabelScope}-${name.id}-${index}`" class="input-label">{{ t(`admin.settings.customMenu.${name.label}`) }}</span>
            <input
              v-model="item[name.field]" type="text" class="input" maxlength="50"
              :aria-labelledby="`field-${fieldLabelScope}-${name.id}-${index}`"
              :placeholder="t(`admin.settings.customMenu.${name.label}Placeholder`)"
              :data-testid="name.testId"
            />
          </label>
          <label class="min-w-0">
            <span :id="`field-${fieldLabelScope}-123-${index}`" class="input-label">{{ t('admin.settings.customMenu.visibility') }}</span>
            <select v-model="item.visibility" class="input" :aria-labelledby="`field-${fieldLabelScope}-123-${index}`">
              <option value="user">{{ t('admin.settings.customMenu.visibilityUser') }}</option>
              <option value="admin">{{ t('admin.settings.customMenu.visibilityAdmin') }}</option>
            </select>
          </label>
        </div>
        <div class="grid gap-2 xl:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
          <select
            class="input" :aria-label="t('admin.settings.customMenu.url')"
            :value="item.url?.startsWith('oauth:') ? 'oauth' : 'url'"
            @change="item.url = ($event.target as HTMLSelectElement).value === 'oauth' ? 'oauth:' : ''"
          >
            <option value="url">{{ t('admin.settings.customMenu.url') }}</option>
            <option value="oauth">{{ t('apps.title') }} · Client ID</option>
          </select>
          <input
            v-if="item.url?.startsWith('oauth:')"
            class="input min-w-0 font-mono text-sm" aria-label="Client ID" placeholder="Client ID"
            :value="item.url.slice(6)" spellcheck="false"
            @input="item.url = 'oauth:' + ($event.target as HTMLInputElement).value.trim()"
          />
          <input
            v-else v-model="item.url" type="url" class="input min-w-0 font-mono text-sm"
            :aria-label="t('admin.settings.customMenu.url')" :placeholder="t('admin.settings.customMenu.urlPlaceholder')"
          />
        </div>
        <div class="choice-list">
          <label>
            <input v-model="item.hide_in_sidebar" type="checkbox" data-testid="custom-menu-hide-in-sidebar" />
            {{ t('admin.settings.customMenu.hideInSidebar') }}
          </label>
          <label>
            <input v-model="item.hide_open_button" type="checkbox" data-testid="custom-menu-hide-open-button" />
            {{ t('admin.settings.customMenu.hideOpenButton') }}
          </label>
        </div>
        <fieldset class="min-w-0">
          <legend class="input-label">{{ t('admin.settings.customMenu.iconSvg') }}</legend>
          <ImageUpload
            v-model="item.icon_svg" mode="svg" size="sm"
            class="flex-wrap [&>div:last-child>div]:flex-wrap"
            :upload-label="t('admin.settings.customMenu.uploadSvg')"
            :remove-label="t('admin.settings.customMenu.removeSvg')"
          />
        </fieldset>
      </template>
      <template #actions="{ index }">
        <template v-if="items.length > 1">
          <button
            type="button" class="btn btn-ghost btn-sm" :disabled="index === 0"
            :title="t('admin.settings.customMenu.moveUp')" @click="moveMenuItem(index, -1, $event)"
          >{{ t('admin.settings.customMenu.moveUp') }}</button>
          <button
            type="button" class="btn btn-ghost btn-sm" :disabled="index === items.length - 1"
            :title="t('admin.settings.customMenu.moveDown')" @click="moveMenuItem(index, 1, $event)"
          >{{ t('admin.settings.customMenu.moveDown') }}</button>
        </template>
      </template>
    </DraftRows>
  </section>
</template>

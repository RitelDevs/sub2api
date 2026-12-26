<template>
  <div class="flex min-w-0 flex-wrap items-center gap-1">
    <code class="min-w-0 text-sm [overflow-wrap:anywhere]">{{ proxyAddress(row) }}</code>
    <span class="inline-flex">
      <button type="button" class="btn btn-ghost btn-icon btn-sm p-0" :title="label" :aria-label="label"
        @click.stop="copy(formats[0].value)" @contextmenu.prevent.stop="toggle" @keydown.down.prevent="trigger?.click()">
        <Icon name="copy" size="md" />
      </button>
      <button ref="trigger" type="button" class="btn btn-ghost btn-icon btn-sm p-0" aria-haspopup="menu"
        :aria-label="`${label} · ${t('common.more')}`" :aria-expanded="open" :aria-controls="open ? menuId : undefined"
        @click.stop="toggle" @keydown="onKeydown">
        <Icon name="more" size="md" />
      </button>
    </span>
    <Teleport to="body">
      <div v-if="open" :id="menuId" ref="panel" role="menu" :aria-label="label" class="dropdown overflow-y-auto overscroll-contain"
        :style="position" @keydown="onKeydown">
        <button v-for="(format, index) in formats" :key="index" type="button" role="menuitem" class="dropdown-item"
          :tabindex="index === activeIndex ? 0 : -1" @focus="activeIndex = index" @click.stop="copy(format.value)">
          <code class="min-w-0 whitespace-normal text-sm [overflow-wrap:anywhere]">{{ format.label }}</code>
        </button>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useFloatingMenu } from '@/composables/useFloatingMenu'
import type { Proxy } from '@/types'
import { proxyAddress, proxyCopyFormats } from './proxyUrl'

const props = defineProps<{ row: Proxy }>()
const { t } = useI18n()
const label = computed(() => t('admin.proxies.copyProxyUrl'))
const formats = computed(() => proxyCopyFormats(props.row))
const menuId = useId()
const { copyToClipboard } = useClipboard()
const { trigger, panel, open, position, activeIndex, toggle, onKeydown, closeAndFocus } = useFloatingMenu({
  width: 320, height: panel => panel?.scrollHeight || 180, teleported: true, selectedIndex: () => 0,
})
function copy(value: string) {
  if (open.value) closeAndFocus()
  void copyToClipboard(value, t('admin.proxies.urlCopied'))
}
</script>

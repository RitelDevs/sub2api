<template>
  <nav ref="strip" class="qq-nav" :aria-label="t('qqbot.title')">
    <RouterLink v-for="item in items" :key="item.path" :to="`/admin/qqbot/${item.path}`" class="btn btn-ghost">
      {{ t(item.label) }}
    </RouterLink>
    <RouterLink to="/admin/orders/coupons" class="btn btn-ghost">{{ t('coupon.adminTitle') }}<Icon name="arrowRight" size="sm" /></RouterLink>
  </nav>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'

const { t } = useI18n()
const strip = ref<HTMLElement>()
const items = [
  { path: 'overview', label: 'qqbot.workspace.overview' },
  { path: 'setup', label: 'qqbot.simple.setup' },
  { path: 'groups', label: 'qqbot.workspace.groups' },
  { path: 'config', label: 'qqbot.basicConfig' },
  { path: 'activities', label: 'qqbot.activitiesTitle' },
  { path: 'bindings', label: 'qqbot.workspace.members' },
  { path: 'records', label: 'qqbot.workspace.records' },
]

const route = useRoute()
function revealPage() {
  const nav = strip.value
  const current = nav?.querySelector<HTMLElement>('[aria-current="page"]')
  if (nav && current) nav.scrollLeft = current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2
}
onMounted(revealPage)
watch(() => route.path, revealPage, { flush: 'post' })
</script>

<style scoped>
.qq-nav { position: relative; display: flex; gap: 4px; width: fit-content; max-width: 100%; margin-bottom: var(--ritel-gap); overflow-x: auto; scrollbar-width: thin; }
.qq-nav > a { flex-shrink: 0; min-height: 44px; padding-inline: 16px; color: var(--ritel-text-muted); }
.qq-nav > a[aria-current] { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
</style>

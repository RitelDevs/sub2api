<script setup lang="ts">
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import BrandShape from '@/components/brand/BrandShape.vue'
import { markFor } from '@/brand/shapes'

/** 用户在所有后台列表里的统一写法：形状头像、名字、邮箱。 */
const props = withDefaults(defineProps<{ name?: string | null; email?: string | null; meta?: string; size?: number; to?: RouteLocationRaw }>(), { size: 40 })
const title = computed(() => props.name?.trim() || props.email || props.meta || '-')
const subtitle = computed(() => [title.value === props.email ? '' : props.email, title.value === props.meta ? '' : props.meta].filter(Boolean).join(' · '))
const mark = computed(() => markFor(props.email || title.value))
</script>

<template>
  <span class="person-cell flex min-w-0 items-center gap-3">
    <BrandShape v-bind="mark" :size="size" class="shrink-0" aria-hidden="true"><span class="text-sm font-bold">{{ title.charAt(0).toUpperCase() }}</span></BrandShape>
    <span class="min-w-0">
      <span class="flex flex-wrap items-center gap-x-2 gap-y-1"><router-link v-if="to" :to="to" class="min-w-0 font-semibold underline-offset-4 [overflow-wrap:anywhere] hover:underline">{{ title }}</router-link><span v-else class="min-w-0 font-semibold [overflow-wrap:anywhere]">{{ title }}</span><slot name="badge" /></span>
      <span v-if="subtitle" class="block truncate text-sm text-ink-muted" :title="subtitle">{{ subtitle }}</span>
    </span>
  </span>
</template>

<style>
/* 手机上表格折成卡片，用户本身就是卡片标题，不再写「用户」二字。 */
.table-record [data-field]:has(> * > .person-cell) > span:first-child { display: none; }
.table-record [data-field] > :has(> .person-cell) { text-align: left; }
</style>

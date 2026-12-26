<script lang="ts">
export type HeadingVariant = 'page' | 'section' | 'subsection' | 'minor' | 'dialog' | 'auth' | 'hero' | 'empty' | 'metric' | 'subtle'
export type HeadingTag = 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'
</script>

<script setup lang="ts">
import { Fragment, Text, computed, h, useSlots, type VNode } from 'vue'
import { splitTextRuns } from '@/brand/text'

const props = withDefaults(defineProps<{ variant?: HeadingVariant; as?: HeadingTag }>(), { variant: 'section' })
const slots = useSlots()
const tag = computed<HeadingTag>(() => props.as ?? (['page', 'auth', 'hero'].includes(props.variant) ? 'h1' : props.variant === 'minor' ? 'h4' : props.variant === 'subsection' ? 'h3' : 'h2'))

// 只拆直接写在标题里的文字；嵌套的组件和标签原样保留。
function brandRuns(nodes: VNode[]): VNode[] {
  return nodes.flatMap((node): VNode[] => {
    if (node.type === Fragment && Array.isArray(node.children)) return [h(Fragment, { key: node.key ?? undefined }, brandRuns(node.children as VNode[]))]
    if (node.type !== Text || typeof node.children !== 'string') return [node]
    const runs = splitTextRuns(node.children)
    if (!runs.some(run => run.latin)) return [node]
    return runs.map(run => run.latin ? h('span', { class: 'latin' }, run.text) : h(Text, run.text))
  })
}
const Runs = () => brandRuns(slots.default?.() ?? [])
</script>

<template>
  <component :is="tag" class="ritel-type" :data-type-role="variant"><Runs /></component>
</template>

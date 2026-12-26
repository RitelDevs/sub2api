<template>
  <div ref="root" class="account-form">
    <nav v-if="sections.length > 1" class="account-form-nav" :aria-label="t('admin.accounts.formSections.label')">
      <button
        v-for="section in sections"
        :key="section.id"
        type="button"
        :aria-current="section.id === current ? 'true' : undefined"
        @click="go(section.id)"
      >{{ section.title }}</button>
    </nav>
    <div class="account-form-sections"><slot /></div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

// 账号表单按平台和类型显示不同的字段，所以目录直接读当前画出来的分区，空分区不列。
const { t, locale } = useI18n()
const root = ref<HTMLElement | null>(null)
const sections = ref<{ id: string; title: string }[]>([])
const current = ref('')
const nodes = () => [...(root.value?.querySelectorAll<HTMLElement>('[data-form-section]') ?? [])].filter(node => node.querySelector('.form-rows')?.childElementCount)

function sync() {
  const next = nodes().map(node => ({ id: node.dataset.formSection!, title: node.querySelector('h3')?.textContent?.trim() ?? '' }))
  if (JSON.stringify(next) !== JSON.stringify(sections.value)) sections.value = next
  track()
}
function track() {
  const list = nodes()
  const scroller = root.value?.closest('.modal-body')
  if (!list.length || !scroller) return
  const line = scroller.getBoundingClientRect().top + 96
  const atEnd = scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
  const active = atEnd ? list[list.length - 1]! : list.filter(node => node.getBoundingClientRect().top <= line).pop() ?? list[0]!
  current.value = active.dataset.formSection!
}
function go(id: string) {
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  nodes().find(node => node.dataset.formSection === id)?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
}

// Navigation titles come from rendered headings. Keep them in sync with locale and conditional sections.
watch(() => locale?.value, sync, { flush: 'post' })
watch(current, () => {
  const tab = root.value?.querySelector<HTMLElement>('.account-form-nav [aria-current]')
  const nav = tab?.parentElement
  if (!tab || !nav || nav.scrollWidth <= nav.clientWidth) return
  const bounds = nav.getBoundingClientRect()
  const target = tab.getBoundingClientRect()
  if (target.left < bounds.left) nav.scrollLeft += target.left - bounds.left - 8
  else if (target.right > bounds.right) nav.scrollLeft += target.right - bounds.right + 8
}, { flush: 'post' })

let observer: MutationObserver | undefined
let scroller: Element | null | undefined
onMounted(() => {
  sync()
  observer = new MutationObserver(changes => {
    if (changes.some(change => (change.target as Element).matches('.form-rows, .account-form-sections'))) sync()
  })
  const container = root.value?.querySelector('.account-form-sections')
  if (container) observer.observe(container, { childList: true, subtree: true })
  scroller = root.value?.closest('.modal-body')
  scroller?.addEventListener('scroll', track, { passive: true })
})
onBeforeUnmount(() => { observer?.disconnect(); scroller?.removeEventListener('scroll', track) })
</script>

<style>
.account-form { display: grid; grid-template-columns: 136px minmax(0, 1fr); align-items: start; gap: 28px; }
.account-form > .account-form-sections:only-child { grid-column: 1 / -1; }
.account-form-nav { position: sticky; top: 0; display: grid; gap: 4px; }
.account-form-nav > button { min-height: 44px; padding: 0 16px; border-radius: 22px; color: var(--ritel-muted); font-weight: 600; text-align: left; white-space: nowrap; transition: background-color var(--ritel-duration-fx), color var(--ritel-duration-fx); }
.account-form-nav > button:hover { background: var(--ritel-surface-2); color: var(--ritel-fg); }
.account-form-nav > button[aria-current='true'] { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); }
.account-form-sections { display: grid; min-width: 0; gap: 32px; }
.account-form-section { min-width: 0; scroll-margin-top: 4px; }
.account-form-section:not(:has(> .form-rows > *)) { display: none; }
.account-form-section > h3 { margin-bottom: 12px; padding-left: 4px; }

/* 每个字段一行，行间 4px；外面裁一次大圆角，条件字段出现或消失时首尾都不用算。 */
.form-rows { display: grid; min-width: 0; gap: 4px; }
.account-form-section > .form-rows { overflow: clip; border-radius: 26px; }
.form-rows .form-rows { display: contents; }
.account-form-section .form-rows > :not(.form-rows) { min-width: 0; margin: 0; padding: 16px 20px; border: 0; border-radius: 10px; background: var(--ritel-surface-2); }
.account-form-section .input-hint { max-width: 62ch; }

@media (max-width: 767px) {
  .account-form { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .account-form-nav { z-index: 5; top: -8px; display: flex; margin-inline: -22px; padding: 8px 22px; overflow-x: auto; background: var(--ritel-bg); scrollbar-width: none; }
  .account-form-nav::-webkit-scrollbar { display: none; }
  .account-form-section { scroll-margin-top: 64px; }
  .account-form-section .form-rows > :not(.form-rows) { padding: 14px 16px; }
}
</style>

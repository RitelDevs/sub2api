<template>
  <AppLayout :title="menuItem?.label" :show-page-title="!articleHasTitle">
    <p v-if="translationMissing" class="mb-3.5 text-ink-muted" role="status">{{ t(locale.startsWith('en') ? 'consoleExperience.noEnglish' : 'consoleExperience.noTraditional') }}</p>

    <div v-if="loading" class="flex justify-center py-24"><span role="status" :aria-label="t('common.loading')" class="spinner h-8 w-8 animate-spin"></span></div>

    <div v-else-if="!menuItem" class="card"><EmptyState icon="link" shape="cookie9" tone="orange" :title="t('customPage.notFoundTitle')" /></div>

    <AppAuthorization
      v-else-if="menuItem.url?.startsWith('oauth:') && authStore.user"
      :key="`${menuItemId}:${menuItem.url}:${authStore.user.id}`"
      :client="menuItem.url.slice(6)"
    />

    <template v-else-if="isMarkdownMode">
      <div v-if="loadError" class="card" role="alert">
        <EmptyState icon="document" shape="cookie9" tone="orange" :title="loadError === 'missing' ? t('customPage.notFoundTitle') : t('customPage.loadFailed')" :action-text="loadError === 'failed' ? t('common.retry') : undefined" @action="fetchAndRenderMarkdown(markdownSlug)" />
      </div>
      <div v-else class="article-page" :data-toc="tocEntries.length > 0 || undefined">
        <aside v-if="tocEntries.length" class="toc">
          <button type="button" class="btn btn-secondary toc-toggle" :aria-expanded="tocOpen" aria-controls="custom-page-toc" @click="tocOpen = !tocOpen"><Icon name="menu" size="md" />{{ t('customPage.tableOfContents') }}</button>
          <nav id="custom-page-toc" :data-open="tocOpen || undefined" :aria-label="t('customPage.tableOfContents')">
            <a
              v-for="item in tocEntries"
              :key="item.id"
              :href="'#' + item.id"
              class="toc-item"
              :data-level="item.level"
              :aria-current="activeHeadingId === item.id ? 'location' : undefined"
              @click.prevent="scrollToHeading(item.id)"
            >{{ item.text }}</a>
          </nav>
        </aside>
        <article ref="markdownContainer" class="markdown-page-content" v-html="renderedHtml"></article>
      </div>
    </template>

    <div v-else-if="!isValidUrl" class="card"><EmptyState icon="link" shape="cookie9" tone="orange" :title="t('customPage.notConfiguredTitle')" /></div>

    <div v-else ref="embedShell" class="custom-embed-shell">
      <a
        v-if="!menuItem?.hide_open_button"
        ref="openButton"
        :href="embeddedUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="btn btn-secondary btn-sm custom-open-fab"
        :style="openButtonPosition ? { left: `${openButtonPosition.x}px`, top: `${openButtonPosition.y}px`, right: 'auto' } : undefined"
        @pointerdown="startButtonDrag"
        @pointermove="moveButtonDrag"
        @pointerup="endButtonDrag"
        @pointercancel="endButtonDrag"
        @lostpointercapture="endButtonDrag"
        @dragstart.prevent
        @click="handleOpenButtonClick"
      >
        <Icon name="externalLink" size="sm" />{{ t('customPage.openInNewTab') }}
      </a>
      <iframe :src="embeddedUrl" :title="menuItem.label" referrerpolicy="no-referrer" class="custom-embed-frame" allowfullscreen></iframe>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { consoleFetch, consoleAuthHeaders } from '@/utils/centralAccount'
import EmptyState from '@/components/common/EmptyState.vue'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useResizeObserver } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores'
import { useAuthStore } from '@/stores/auth'
import { useAdminSettingsStore } from '@/stores/adminSettings'
import AppLayout from '@/components/layout/AppLayout.vue'
import AppAuthorization from '@/features/appOAuth/AppAuthorization.vue'
import Icon from '@/components/icons/Icon.vue'
import { buildApiUrl } from '@/api/client'
import { buildEmbeddedUrl, detectTheme } from '@/utils/embedded-url'
import { marked } from 'marked'
import DOMPurify from 'dompurify'

interface TocItem {
  id: string
  text: string
  level: number
}

const { t, locale } = useI18n()
const route = useRoute()
const appStore = useAppStore()
const authStore = useAuthStore()
const adminSettingsStore = useAdminSettingsStore()

const loading = ref(false)
const pageTheme = ref<'light' | 'dark'>('light')
const renderedHtml = ref('')
const markdownContainer = ref<HTMLElement | null>(null)
const tocItems = ref<TocItem[]>([])
const tocOpen = ref(false)
const loadError = ref<'missing' | 'failed' | ''>('')
const activeHeadingId = ref('')
let themeObserver: MutationObserver | null = null
let markdownRequestVersion = 0
const translationMissing = ref(false)

const embedShell = ref<HTMLElement | null>(null)
const openButton = ref<HTMLAnchorElement | null>(null)
const openButtonPosition = ref<{ x: number; y: number } | null>(null)
let buttonDrag: { pointerId: number; startX: number; startY: number; x: number; y: number } | null = null
let suppressButtonClick = false

function setOpenButtonPosition(x: number, y: number) {
  const shell = embedShell.value
  const button = openButton.value
  if (!shell || !button) return
  openButtonPosition.value = {
    x: Math.max(0, Math.min(x, shell.clientWidth - button.offsetWidth)),
    y: Math.max(0, Math.min(y, shell.clientHeight - button.offsetHeight)),
  }
}

function startButtonDrag(event: PointerEvent) {
  if (event.button !== 0 || !event.isPrimary || !openButton.value) return
  const button = openButton.value
  suppressButtonClick = false
  buttonDrag = {
    pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
    x: button.offsetLeft, y: button.offsetTop,
  }
  // Capture keeps receiving moves when the pointer crosses the embedded iframe.
  button.setPointerCapture(event.pointerId)
}

function moveButtonDrag(event: PointerEvent) {
  if (!buttonDrag || event.pointerId !== buttonDrag.pointerId) return
  const dx = event.clientX - buttonDrag.startX
  const dy = event.clientY - buttonDrag.startY
  if (!suppressButtonClick && Math.hypot(dx, dy) < 4) return
  suppressButtonClick = true
  setOpenButtonPosition(buttonDrag.x + dx, buttonDrag.y + dy)
  event.preventDefault()
}

function endButtonDrag(event: PointerEvent) {
  if (!buttonDrag || event.pointerId !== buttonDrag.pointerId) return
  buttonDrag = null
  if (openButton.value?.hasPointerCapture(event.pointerId)) {
    openButton.value.releasePointerCapture(event.pointerId)
  }
}

function handleOpenButtonClick(event: MouseEvent) {
  if (suppressButtonClick && event.detail !== 0) event.preventDefault()
  suppressButtonClick = false
}

useResizeObserver([embedShell, openButton], () => {
  if (openButtonPosition.value) {
    setOpenButtonPosition(openButtonPosition.value.x, openButtonPosition.value.y)
  }
})

const menuItemId = computed(() => route.params.id as string)

const menuItem = computed(() => {
  const id = menuItemId.value
  const publicItems = appStore.cachedPublicSettings?.custom_menu_items ?? []
  const found = publicItems.find((item) => item.id === id) ?? null
  if (found) return found
  if (authStore.isAdmin) {
    return adminSettingsStore.customMenuItems.find((item) => item.id === id) ?? null
  }
  return null
})

const markdownSlug = computed(() => {
  const item = menuItem.value
  if (!item) return ''
  if (item.page_slug) return item.page_slug
  if (item.url?.startsWith('md:')) return item.url.slice(3)
  return ''
})

// The article's own first heading is the page title when it has one.
const articleHasTitle = computed(() => isMarkdownMode.value && !loading.value && tocItems.value[0]?.level === 1)
const tocEntries = computed(() => tocItems.value.filter((item) => item.level <= 3))
const isMarkdownMode = computed(() => !!markdownSlug.value)

const embeddedUrl = computed(() => {
  if (!menuItem.value || isMarkdownMode.value || menuItem.value.url?.startsWith('oauth:')) return ''
  return buildEmbeddedUrl(
    menuItem.value.url,
    authStore.user?.id,
    pageTheme.value,
    locale.value,
  )
})

const isValidUrl = computed(() => {
  if (isMarkdownMode.value) return false
  const url = embeddedUrl.value
  return url.startsWith('http://') || url.startsWith('https://')
})

function generateHeadingId(text: string, index: number): string {
  const base = text
    .toLowerCase()
    .replace(/[^\w一-鿿]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base ? `${base}-${index}` : `heading-${index}`
}

function isRelativeMarkdownAsset(src: string): boolean {
  const trimmed = src.trim()
  if (!trimmed || /^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith('//') || trimmed.startsWith('/')) {
    return false
  }
  const [pathPart] = trimmed.split(/([?#].*)/, 2)
  return pathPart
    .split('/')
    .filter((part) => part && part !== '.')
    .every((part) => part !== '..' && !part.includes('\\'))
}

function buildPageImageUrl(slug: string, src: string): string {
  const trimmed = src.trim()
  const [pathPart, suffix = ''] = trimmed.split(/([?#].*)/, 2)
  const encodedPath = pathPart
    .split('/')
    .filter((part) => part && part !== '.')
    .map((part) => encodeURIComponent(part))
    .join('/')
  return buildApiUrl(`/pages/${encodeURIComponent(slug)}/images/${encodedPath}${suffix}`)
}

async function fetchAndRenderMarkdown(slug: string) {
  const version = ++markdownRequestVersion
  loading.value = true
  tocItems.value = []
  activeHeadingId.value = ''
  tocOpen.value = false
  loadError.value = ''
  try {
    translationMissing.value = false
    const fetchPage = (pageSlug: string) => consoleFetch(buildApiUrl(`/pages/${encodeURIComponent(pageSlug)}`), { headers: consoleAuthHeaders() })
    // Translated chapters may be published alongside the original slug.
    let resp = await fetchPage(locale.value === 'zh' ? slug : `${slug}.${locale.value}`)
    if (version !== markdownRequestVersion) return
    if ((resp.status === 404 || resp.status === 403) && locale.value !== 'zh') {
      translationMissing.value = true
      resp = await fetchPage(slug)
    }
    if (version !== markdownRequestVersion) return
    if (!resp.ok) {
      renderedHtml.value = ''
      loadError.value = resp.status === 404 || resp.status === 403 ? 'missing' : 'failed'
      return
    }
    let raw = await resp.text()
    if (version !== markdownRequestVersion) return

    raw = raw.replace(
      /!\[([^\]]*)\]\(([^)]+)\)/g,
      (match, alt, src) => isRelativeMarkdownAsset(src) ? `![${alt}](${buildPageImageUrl(slug, src)})` : match
    )

    const html = marked.parse(raw, { async: false, gfm: true, breaks: true })
    const sanitized = DOMPurify.sanitize(html, {
      ADD_TAGS: ['iframe'],
      ADD_ATTR: ['allowfullscreen', 'frameborder', 'src'],
    })

    // Inject IDs into headings and build TOC
    const toc: TocItem[] = []
    let headingIndex = 0
    const withIds = sanitized.replace(
      /<(h[1-4])[^>]*>(.*?)<\/h[1-4]>/gi,
      (_, tag: string, content: string) => {
        const level = parseInt(tag[1])
        const text = content.replace(/<[^>]+>/g, '').trim()
        const id = generateHeadingId(text, headingIndex++)
        toc.push({ id, text, level })
        return `<${tag} id="${id}">${content}</${tag}>`
      }
    )

    renderedHtml.value = withIds
    tocItems.value = toc
  } catch {
    if (version === markdownRequestVersion) {
      renderedHtml.value = ''
      loadError.value = 'failed'
    }
  } finally {
    if (version === markdownRequestVersion) {
      loading.value = false
      await nextTick()
      await nextTick()
      if (version === markdownRequestVersion) injectCopyButtons()
    }
  }
}

async function scrollToHeading(id: string) {
  const container = markdownContainer.value
  if (!container) return
  const el = container.querySelector(`#${CSS.escape(id)}`)
  if (el) {
    tocOpen.value = false
    await nextTick()
    el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' })
    activeHeadingId.value = id
  }
}

let scrollRafId = 0
function onPageScroll() {
  if (scrollRafId) return
  scrollRafId = requestAnimationFrame(() => {
    scrollRafId = 0
    const container = markdownContainer.value
    if (!container || tocItems.value.length === 0) return

    let current = ''

    for (const item of tocItems.value) {
      const el = container.querySelector(`#${CSS.escape(item.id)}`) as HTMLElement | null
      if (el) {
        if (el.getBoundingClientRect().top <= 120) {
          current = item.id
        }
      }
    }
    activeHeadingId.value = current
  })
}

function injectCopyButtons() {
  const container = markdownContainer.value
  if (!container) return

  container.querySelectorAll('pre').forEach((pre) => {
    if (pre.querySelector('.copy-btn')) return
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'copy-btn'
    btn.textContent = t('customPage.copyCode')
    btn.addEventListener('click', async () => {
      const code = pre.querySelector('code')?.textContent ?? pre.textContent ?? ''
      try {
        await navigator.clipboard.writeText(code)
        btn.textContent = t('customPage.copiedCode')
        setTimeout(() => { btn.textContent = t('customPage.copyCode') }, 2000)
      } catch {
        btn.textContent = t('customPage.copyCodeFailed')
        setTimeout(() => { btn.textContent = t('customPage.copyCode') }, 2000)
      }
    })
    pre.style.position = 'relative'
    pre.appendChild(btn)
  })
}

watch([markdownSlug, () => locale.value], ([slug]) => {
  if (slug) {
    fetchAndRenderMarkdown(slug)
  } else {
    markdownRequestVersion++
    translationMissing.value = false
    loading.value = false
    renderedHtml.value = ''
    tocItems.value = []
    loadError.value = ''
  }
}, { immediate: true })

onMounted(async () => {
  window.addEventListener('scroll', onPageScroll, { passive: true })
  pageTheme.value = detectTheme()

  if (typeof document !== 'undefined') {
    themeObserver = new MutationObserver(() => {
      pageTheme.value = detectTheme()
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    })
  }

  if (appStore.publicSettingsLoaded) return
  loading.value = true
  try {
    await appStore.fetchPublicSettings()
  } finally {
    loading.value = false
  }
})

onUnmounted(() => {
  window.removeEventListener('scroll', onPageScroll)
  if (scrollRafId) cancelAnimationFrame(scrollRafId)
  markdownRequestVersion++
  if (themeObserver) {
    themeObserver.disconnect()
    themeObserver = null
  }
})
</script>

<style scoped>
.custom-embed-shell { position: relative; height: calc(100dvh - 124px); min-height: 420px; overflow: hidden; border-radius: var(--ritel-radius-card); background: var(--ritel-surface-1); }
.custom-open-fab { position: absolute; z-index: 10; top: 14px; right: 14px; min-height: 44px; width: max-content; max-width: 100%; touch-action: none; user-select: none; }
.custom-embed-frame { display: block; width: 100%; height: 100%; border: 0; }

.article-page { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
.toc nav { display: none; }
.toc nav[data-open] { display: grid; margin-top: 8px; padding: 10px; border-radius: 26px; background: var(--ritel-surface-1); }
.toc-item { display: flex; min-height: 44px; align-items: center; padding: 6px 16px; overflow-wrap: anywhere; border-radius: 20px; color: var(--ritel-muted); line-height: 1.35; }
.toc-item[data-level='3'] { padding-left: 32px; }
.toc-item[aria-current] { background: var(--ritel-primary-container); color: var(--ritel-on-primary-container); font-weight: 600; }
@media (hover: hover) { .toc-item:not([aria-current]):hover { background: var(--ritel-surface-2); } }
@media (min-width: 1200px) {
  .article-page[data-toc] { grid-template-columns: minmax(0, 1fr) 240px; align-items: start; gap: 28px; }
  .toc { position: sticky; top: 18px; order: 2; max-height: calc(100dvh - 36px); overflow-y: auto; }
  .toc-toggle { display: none; }
  .toc nav, .toc nav[data-open] { display: grid; margin: 0; padding: 0; background: none; }
}
</style>

<style>
.markdown-page-content { min-width: 0; max-width: 860px; padding: 36px 40px; border-radius: var(--ritel-radius-card); background: var(--ritel-surface-1); line-height: 1.75; overflow-wrap: anywhere; }
.markdown-page-content > :first-child { margin-top: 0; }
.markdown-page-content > :last-child { margin-bottom: 0; }
.markdown-page-content :is(h1, h2, h3, h4) { font-family: var(--ritel-font-heading, inherit); font-weight: 700; line-height: 1.3; scroll-margin-top: 24px; }
.markdown-page-content h1 { margin: 40px 0 18px; font-size: 2.25rem; }
.markdown-page-content h2 { margin: 36px 0 12px; font-size: 1.625rem; }
.markdown-page-content h3 { margin: 28px 0 8px; font-size: 1.25rem; }
.markdown-page-content h4 { margin: 22px 0 6px; font-size: 1.0625rem; }
.markdown-page-content :is(p, ul, ol, table, blockquote, pre) { margin: 0 0 16px; }
.markdown-page-content ul { padding-left: 24px; list-style: disc; }
.markdown-page-content ol { padding-left: 24px; list-style: decimal; }
.markdown-page-content li { margin-bottom: 4px; }
.markdown-page-content a { font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
.markdown-page-content blockquote { padding: 14px 20px; border-radius: 22px; background: var(--ritel-orange-container); color: var(--ritel-on-orange-container); }
.markdown-page-content blockquote > :last-child { margin-bottom: 0; }
.markdown-page-content img { max-width: 100%; height: auto; margin: 16px 0; border-radius: 26px; }
.markdown-page-content iframe { max-width: 100%; border: 0; border-radius: 26px; }
.markdown-page-content table { display: block; max-width: 100%; overflow-x: auto; border-spacing: 0 4px; border-collapse: separate; }
.markdown-page-content th { padding: 6px 16px; color: var(--ritel-muted); font-weight: 600; text-align: left; }
.markdown-page-content td { padding: 12px 16px; background: var(--ritel-surface-2); }
.markdown-page-content td:first-child { border-radius: 14px 0 0 14px; }
.markdown-page-content td:last-child { border-radius: 0 14px 14px 0; }
.markdown-page-content td:only-child { border-radius: 14px; }
.markdown-page-content code { padding: 2px 8px; border-radius: 8px; background: var(--ritel-surface-3); font-size: .9em; }
.markdown-page-content pre { position: relative; padding: 60px 20px 18px; overflow-x: auto; border-radius: 22px; background: var(--ritel-surface-3); overflow-wrap: normal; }
.markdown-page-content pre code { padding: 0; background: none; }
.markdown-page-content hr { height: 4px; margin: 28px 0; border: 0; border-radius: 2px; background: var(--ritel-surface-3); }
.markdown-page-content .copy-btn { position: absolute; top: 10px; right: 10px; min-height: 44px; padding: 0 16px; border-radius: 18px; background: var(--ritel-surface-1); font-family: inherit; font-size: .875rem; font-weight: 600; }
@media (max-width: 640px) {
  .markdown-page-content { padding: 26px 22px; }
  .markdown-page-content h1 { font-size: 1.875rem; }
}
</style>

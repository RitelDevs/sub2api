<template>
  <!-- ?embedded=1 且已登录时放进控制台外壳，否则用公开页头 -->
  <AppLayout v-if="isEmbedded">
    <ModelPlazaContent :login-target="loginTarget" :target="target" :access-failed="accessFailed" :mode="mode" :response="data" :loading="loading" :error="loadFailed" embedded @retry="load" @clear-target="clearTarget" />
  </AppLayout>
  <template v-else>
    <PlazaNavBar :login-target="loginTarget" />
    <main class="mx-auto w-full max-w-[1600px] px-3.5 pb-12 sm:px-6">
      <ModelPlazaContent :login-target="loginTarget" :target="target" :access-failed="accessFailed" :mode="mode" :response="data" :loading="loading" :error="loadFailed" @retry="load" @clear-target="clearTarget" />
    </main>
  </template>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, shallowRef, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import PlazaNavBar from '@/components/modelPlaza/PlazaNavBar.vue'
import ModelPlazaContent from '@/components/modelPlaza/ModelPlazaContent.vue'
import userGroupsAPI from '@/api/groups'
import { plazaGroupAccess } from '@/components/modelPlaza/plazaAccess'
import type { PlazaTarget } from '@/components/modelPlaza/plazaCatalog'
import { getModelPlaza, type ModelPlazaResponse } from '@/api/modelPlaza'
import { availableSetupGroupIds } from '@/features/user-keys/keyAccess'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const loginTarget = computed(() => ({ path: '/login', query: { redirect: route.fullPath } }))
const appStore = useAppStore()
const authStore = useAuthStore()

// embedded=1 但未登录(如转发的链接)自动降级为独立形态。
const isEmbedded = computed(() => route.query.embedded === '1' && authStore.isAuthenticated)

const target = computed<PlazaTarget | undefined>(() => {
  const { model, platform } = route.query
  if (typeof model !== 'string' || !model.trim() || Array.isArray(platform)) return
  return { name: model, platform: platform || undefined }
})
function clearTarget() {
  const query = { ...route.query }
  delete query.model
  delete query.platform
  void router.replace({ path: route.path, query, hash: route.hash })
}

const available = shallowRef<ReadonlySet<number> | null>(null)
provide(plazaGroupAccess, available)
const accessFailed = ref(false)
const data = shallowRef<ModelPlazaResponse | null>(null)
const mode = computed(() => (data.value?.mode ?? appStore.cachedPublicSettings?.model_plaza_mode) === 'v2' ? 'v2' : 'v1')
const loading = ref(true)
const loadFailed = ref(false)

let request: AbortController | undefined
async function load() {
  request?.abort()
  const current = request = new AbortController()
  data.value = null
  available.value = null
  accessFailed.value = false
  if (authStore.isAuthenticated && authStore.user?.id) {
    // Keep the catalogue readable even if binding eligibility cannot be confirmed.
    void userGroupsAPI.getAvailable(current.signal).then(groups => {
      if (current.signal.aborted) return
      if (!Array.isArray(groups)) throw new Error('Invalid group list')
      available.value = availableSetupGroupIds(groups)
    }).catch(() => {
      if (current.signal.aborted) return
      accessFailed.value = true
      available.value = new Set<number>()
    })
  }
  loading.value = true
  loadFailed.value = false
  try {
    const response = await getModelPlaza({ signal: current.signal })
    if (!current.signal.aborted) data.value = response
  } catch {
    if (!current.signal.aborted) loadFailed.value = true
  } finally {
    if (!current.signal.aborted) loading.value = false
  }
}

onMounted(() => { void appStore.fetchPublicSettings() })
// Anonymous prices and personal offers must never outlive the session that requested them.
watch([() => authStore.sessionIdentity, () => authStore.user?.id, () => authStore.isAuthenticated], load, { immediate: true })
onBeforeUnmount(() => request?.abort())
</script>

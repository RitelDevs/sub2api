<template>
  <!-- ?embedded=1 且已登录时放进控制台外壳，否则用公开页头 -->
  <AppLayout v-if="isEmbedded">
    <ModelPlazaContent :mode="mode" :response="data" :loading="loading" :error="loadFailed" embedded @retry="load" />
  </AppLayout>
  <template v-else>
    <PlazaNavBar />
    <main class="mx-auto w-full max-w-[1600px] px-3.5 pb-12 sm:px-6">
      <ModelPlazaContent :mode="mode" :response="data" :loading="loading" :error="loadFailed" @retry="load" />
    </main>
  </template>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import PlazaNavBar from '@/components/modelPlaza/PlazaNavBar.vue'
import ModelPlazaContent from '@/components/modelPlaza/ModelPlazaContent.vue'
import { getModelPlaza, type ModelPlazaResponse } from '@/api/modelPlaza'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const appStore = useAppStore()
const authStore = useAuthStore()

// embedded=1 但未登录(如转发的链接)自动降级为独立形态。
const isEmbedded = computed(() => route.query.embedded === '1' && authStore.isAuthenticated)

const data = ref<ModelPlazaResponse | null>(null)
const mode = computed(() => (data.value?.mode ?? appStore.cachedPublicSettings?.model_plaza_mode) === 'v2' ? 'v2' : 'v1')
const loading = ref(true)
const loadFailed = ref(false)

async function load() {
  loading.value = true
  loadFailed.value = false
  try {
    data.value = await getModelPlaza()
  } catch {
    loadFailed.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void appStore.fetchPublicSettings()
  void load()
})
</script>

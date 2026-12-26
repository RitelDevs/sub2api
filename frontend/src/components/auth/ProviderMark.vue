<template>
  <GitHubMark v-if="id === 'github'" />
  <GoogleMark v-else-if="id === 'google'" />
  <svg v-else-if="id === 'linuxdo'" viewBox="0 0 16 16" aria-hidden="true">
    <path d="m7.44,0s.09,0,.13,0c.09,0,.19,0,.28,0,.14,0,.29,0,.43,0,.09,0,.18,0,.27,0q.12,0,.25,0t.26.08c.15.03.29.06.44.08,1.97.38,3.78,1.47,4.95,3.11.04.06.09.12.13.18.67.96,1.15,2.11,1.3,3.28q0,.19.09.26c0,.15,0,.29,0,.44,0,.04,0,.09,0,.13,0,.09,0,.19,0,.28,0,.14,0,.29,0,.43,0,.09,0,.18,0,.27,0,.08,0,.17,0,.25q0,.19-.08.26c-.03.15-.06.29-.08.44-.38,1.97-1.47,3.78-3.11,4.95-.06.04-.12.09-.18.13-.96.67-2.11,1.15-3.28,1.3q-.19,0-.26.09c-.15,0-.29,0-.44,0-.04,0-.09,0-.13,0-.09,0-.19,0-.28,0-.14,0-.29,0-.43,0-.09,0-.18,0-.27,0-.08,0-.17,0-.25,0q-.19,0-.26-.08c-.15-.03-.29-.06-.44-.08-1.97-.38-3.78-1.47-4.95-3.11q-.07-.09-.13-.18c-.67-.96-1.15-2.11-1.3-3.28q0-.19-.09-.26c0-.15,0-.29,0-.44,0-.04,0-.09,0-.13,0-.09,0-.19,0-.28,0-.14,0-.29,0-.43,0-.09,0-.18,0-.27,0-.08,0-.17,0-.25q0-.19.08-.26c.03-.15.06-.29.08-.44.38-1.97,1.47-3.78,3.11-4.95.06-.04.12-.09.18-.13C4.42.73,5.57.26,6.74.1,7,.07,7.15,0,7.44,0Z" fill="#EFEFEF"
    />
    <path d="m1.27,11.33h13.45c-.94,1.89-2.51,3.21-4.51,3.88-1.99.59-3.96.37-5.8-.57-1.25-.7-2.67-1.9-3.14-3.3Z" fill="#FEB005"
    />
    <path d="m12.54,1.99c.87.7,1.82,1.59,2.18,2.68H1.27c.87-1.74,2.33-3.13,4.2-3.78,2.44-.79,5-.47,7.07,1.1Z" fill="#1D1D1F"
    />
  </svg>
  <svg v-else-if="id === 'qq'" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#24272B" d="M12 1.5c-3.5 0-5.8 2.6-6 6.4-2.6 2.8-4 6.7-3 7.5.5.4 1.3-.1 2.2-1l.6 3.1c1 2.1 3.3 3.5 6.2 3.5s5.2-1.4 6.2-3.5l.6-3.1c.9.9 1.7 1.4 2.2 1 1-.8-.4-4.7-3-7.5-.2-3.8-2.5-6.4-6-6.4Z" />
    <path fill="#FFBE35" d="M7.8 18.4c-2.3.1-4.3 1.2-4.3 2.4 0 1.1 2.2 1.7 4.4 1.7 1.8 0 3.3-.5 4.1-1.2.8.7 2.3 1.2 4.1 1.2 2.2 0 4.4-.6 4.4-1.7 0-1.2-2-2.3-4.3-2.4Z" />
    <ellipse cx="12" cy="14.8" rx="5.4" ry="5.6" fill="white" />
    <path fill="#ED363C" d="M6.2 9.4c3.9 1.5 7.7 1.5 11.6 0l.8 2.6c-3.7 1.3-7.4 1.5-11.1.5l-.4 2.2-1.9-.5Z" />
    <ellipse cx="12" cy="8.4" rx="2.7" ry="1.1" fill="#FFBE35" />
    <ellipse cx="10.2" cy="5.8" rx=".9" ry="1.2" fill="white" />
    <ellipse cx="13.8" cy="5.8" rx=".9" ry="1.2" fill="white" />
  </svg>
  <span v-else class="initial" :data-provider="id" aria-hidden="true">{{ (name || id).trim().charAt(0).toUpperCase() }}</span>
</template>

<script setup lang="ts">
import type { UserAuthProvider } from '@/types'
import GitHubMark from './GitHubMark.vue'
import GoogleMark from './GoogleMark.vue'

defineProps<{ id: UserAuthProvider; name?: string }>()
</script>

<style scoped>
svg, .initial { width: 22px; height: 22px; flex: none; }
.initial { display: grid; place-items: center; border-radius: 50%; background: var(--ritel-violet-container); color: var(--ritel-on-violet-container); font-size: .8125rem; font-weight: 700; }
.initial[data-provider='wechat'] { background: var(--ritel-leaf-deep); color: var(--ritel-bg); }
.initial[data-provider='dingtalk'] { background: var(--ritel-sky-deep); color: var(--ritel-bg); }
</style>

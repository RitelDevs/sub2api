<template>
  <SearchInput v-model="search" class="filter-bar-search" :label="label ?? text('search')" :placeholder="text('search')" />
  <button v-if="target" type="button" class="chip max-w-full !whitespace-normal [overflow-wrap:anywhere]" data-on="true"
    data-testid="plaza-clear-target" :title="text('showAll')" @click="search = ''"
  >
    <span>{{ text('exact') }}<template v-if="target.platform"> · {{ platformLabel(target.platform) }}</template></span>
    <span class="sr-only">{{ text('showAll') }}</span>
    <Icon name="x" size="sm" aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
import SearchInput from '@/components/common/SearchInput.vue'
import Icon from '@/components/icons/Icon.vue'
import { platformLabel } from '@/utils/platformColors'
import type { PlazaTarget } from './plazaCatalog'
import { useModelText } from './useModelText'

defineProps<{ label?: string; target?: PlazaTarget }>()
const search = defineModel<string>({ required: true })
const text = useModelText()
</script>

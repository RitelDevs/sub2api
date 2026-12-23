<template><span v-for="(run, index) in runs" :key="index" :class="run.latin ? 'latin' : undefined">{{ run.text }}</span></template>

<script setup lang="ts">
import { computed } from 'vue'
import { splitTextRuns } from '@/brand/text'
const props = defineProps<{ text: string }>()
const runs = computed(() => splitTextRuns(props.text))
</script>

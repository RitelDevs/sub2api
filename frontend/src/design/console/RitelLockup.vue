<template><div class="ritel-lockup"><span>{{ name }}</span><img v-if="logo" :src="logo" alt="" /></div></template>

<script setup lang="ts">
defineProps<{ name?: string; logo?: string }>()
</script>

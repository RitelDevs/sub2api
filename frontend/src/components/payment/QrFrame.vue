<template>
  <div class="qr">
    <slot />
    <span v-if="logo" class="qr-logo" :data-brand="brand"><img :src="logo" alt="" /></span>
  </div>
</template>

<script setup lang="ts">
// 二维码在深浅两种主题下都要白底，否则扫不出来。
defineProps<{ logo?: string; brand?: 'alipay' | 'wxpay' }>()
</script>

<style scoped>
.qr { position: relative; display: grid; width: fit-content; max-width: 100%; place-items: center; overflow: hidden; margin-inline: auto; padding: 14px; border-radius: 32px; background: white; color: black; }
.qr :slotted(:is(img, canvas)) { display: block; max-width: 100%; height: auto; }
.qr-logo { position: absolute; display: grid; width: 40px; height: 40px; place-items: center; border-radius: 50%; outline: 3px solid white; background: black; }
.qr-logo[data-brand='alipay'] { background: rgb(0 121 184); }
.qr-logo[data-brand='wxpay'] { background: rgb(28 127 47); }
.qr-logo img { width: 20px; height: 20px; filter: brightness(0) invert(1); }
</style>

<template><div class="provider-grid"><slot /></div></template>

<style scoped>
/* 两个一行；落单的最后一个占满整行。 */
.provider-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.provider-grid > :slotted(:last-child:nth-child(odd)) { grid-column: 1 / -1; }
</style>

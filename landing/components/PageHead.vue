<script setup lang="ts">
/** Apertura delle pagine interne: titolo grande e una riga di spiegazione. */
defineProps<{ title: string; lead?: string }>()
</script>

<template>
  <header class="ph wrap">
    <h1 class="display ph-h">{{ title }}</h1>
    <p v-if="lead" class="lead ph-l">{{ lead }}</p>
    <slot />
  </header>
</template>

<style scoped>
.ph { padding-top: clamp(40px, 8vw, 112px); }
.ph-h { font-size: clamp(48px, 8vw, 112px); max-width: 14ch; animation: ph-in 900ms var(--ease) both; }
.ph-l { margin-top: 24px; animation: ph-in 900ms 120ms var(--ease) both; }
@keyframes ph-in { from { opacity: 0; transform: translateY(24px); } }
</style>

<script setup lang="ts">
/** Chiusura delle pagine: invito al download che porta alla pagina Scarica. */
defineProps<{ title?: string }>()
</script>

<template>
  <section class="band wrap" data-reveal>
    <div class="band-in">
      <Shape name="cookie12" size="clamp(220px, 32vw, 420px)" color="var(--md-primary)" :spin="70" class="band-s" />
      <h2 class="display band-h">{{ title ?? 'Provala oggi. È gratis.' }}</h2>
      <p class="band-p">Android, Android TV, Wear OS, iPhone, Windows e Mac. Su telefono Android, TV, Windows e Mac si aggiorna da sola.</p>
      <NuxtLink to="/scarica" class="btn band-b"><AppIcon name="download" :size="22" />Vai ai download</NuxtLink>
    </div>
  </section>
</template>

<style scoped>
.band { padding-top: clamp(72px, 11vw, 150px); }
.band-in { position: relative; overflow: hidden; padding: clamp(36px, 6vw, 80px); border-radius: 44px; background: var(--md-primary-container); color: var(--md-on-primary-container); }
.band-s { position: absolute; right: -6%; top: -30%; opacity: 0.55; }
.band-h { position: relative; font-size: clamp(38px, 5.6vw, 80px); max-width: 12ch; }
.band-p { position: relative; margin-top: 16px; font-size: 18px; opacity: 0.85; max-width: 44ch; }
.band-b { position: relative; margin-top: 30px; background: var(--md-on-primary-container); color: var(--md-primary-container); }
</style>

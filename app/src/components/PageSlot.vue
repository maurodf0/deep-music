<script setup lang="ts">
import { computed, provide } from 'vue-lynx'
import { RouterView, type RouteLocationNormalizedLoaded } from 'vue-router'

import { PAGE_ACTIVE } from '../composables/pageActive'

/** Una pagina della pila: la disegna per la sua rotta e le dice se è in primo piano. */
const props = defineProps<{ route: RouteLocationNormalizedLoaded; active: boolean }>()
provide(PAGE_ACTIVE, computed(() => props.active))
</script>

<template>
  <RouterView :route="props.route" />
</template>

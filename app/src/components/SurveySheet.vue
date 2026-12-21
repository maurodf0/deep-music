<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue-lynx'

import { SURVEY_LIKES, SURVEY_PROBLEMS, SURVEY_TEXT_MAX, SURVEY_WISHES } from '../../../shared/usage'
import { api } from '../api/client'
import { blockSheetDrag } from '../composables/sheetDrag'
import { safeAreaBottom, screenHeight } from '../config'
import { surveyOpen } from '../services/usage'
import { usePrefsStore } from '../stores/prefs'
import { useUiStore } from '../stores/ui'
import BottomSheet from './BottomSheet.vue'
import Icon from './Icon.vue'
import Chip from './m3/Chip.vue'
import M3Button from './m3/M3Button.vue'

/**
 * Sondaggio «Dicci la tua»: voto, cosa piace, cosa non va, cosa vorresti.
 * Le risposte partono cifrate e le legge solo il creatore di Deep.
 */
const prefs = usePrefsStore()
const ui = useUiStore()
const bottom = safeAreaBottom()
const bodyH = Math.round(screenHeight() * 0.62)

const blank = () => ({ rating: 0, likes: [] as string[], problems: [] as string[], wishes: [] as string[], bad: '', idea: '' })
const a = reactive(blank())
const busy = ref(false)
const error = ref('')

const RATINGS = ['Per niente', 'Poco', 'Abbastanza', 'Molto', 'Tantissimo']
const groups = [
  { field: 'likes', title: 'Cosa ti piace di più?', options: SURVEY_LIKES },
  { field: 'problems', title: 'Cosa non va?', options: SURVEY_PROBLEMS },
  { field: 'wishes', title: 'Cosa vorresti trovare in Deep?', options: SURVEY_WISHES },
] as const

function toggle(field: 'likes' | 'problems' | 'wishes', id: string) {
  a[field] = a[field].includes(id) ? a[field].filter((x) => x !== id) : [...a[field], id]
}
const canSend = computed(() => !busy.value && (a.rating > 0 || a.likes.length || a.problems.length || a.wishes.length || a.bad.trim() || a.idea.trim()))

/** il sondaggio proposto da solo non torna più, comunque lo si chiuda */
function remember() {
  if (!prefs.state.tips.includes('survey')) prefs.state.tips = [...prefs.state.tips, 'survey']
}
function close() {
  surveyOpen.value = false
  remember()
}
watch(surveyOpen, (o) => {
  if (!o) return
  Object.assign(a, blank())
  error.value = ''
})

async function send() {
  if (!canSend.value) return
  busy.value = true
  error.value = ''
  try {
    const r = await api.usage.survey({ ...a, bad: a.bad.trim() || undefined, idea: a.idea.trim() || undefined }).catch(() => ({ ok: false, error: 'Invio non riuscito: controlla la connessione e riprova' }))
    if (!r.ok) {
      error.value = r.error || 'Invio non riuscito, riprova'
      return
    }
    close()
    ui.showToast('Grazie! Le tue risposte sono arrivate', { icon: 'heart' })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <BottomSheet :open="surveyOpen" :z="92" panel-class="dk-sheet" :panel-style="{ paddingBottom: `${bottom + 18}px` }" @close="close">
    <view class="dk-center">
      <view class="dk-badge" :style="{ backgroundColor: prefs.accent.colors[0] }">
        <Icon name="sparkle" :size="28" :color="prefs.onAccent" />
      </view>
      <text class="dk-title">Dicci la tua</text>
      <text class="dk-sub">Un minuto per migliorare Deep. Rispondi solo a quello che vuoi: le risposte le legge solo chi ha creato l'app.</text>
    </view>

    <scroll-view class="sv-body" :style="{ height: `${bodyH}px` }" scroll-orientation="vertical" @touchstart="blockSheetDrag">
      <text class="sv-q">Quanto ti piace Deep?</text>
      <view class="row sv-stars">
        <view v-for="n in 5" :key="n" class="sv-star" @tap="a.rating = a.rating === n ? 0 : n" :accessibility-element="true" :accessibility-label="`Voto ${n} su 5`">
          <Icon :name="n <= a.rating ? 'heartFill' : 'heart'" :size="30" :color="n <= a.rating ? prefs.accent.colors[0] : 'rgba(255,255,255,0.35)'" />
        </view>
      </view>
      <text class="sv-hint">{{ a.rating ? RATINGS[a.rating - 1] : 'Tocca un cuore' }}</text>

      <template v-for="g in groups" :key="g.field">
        <text class="sv-q">{{ g.title }}</text>
        <view class="sv-chips">
          <view v-for="(label, id) in g.options" :key="id" class="sv-chip">
            <Chip :label="label" :selected="a[g.field].includes(id)" @tap="toggle(g.field, id)" />
          </view>
        </view>
      </template>

      <text class="sv-q">Qualcosa che non funziona o ti dà fastidio?</text>
      <textarea class="sv-input" :value="a.bad" placeholder="Es. quando apro un album la musica si ferma" :maxlength="SURVEY_TEXT_MAX" @input="(e: any) => (a.bad = e.detail.value)" />
      <text class="sv-q">Un'idea, una funzione nuova?</text>
      <textarea class="sv-input" :value="a.idea" placeholder="Scrivi quello che ti piacerebbe vedere" :maxlength="SURVEY_TEXT_MAX" @input="(e: any) => (a.idea = e.detail.value)" />
      <text class="sv-note">Non scrivere dati personali: il messaggio arriva senza il tuo nome.</text>
    </scroll-view>

    <text v-if="error" class="dk-sub sv-err">{{ error }}</text>
    <view class="dk-actions">
      <M3Button label="Non ora" variant="tonal" size="md" @tap="close" />
      <view class="dk-gap" />
      <M3Button :label="busy ? 'Invio…' : 'Invia'" size="md" :disabled="!canSend" @tap="send" />
    </view>
  </BottomSheet>
</template>

<style>
.sv-input::placeholder {
  color: var(--md-on-surface-variant);
}
.sv-body {
  margin-top: 14px;
}
.sv-q {
  margin-top: 20px;
  margin-bottom: 10px;
  font-size: var(--fs-body-l);
  font-weight: 600;
  color: var(--label);
}
.sv-stars {
  justify-content: center;
}
.sv-star {
  padding: 6px 8px;
}
.sv-hint {
  margin-top: 4px;
  text-align: center;
  font-size: var(--fs-body-s);
  font-weight: 500;
  color: var(--label-2);
}
.sv-chips {
  flex-direction: row;
  flex-wrap: wrap;
}
.sv-chip {
  margin-right: 8px;
  margin-bottom: 8px;
}
.sv-input {
  height: 96px;
  padding: 12px 16px;
  border-radius: var(--shape-l);
  font-size: var(--fs-body-l);
  font-weight: 500;
  color: var(--label);
  background-color: var(--md-surface-container-highest);
}
.sv-note {
  margin-top: 10px;
  margin-bottom: 8px;
  font-size: var(--fs-body-s);
  line-height: 18px;
  color: var(--label-2);
}
.sv-err {
  color: var(--md-error);
  text-align: center;
}
</style>

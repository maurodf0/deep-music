<script setup lang="ts">
import { computed, onMounted } from 'vue-lynx'

import { api, type DayPick } from '../api/client'
import Artwork from '../components/Artwork.vue'
import Icon from '../components/Icon.vue'
import M3Button from '../components/m3/M3Button.vue'
import PageHeader from '../components/PageHeader.vue'
import { track as countUse } from '../services/usage'
import { useCircleStore } from '../stores/circle'
import { useFriendsStore } from '../stores/friends'
import { usePlayerStore } from '../stores/player'
import { usePrefsStore } from '../stores/prefs'
import { useStatsStore } from '../stores/stats'
import { useUiStore } from '../stores/ui'
import { nPlays } from '../utils/format'

defineOptions({ name: 'CirclePage' })

/** Con gli amici: il brano del giorno di ciascuno e la classifica della settimana. */
const circle = useCircleStore()
const friends = useFriendsStore()
const player = usePlayerStore()
const prefs = usePrefsStore()
const stats = useStatsStore()
const ui = useUiStore()
const s = computed(() => prefs.scheme)
onMounted(() => void friends.refresh())

const art = (t: { id: string; artwork?: string }) => t.artwork ?? `https://i.ytimg.com/vi/${t.id}/mqdefault.jpg`
/** da proporre: quello che suona, poi gli ultimi ascolti */
const ideas = computed(() => {
  const cur = player.current
  const list = [...(cur && !cur.podcast ? [cur] : []), ...stats.recentTracks(8)]
  return list.filter((t, i) => t.id !== circle.mine?.id && list.findIndex((x) => x.id === t.id) === i).slice(0, 6)
})
const hearts = computed(() => (circle.myHearts.length ? `Piace a ${circle.myHearts.join(', ')}` : 'Oggi i tuoi amici vedono questo'))
const barW = (minutes: number) => `${Math.max(4, Math.round((minutes / Math.max(1, circle.chart.people[0]?.week.minutes ?? 1)) * 100))}%`
const time = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ''}`.trim() : `${min} min`)

function pick(t: Parameters<typeof circle.pick>[0]) {
  circle.pick(t)
  countUse('day-pick')
}
async function listen(id: string, from: string) {
  try {
    const { track } = await api.track(id)
    player.playTrack(track, from)
  } catch {
    ui.showToast('Non riesco ad aprire il brano')
  }
}
const listenDay = (d: DayPick) => listen(d.track.id, `Il brano del giorno di ${d.name}`)
</script>

<template>
  <scroll-view class="page-scroll" scroll-orientation="vertical">
    <view>
      <PageHeader title="Con gli amici" />

      <!-- funzione spenta o ancora nessun amico -->
      <view v-if="!friends.on || !prefs.state.friends.length" class="ci-card" :style="{ backgroundColor: s.surfaceContainer }">
        <text class="ci-t">{{ friends.on ? 'Invita il primo amico' : 'Accendi «Cosa ascoltano gli amici»' }}</text>
        <text class="ci-s">Brano del giorno e classifica funzionano con gli amici che hai aggiunto. Nessun altro li vede: i dati viaggiano cifrati.</text>
        <view class="ci-btn"><M3Button :label="friends.on ? 'Invita' : 'Scopri come'" icon="together" @tap="ui.friendsOpen = true" /></view>
      </view>

      <template v-if="friends.on">
        <text class="ci-label" :style="{ color: s.primary }">Brano del giorno</text>
        <view v-if="circle.mine" class="row ci-row" @tap="listen(circle.mine.id, 'Il tuo brano del giorno')">
          <Artwork :src="art(circle.mine)" :size="64" :seed="circle.mine.id" :radius="12" />
          <view class="fill ci-text">
            <text class="ci-who" :style="{ color: s.primary }">Il tuo</text>
            <text class="ci-t" text-maxline="1">{{ circle.mine.title }}</text>
            <text class="ci-s" text-maxline="2">{{ hearts }}</text>
          </view>
        </view>
        <view v-for="d in circle.days" :key="d.code" class="row ci-row" @tap="listenDay(d)">
          <Artwork :src="art(d.track)" :size="64" :seed="d.track.id" :radius="12" />
          <view class="fill ci-text">
            <text class="ci-who" :style="{ color: s.primary }">{{ d.name }}</text>
            <text class="ci-t" text-maxline="1">{{ d.track.title }}</text>
            <text class="ci-s" text-maxline="1">{{ d.track.artist }}</text>
          </view>
          <view class="ci-heart" :accessibility-element="true" :accessibility-label="circle.isLiked(d) ? 'Togli il cuore' : `Manda un cuore a ${d.name}`" @tap.stop="circle.toggleHeart(d)">
            <Icon :name="circle.isLiked(d) ? 'heartFill' : 'heart'" :size="24" :color="circle.isLiked(d) ? s.primary : s.onSurfaceVariant" />
          </view>
        </view>
        <text v-if="!circle.days.length && prefs.state.friends.length" class="ci-s ci-pad">Oggi gli amici non hanno ancora scelto.</text>

        <template v-if="ideas.length">
          <text class="ci-t ci-pad ci-ask">{{ circle.mine ? 'Cambia il tuo' : 'Qual è il tuo di oggi?' }}</text>
          <scroll-view class="h-scroll" scroll-orientation="horizontal">
            <view class="h-scroll-inner">
              <view v-for="t in ideas" :key="t.id" class="ci-idea pressable" :accessibility-element="true" :accessibility-label="`Scegli ${t.title}`" @tap="pick(t)">
                <Artwork :src="t.artwork" :size="104" :seed="t.id" :radius="14" />
                <text class="ci-idea-t" text-maxline="2">{{ t.title }}</text>
              </view>
            </view>
          </scroll-view>
          <text class="ci-s ci-pad ci-or">Oppure scegline uno qualsiasi dal suo menu ⋯</text>
        </template>

        <text class="ci-label" :style="{ color: s.primary }">Classifica della settimana</text>
        <view v-if="!circle.joined" class="ci-card" :style="{ backgroundColor: s.surfaceContainer }">
          <text class="ci-t">Mettete insieme i vostri ascolti</text>
          <text class="ci-s">Chi partecipa condivide con i suoi amici i minuti ascoltati, i 10 brani e gli 8 artisti più ascoltati degli ultimi 7 giorni. Vedi solo chi partecipa, e puoi uscire quando vuoi.</text>
          <view class="ci-btn"><M3Button label="Partecipa" icon="check" @tap="circle.setJoined(true)" /></view>
        </view>
        <template v-else>
          <view v-for="(p, i) in circle.chart.people" :key="p.code" class="ci-person">
            <view class="row">
              <text class="fill ci-t" text-maxline="1">{{ i + 1 }}. {{ p.name }}</text>
              <text class="ci-s">{{ time(p.week.minutes) }}</text>
            </view>
            <view class="ci-bar" :style="{ backgroundColor: s.surfaceContainerHighest }">
              <view class="ci-bar-in" :style="{ width: barW(p.week.minutes), backgroundColor: p.me ? s.primary : s.secondary }" />
            </view>
          </view>
          <text v-if="circle.members.length < 2" class="ci-s ci-pad">Per ora ci sei solo tu: gli amici compaiono quando toccano «Partecipa» nella loro app.</text>

          <text v-if="circle.chart.tracks.length" class="ci-t ci-pad ci-ask">Brani più ascoltati</text>
          <view v-for="(t, i) in circle.chart.tracks" :key="t.id" class="row ci-row" @tap="listen(t.id, 'Classifica fra amici')">
            <text class="ci-n" :style="{ color: s.primary }">{{ i + 1 }}</text>
            <Artwork :src="art(t)" :size="48" :seed="t.id" :radius="8" />
            <view class="fill ci-text">
              <text class="ci-t" text-maxline="1">{{ t.title }}</text>
              <text class="ci-s" text-maxline="1">{{ nPlays(t.plays) }} · {{ t.who.join(', ') }}</text>
            </view>
          </view>

          <text v-if="circle.chart.artists.length" class="ci-t ci-pad ci-ask">Artisti più ascoltati</text>
          <view v-for="(a, i) in circle.chart.artists" :key="a.name" class="row ci-row">
            <text class="ci-n" :style="{ color: s.primary }">{{ i + 1 }}</text>
            <view class="fill">
              <text class="ci-t" text-maxline="1">{{ a.name }}</text>
              <text class="ci-s" text-maxline="1">{{ time(a.minutes) }} · {{ a.who.join(', ') }}</text>
            </view>
          </view>
          <view class="ci-pad ci-leave"><M3Button label="Esci dalla classifica" variant="text" @tap="circle.setJoined(false)" /></view>
        </template>
      </template>
      <view class="bottom-spacer" />
    </view>
  </scroll-view>
</template>

<style>
.ci-label {
  margin: 24px 20px 8px 20px;
  font-size: var(--fs-label-l);
  font-weight: 600;
}
.ci-card {
  margin: 8px 20px;
  padding: 18px;
  border-radius: var(--shape-card);
}
.ci-btn {
  flex-direction: row;
  margin-top: 14px;
}
.ci-row {
  align-items: center;
  padding: 8px 20px;
}
.ci-text {
  margin: 0 12px 0 14px;
}
.ci-who {
  font-size: var(--fs-body-s);
  font-weight: 600;
}
.ci-t {
  font-size: var(--fs-body-l);
  font-weight: 600;
  color: var(--label);
}
.ci-s {
  margin-top: 2px;
  font-size: var(--fs-body-m);
  line-height: 20px;
  color: var(--label-2);
}
.ci-pad {
  margin-left: 20px;
  margin-right: 20px;
}
.ci-or {
  margin-top: 12px;
}
.ci-ask {
  margin-top: 16px;
  margin-bottom: 10px;
}
.ci-heart {
  width: 48px;
  height: 48px;
  align-items: center;
  justify-content: center;
}
.ci-idea {
  width: 104px;
  margin-right: 12px;
}
.ci-idea-t {
  margin-top: 6px;
  font-size: var(--fs-body-s);
  font-weight: 500;
  color: var(--label);
}
.ci-person {
  padding: 8px 20px;
}
.ci-bar {
  height: 8px;
  margin-top: 6px;
  border-radius: 4px;
}
.ci-bar-in {
  height: 8px;
  border-radius: 4px;
}
.ci-n {
  width: 28px;
  font-size: var(--fs-title-m);
  font-weight: 700;
}
.ci-leave {
  flex-direction: row;
  margin-top: 12px;
}
</style>

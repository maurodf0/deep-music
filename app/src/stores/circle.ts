import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue-lynx'

import { api, type CircleNews, type DayPick, type FriendTrack, type WeekShare } from '../api/client'
import type { Track } from '../../../shared/music'
import { loadState, saveState } from '../services/storage'
import { groupChart, type CircleMember } from '../utils/circle'
import { artistNames, dayKey } from '../utils/format'
import { useFriendsStore } from './friends'
import { usePrefsStore } from './prefs'
import { useStatsStore } from './stats'
import { useUiStore } from './ui'

/**
 * Con gli amici: brano del giorno e classifica della settimana.
 *
 * Viaggiano sullo stesso canale cifrato di «Cosa ascoltano gli amici» (vedi
 * bridge/src/friends.ts). Il servizio tiene i messaggi per poche ore: qui si
 * rimanda il proprio durante la giornata e si conserva l'ultimo di ciascuno.
 */
const RESEND_MS = 5 * 3600_000
const TICK_MS = 10 * 60_000
const WEEK_MS = 7 * 86_400_000

interface Board {
  days: Record<string, DayPick>
  weeks: Record<string, CircleNews['weeks'][number]>
  hearts: Record<string, CircleNews['hearts'][number]>
  /** brani degli amici che ho segnato con il cuore: «codice|data» */
  liked: string[]
  daySent: { key: string; at: number }
  weekSent: number
}
const empty = (): Board => ({ days: {}, weeks: {}, hearts: {}, liked: [], daySent: { key: '', at: 0 }, weekSent: 0 })

export const useCircleStore = defineStore('circle', () => {
  const prefs = usePrefsStore()
  const friends = useFriendsStore()
  const stats = useStatsStore()
  const ui = useUiStore()

  const board = ref<Board>(empty())
  const loaded = ref(false)
  const save = () => loaded.value && saveState('circle', board.value)

  /** cambia a mezzanotte: il brano di ieri sparisce anche ad app aperta */
  const today = ref(dayKey(Date.now()))
  const isFriend = (code: string) => prefs.state.friends.some((f) => f.id === code)

  /* ----------------------------------------------------- brano del giorno */
  const mine = computed(() => (prefs.state.dayPick?.day === today.value ? prefs.state.dayPick.track : null))
  const days = computed(() =>
    Object.values(board.value.days)
      .filter((d) => d.day === today.value && isFriend(d.code))
      .sort((a, b) => b.at - a.at),
  )
  /** a chi piace il mio brano di oggi */
  const myHearts = computed(() =>
    Object.values(board.value.hearts)
      .filter((h) => h.on && h.day === today.value && isFriend(h.code))
      .map((h) => h.name),
  )
  const isLiked = (d: DayPick) => board.value.liked.includes(`${d.code}|${d.day}`)

  function pick(t: Track) {
    const track: FriendTrack = { id: t.id, title: t.title, artist: artistNames(t.artists, ''), artwork: t.artwork }
    prefs.state.dayPick = { day: today.value, track }
    ui.showToast('È il tuo brano del giorno: gli amici lo vedono in Home', { icon: 'sparkle' })
    void publish()
  }

  async function toggleHeart(d: DayPick) {
    const key = `${d.code}|${d.day}`
    const on = !isLiked(d)
    const set = (v: boolean) => {
      board.value.liked = v ? [...board.value.liked.filter((x) => x !== key), key].slice(-60) : board.value.liked.filter((x) => x !== key)
      save()
    }
    set(on)
    const r = await api.friends.heart({ friend: d.code, mine: prefs.state.friendCode, name: friends.myName(), day: d.day, on }).catch(() => ({ ok: false }))
    if (!r.ok) {
      set(!on)
      ui.showToast('Non sono riuscito a mandare il cuore: riprova tra poco')
    }
  }

  /* --------------------------------------------- classifica della settimana */
  function myWeek(): WeekShare {
    const sum = stats.summary('7d')
    return {
      minutes: Math.round(sum.minutes),
      plays: sum.plays,
      tracks: stats.topTracks('7d', 10).map((r) => [r.track.id, r.track.title.slice(0, 60), artistNames(r.track.artists, '').slice(0, 40), r.plays]),
      artists: stats.topArtists('7d', 8).map((r) => [r.artist.name.slice(0, 40), Math.round(r.minutes)]),
    }
  }
  const joined = computed(() => friends.on && prefs.state.friendsWeek)
  const members = computed<CircleMember[]>(() => {
    if (!joined.value) return []
    const others = Object.values(board.value.weeks)
      .filter((w) => w.plays > 0 && Date.now() - w.at < WEEK_MS && isFriend(w.code))
      .map((w) => ({ code: w.code, name: prefs.state.friends.find((f) => f.id === w.code)?.name ?? w.name, me: false, week: w as WeekShare }))
    return [{ code: '', name: 'Tu', me: true, week: myWeek() }, ...others]
  })
  const chart = computed(() => groupChart(members.value))

  function setJoined(on: boolean) {
    prefs.state.friendsWeek = on
    if (on) void publish()
    // uscendo si manda una settimana vuota: gli amici non ti vedono più
    else {
      board.value.weekSent = 0
      save()
      void api.friends.week({ code: prefs.state.friendCode, name: friends.myName(), week: { minutes: 0, plays: 0, tracks: [], artists: [] } }).catch(() => {})
    }
  }

  /* -------------------------------------------------------- invio e arrivi */
  let sending = false
  async function publish() {
    if (!friends.on || !loaded.value || sending) return
    sending = true
    const picked = mine.value?.id
    const base = { code: prefs.state.friendCode, name: friends.myName() }
    try {
      const pickNow = mine.value
      if (pickNow) {
        const key = `${base.code}|${today.value}|${pickNow.id}`
        const s = board.value.daySent
        if (s.key !== key || Date.now() - s.at > RESEND_MS) {
          if ((await api.friends.day({ ...base, day: today.value, track: pickNow })).ok) board.value.daySent = { key, at: Date.now() }
        }
      }
      if (joined.value && stats.loaded && Date.now() - board.value.weekSent > RESEND_MS) {
        const week = myWeek()
        if (week.plays && (await api.friends.week({ ...base, week })).ok) board.value.weekSent = Date.now()
      }
      save()
    } catch {
      /* rete: al prossimo giro */
    } finally {
      sending = false
      // scelto un altro brano mentre partiva il primo
      if (mine.value && mine.value.id !== picked) void publish()
    }
  }

  function receive(n: CircleNews) {
    const b = board.value
    const fresh = <T extends { at: number }>(old: T | undefined, x: T) => !old || x.at > old.at
    for (const d of n.days) if (fresh(b.days[d.code], d)) b.days[d.code] = d
    for (const w of n.weeks) if (fresh(b.weeks[w.code], w)) b.weeks[w.code] = w
    for (const h of n.hearts) {
      const key = `${h.code}|${h.day}`
      const old = b.hearts[key]
      if (!fresh(old, h)) continue
      b.hearts[key] = h
      if (h.on && !old && h.day === today.value && isFriend(h.code)) ui.showToast(`A ${h.name} piace il tuo brano del giorno`, { icon: 'heartFill' })
    }
    for (const [k, h] of Object.entries(b.hearts)) if (Date.now() - h.at > 2 * 86_400_000) delete b.hearts[k]
    for (const [k, w] of Object.entries(b.weeks)) if (Date.now() - w.at > WEEK_MS) delete b.weeks[k]
    save()
  }

  async function start() {
    const saved = await loadState<Partial<Board>>('circle')
    board.value = { ...empty(), ...saved }
    loaded.value = true
    watch(
      () => friends.news,
      (n) => n && receive(n),
      { immediate: true },
    )
    // codice nuovo: chi aveva il vecchio non c'entra più, si riparte
    watch(
      () => prefs.state.friendCode,
      (c, old) => {
        if (!old || c === old) return
        board.value = empty()
        save()
        void publish()
      },
    )
    watch(() => friends.on, (on) => on && void publish())
    setTimeout(() => void publish(), 20_000)
    setInterval(() => {
      today.value = dayKey(Date.now())
      void publish()
    }, TICK_MS)
  }

  return { mine, days, myHearts, isLiked, pick, toggleHeart, joined, members, chart, setJoined, start }
})

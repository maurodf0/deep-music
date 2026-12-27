/**
 * Classifica della settimana fra amici: unisce gli ascolti di chi partecipa.
 * Funzioni pure, senza store (provate in app/test).
 */
import type { WeekShare } from '../api/client'
import { fold } from './fold'

export interface CircleMember {
  code: string
  name: string
  me: boolean
  week: WeekShare
}
export interface CircleTrack {
  id: string
  title: string
  artist: string
  plays: number
  who: string[]
}
export interface CircleArtist {
  name: string
  minutes: number
  who: string[]
}

export function groupChart(members: CircleMember[]) {
  const people = [...members].sort((a, b) => b.week.minutes - a.week.minutes)
  const tracks = new Map<string, CircleTrack>()
  const artists = new Map<string, CircleArtist>()
  for (const m of people) {
    const who = m.me ? 'tu' : m.name
    for (const [id, title, artist, plays] of m.week.tracks) {
      const t = tracks.get(id) ?? { id, title, artist, plays: 0, who: [] }
      t.plays += plays
      t.who.push(who)
      tracks.set(id, t)
    }
    for (const [name, minutes] of m.week.artists) {
      const key = fold(name)
      const a = artists.get(key) ?? { name, minutes: 0, who: [] }
      a.minutes += minutes
      a.who.push(who)
      artists.set(key, a)
    }
  }
  return {
    people,
    // a parità di ascolti prima i brani che piacciono a più persone
    tracks: [...tracks.values()].sort((a, b) => b.plays - a.plays || b.who.length - a.who.length).slice(0, 10),
    artists: [...artists.values()].sort((a, b) => b.minutes - a.minutes || b.who.length - a.who.length).slice(0, 5),
  }
}

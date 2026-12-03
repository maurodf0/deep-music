import { defineStore } from 'pinia'

import type { CollectionCard } from '../../../shared/music'
import router from '../router'
import { loadState, saveState } from '../services/storage'
import { useUiStore } from './ui'

/**
 * Nuove uscite degli artisti che ascolti: la prima volta si segnano tutte come
 * già viste; dopo, ogni uscita nuova arriva con un avviso.
 */
export const useReleasesStore = defineStore('releases', () => {
  let seen: Set<string> | null = null
  let loading: Promise<void> | null = null

  async function ensure() {
    if (seen) return
    loading ??= loadState<string[]>('releasesSeen').then((l) => {
      seen = l ? new Set(l) : null
    })
    await loading
  }

  async function check(items: (CollectionCard & { artist?: string })[]) {
    if (!items.length) return
    await ensure()
    if (!seen) {
      seen = new Set(items.map((i) => i.id))
      saveState('releasesSeen', [...seen])
      return
    }
    const fresh = items.filter((i) => !seen!.has(i.id))
    if (!fresh.length) return
    for (const i of fresh) seen.add(i.id)
    saveState('releasesSeen', [...seen].slice(-500))
    const first = fresh[0]
    const text = fresh.length === 1 ? `Nuova uscita${first.artist ? ` di ${first.artist}` : ''}: ${first.title}` : `${fresh.length} nuove uscite dei tuoi artisti`
    useUiStore().showToast(text, { icon: 'disc', action: { label: 'Apri', run: () => void router.push(fresh.length === 1 ? `/album/${first.id}` : '/home') } })
  }

  return { check }
})

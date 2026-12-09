/**
 * Diagnostica delle pagine e degli errori dell'interfaccia.
 *
 * Ogni riga va nel log del sistema (su Android: `adb logcat | grep deep-diag`)
 * e in un registro in memoria leggibile da Impostazioni → Aiuto e info.
 * Serve a capire sul telefono vero cosa succede quando una pagina resta vuota:
 * se c'è stato un errore JavaScript, se la pagina ha misure, quanto ci ha messo.
 */
import { ref } from 'vue-lynx'

export interface DiagLine {
  at: number
  text: string
}

const MAX = 120
export const diagLines = ref<DiagLine[]>([])

export function diag(text: string) {
  const line = { at: Date.now(), text }
  diagLines.value = [...diagLines.value.slice(-(MAX - 1)), line]
  try {
    console.log(`[deep-diag] ${text}`)
  } catch {
    /* console assente */
  }
}

/** testo da copiare e incollare (Aiuto e info → Diagnostica) */
export function diagText(): string {
  const t0 = diagLines.value[0]?.at ?? Date.now()
  return diagLines.value.map((l) => `+${((l.at - t0) / 1000).toFixed(2)}s ${l.text}`).join('\n')
}

/** Rettangolo di un elemento per id, per il registro (null se non risponde). */
export function rectOf(id: string): Promise<string> {
  return new Promise((resolve) => {
    let done = false
    const finish = (s: string) => {
      if (!done) {
        done = true
        resolve(s)
      }
    }
    try {
      lynx
        .createSelectorQuery()
        .select(`#${id}`)
        .invoke({
          method: 'boundingClientRect',
          params: {},
          success: (r: unknown) => {
            const b = r as { left?: number; top?: number; width?: number; height?: number } | null
            finish(b ? `${Math.round(b.width ?? -1)}x${Math.round(b.height ?? -1)}@${Math.round(b.left ?? 0)},${Math.round(b.top ?? 0)}` : 'null')
          },
          fail: (e: unknown) => finish(`fail ${JSON.stringify(e)}`),
        })
        .exec()
    } catch (e) {
      finish(`throw ${(e as Error)?.message}`)
    }
    setTimeout(() => finish('timeout'), 800)
  })
}

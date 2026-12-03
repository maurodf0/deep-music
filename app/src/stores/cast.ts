import { defineStore } from 'pinia'
import { ref } from 'vue-lynx'

import { onNativeEvent } from '../services/native'

export interface CastRoute {
  id: string
  name: string
  description: string
}

/** Chromecast: dispositivi trovati in rete e sessione attiva. */
export const useCastStore = defineStore('cast', () => {
  const available = ref(typeof NativeModules !== 'undefined' && !!NativeModules?.DeepCast)
  const casting = ref(false)
  const device = ref<string | null>(null)
  const routes = ref<CastRoute[]>([])
  const pickerOpen = ref(false)
  /** la ricerca dura da un po' senza risultati: si mostra un aiuto */
  const slow = ref(false)
  let slowTimer: ReturnType<typeof setTimeout> | null = null

  onNativeEvent('deepCast', (payload) => {
    const s = (typeof payload === 'string' ? JSON.parse(payload) : payload) as {
      available: boolean
      casting: boolean
      device: string | null
      routes: CastRoute[]
    }
    available.value = s.available
    casting.value = s.casting
    device.value = s.device
    routes.value = s.routes
  })

  const mod = () => (typeof NativeModules !== 'undefined' ? NativeModules?.DeepCast : undefined)

  function openPicker() {
    pickerOpen.value = true
    slow.value = false
    if (slowTimer) clearTimeout(slowTimer)
    slowTimer = setTimeout(() => (slow.value = true), 8000)
    mod()?.startScan()
  }
  function closePicker() {
    pickerOpen.value = false
    mod()?.stopScan()
  }
  function select(id: string) {
    mod()?.select(id)
    closePicker()
  }
  function disconnect() {
    mod()?.disconnect()
    closePicker()
  }

  return { available, casting, device, routes, pickerOpen, slow, openPicker, closePicker, select, disconnect }
})

import { createPinia } from 'pinia'
import { createApp } from 'vue-lynx'

import './styles/base.css'
import App from './App.vue'
import router from './router'
import { diag } from './services/diag'

const app = createApp(App)
app.use(createPinia())
app.use(router)
/*
 * Un errore durante il disegno di un componente in Vue non ferma l'app: il
 * componente resta semplicemente vuoto, senza che nessuno se ne accorga. Qui
 * finisce nel registro di diagnostica (logcat e Aiuto e info → Diagnostica).
 */
app.config.errorHandler = (err, instance, info) => {
  const name = (instance?.$options as { name?: string; __name?: string } | undefined)
  const where = name?.name ?? name?.__name ?? '?'
  const e = err as Error
  diag(`ERRORE in ${where} (${info}): ${e?.message ?? String(err)}${e?.stack ? `\n${e.stack.split('\n').slice(0, 4).join('\n')}` : ''}`)
}
router.push('/home')
app.mount()

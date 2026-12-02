import { createPinia } from 'pinia'
import { createApp } from 'vue-lynx'

import './styles/base.css'
import App from './App.vue'
import router from './router'

const app = createApp(App)
app.use(createPinia())
app.use(router)
router.push('/home')
app.mount()

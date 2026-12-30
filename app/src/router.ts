import { ref } from 'vue-lynx'
import { createMemoryHistory, createRouter } from 'vue-router'

import DevicesPage from './pages/DevicesPage.vue'
import AppearancePage from './pages/AppearancePage.vue'
import ArtistPage from './pages/ArtistPage.vue'
import CollectionPage from './pages/CollectionPage.vue'
import HomeEditPage from './pages/HomeEditPage.vue'
import BadgesPage from './pages/BadgesPage.vue'
import StoragePage from './pages/StoragePage.vue'
import HomePage from './pages/HomePage.vue'
import LibraryPage from './pages/LibraryPage.vue'
import CirclePage from './pages/CirclePage.vue'
import MemoriesPage from './pages/MemoriesPage.vue'
import MoodPage from './pages/MoodPage.vue'
import SearchPage from './pages/SearchPage.vue'
import SettingsPage from './pages/SettingsPage.vue'
import SettingsSectionPage from './pages/SettingsSectionPage.vue'
import StatsPage from './pages/StatsPage.vue'
import TvPage from './pages/TvPage.vue'
import UsagePage from './pages/UsagePage.vue'
import WrappedPage from './pages/WrappedPage.vue'

// Lynx non ha window.location / History API: si usa la memory history.
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/', redirect: '/home' },
    { path: '/home', component: HomePage, meta: { tab: '/home' } },
    { path: '/search', component: SearchPage, meta: { tab: '/search' } },
    { path: '/library', component: LibraryPage, meta: { tab: '/library' } },
    { path: '/stats', component: StatsPage, meta: { tab: '/stats' } },
    { path: '/home/edit', component: HomeEditPage },
    { path: '/stats/badges', component: BadgesPage },
    { path: '/settings', component: SettingsPage },
    { path: '/settings/appearance', component: AppearancePage },
    { path: '/settings/devices', component: DevicesPage },
    // statistiche dell'app: solo sul dispositivo del creatore (chiave in Aiuto e info)
    { path: '/settings/usage', component: UsagePage },
    { path: '/settings/tv', component: TvPage },
    { path: '/settings/:section(account|listening|help)', component: SettingsSectionPage, props: true },
    // indirizzi delle vecchie 7 sottopagine
    { path: '/settings/:old(playback|offline)', redirect: '/settings/listening' },
    { path: '/settings/lastfm', redirect: '/settings/account' },
    { path: '/settings/:old(data|about)', redirect: '/settings/help' },
    { path: '/album/:id', component: CollectionPage, props: (r) => ({ kind: 'album', id: r.params.id }) },
    { path: '/playlist/:id', component: CollectionPage, props: (r) => ({ kind: 'playlist', id: r.params.id }) },
    { path: '/local/:id', component: CollectionPage, props: (r) => ({ kind: 'local', id: r.params.id }) },
    { path: '/liked', component: CollectionPage, props: () => ({ kind: 'liked', id: 'liked' }) },
    { path: '/offline/space', component: StoragePage },
    { path: '/offline', component: CollectionPage, props: () => ({ kind: 'offline', id: 'offline' }) },
    { path: '/smart/:id', component: CollectionPage, props: (r) => ({ kind: 'smart', id: r.params.id }) },
    { path: '/circle', component: CirclePage },
    { path: '/memories', component: MemoriesPage },
    { path: '/wrapped', component: WrappedPage },
    { path: '/artist/:id', component: ArtistPage, props: true },
    { path: '/mood/:id', component: MoodPage, props: (r) => ({ id: r.params.id, params: r.query.params, title: r.query.title }) },
  ],
})

/** Ultima tab visitata: resta evidenziata anche nelle pagine di dettaglio. */
export const activeTab = ref('/home')
router.afterEach((to) => {
  if (typeof to.meta.tab === 'string') activeTab.value = to.meta.tab
})

export default router

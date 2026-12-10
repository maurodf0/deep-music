/**
 * Ultima versione pubblicata su GitHub: numero e link diretti ai pacchetti.
 * Prima del caricamento (o se GitHub non risponde) i link portano alla pagina
 * delle versioni, che c'è sempre.
 */
const REPO = 'maurodf0/deep-music'
const PAGE = `https://github.com/${REPO}/releases/latest`

export interface Downloads {
  version: string
  android: string
  tv: string
  wear: string
  windows: string
  mac: string
  ios: string
  size: { android?: string; tv?: string; wear?: string; windows?: string; mac?: string; ios?: string }
}

const mb = (n?: number) => (n ? `${Math.round(n / 1048576)} MB` : undefined)

export function useRelease() {
  const rel = useState<Downloads>('release', () => ({ version: '', android: PAGE, tv: PAGE, wear: PAGE, windows: PAGE, mac: PAGE, ios: PAGE, size: {} }))
  const loaded = useState('release-loaded', () => false)

  async function load() {
    if (loaded.value) return
    try {
      const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=10`, { headers: { Accept: 'application/vnd.github+json' } })
      if (!r.ok) return
      type Asset = { name: string; browser_download_url: string; size: number }
      const list = ((await r.json()) as { tag_name?: string; draft?: boolean; prerelease?: boolean; assets?: Asset[] }[]).filter((x) => !x.draft && !x.prerelease)
      const j = list[0]
      if (!j) return
      const a = j.assets ?? []
      // nomi esatti: telefono = Deep-Music-<v>.apk, senza -tv né -wear
      const apk = a.find((x) => /^Deep-Music-[\d.]+\.apk$/i.test(x.name))
      const tv = a.find((x) => /-tv\.apk$/i.test(x.name))
      const wear = a.find((x) => /-wear\.apk$/i.test(x.name))
      const exe = a.find((x) => /setup.*\.exe$/i.test(x.name))
      const dmg = a.find((x) => /arm64\.dmg$/i.test(x.name))
      // l'.ipa è allegato dopo la release dal workflow iOS: se manca, vale l'ultimo disponibile
      const ipa = list.flatMap((x) => x.assets ?? []).find((x) => /\.ipa$/i.test(x.name))
      rel.value = {
        version: (j.tag_name ?? '').replace(/^v/, ''),
        android: apk?.browser_download_url ?? PAGE,
        tv: tv?.browser_download_url ?? PAGE,
        wear: wear?.browser_download_url ?? PAGE,
        windows: exe?.browser_download_url ?? PAGE,
        mac: dmg?.browser_download_url ?? PAGE,
        ios: ipa?.browser_download_url ?? PAGE,
        size: { android: mb(apk?.size), tv: mb(tv?.size), wear: mb(wear?.size), windows: mb(exe?.size), mac: mb(dmg?.size), ios: mb(ipa?.size) },
      }
      loaded.value = true
    } catch {
      /* offline o limite di GitHub: restano i link alla pagina delle versioni */
    }
  }
  return { rel, load, page: PAGE }
}

export type Platform = 'android' | 'tv' | 'wear' | 'ios' | 'windows' | 'mac' | 'other'
export function detectPlatform(): Platform {
  const ua = navigator.userAgent
  if (/Android/i.test(ua)) return 'android'
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios'
  if (/Windows/i.test(ua)) return 'windows'
  if (/Macintosh|Mac OS X/i.test(ua)) return 'mac'
  return 'other'
}

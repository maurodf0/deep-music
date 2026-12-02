import { networkInterfaces } from 'node:os'

import { pluginQRCode } from '@lynx-js/qrcode-rsbuild-plugin'
import { defineConfig } from '@lynx-js/rspeedy'
import { pluginVueLynx } from 'vue-lynx/plugin'

/**
 * URL del bridge (cartella ../bridge). In sviluppo il bridge gira sullo stesso
 * Mac del dev server, quindi usiamo l'IP di rete locale: così il telefono con
 * LynxExplorer lo raggiunge senza configurazione. Si può forzare con
 * BRIDGE_URL=http://… pnpm dev, e cambiare a runtime da Impostazioni.
 */
function defaultBridgeUrl(): string {
  if (process.env.BRIDGE_URL) return process.env.BRIDGE_URL
  const lan = Object.values(networkInterfaces())
    .flat()
    .find((i) => i && i.family === 'IPv4' && !i.internal)?.address
  return `http://${lan ?? 'localhost'}:8787`
}

export default defineConfig({
  environments: {
    lynx: {},
    web: {},
  },
  source: {
    entry: { main: './src/index.ts' },
    define: {
      __BRIDGE_URL__: JSON.stringify(defaultBridgeUrl()),
    },
  },
  plugins: [
    pluginQRCode({
      schema(url) {
        // fullscreen + barra di stato scura in LynxExplorer
        return `${url}?fullscreen=true&bar_color=000000&back_button_style=light`
      },
    }),
    pluginVueLynx({
      optionsApi: false,
      enableCSSInlineVariables: true,
      enableCSSInheritance: true,
    }),
  ],
})

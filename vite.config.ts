import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import * as esbuild from 'esbuild'
import { fileURLToPath } from 'node:url'

const root = (path: string) => fileURLToPath(new URL(path, import.meta.url))

async function standaloneSource() {
  const result = await esbuild.build({
    absWorkingDir: fileURLToPath(new URL('.', import.meta.url)),
    entryPoints: [fileURLToPath(new URL('./src/engine/standalone.ts', import.meta.url))],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    write: false,
    legalComments: 'none',
    logLevel: 'silent',
  })
  const file = result.outputFiles?.[0]
  if (!file?.text.includes('__strataBoot')) throw Error('Standalone bundle was empty')
  return file.text
}

function standalonePlugin(): Plugin {
  return {
    name: 'strata-standalone',
    configureServer(server) {
      const base = server.config.base === '/' ? '' : server.config.base.replace(/\/$/, '')
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== `${base}/standalone.js`) return next()
        standaloneSource().then(code => {
          res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
          res.setHeader('Cache-Control', 'no-store')
          res.end(code)
        }).catch(error => {
          res.statusCode = 500
          res.end(error instanceof Error ? error.message : 'Standalone bundle failed')
        })
      })
    },
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'standalone.js', source: await standaloneSource() })
    },
  }
}

export default defineConfig({
  base: process.env.PAGES_BASE ?? '/',
  plugins: [react(), tailwindcss(), standalonePlugin()],
  resolve: { alias: { '@': root('./src') } },
  build: {
    chunkSizeWarningLimit: 1400,
    rollupOptions: {
      input: { site: root('./index.html'), editor: root('./editor/index.html') },
      output: {
        manualChunks(id) {
          if (id.includes('@dimforge/rapier')) return 'physics'
          if (id.includes('/loaders/GLTFLoader') || id.includes('BufferGeometryUtils') || id.includes('/engine/gltf.ts')) return 'model-import'
          if (id.includes('OrbitControls') || id.includes('TransformControls')) return 'editor-controls'
          if (id.includes('node_modules/three/examples')) return 'three-addons'
          if (id.includes('node_modules/three/')) return 'three'
          if (id.includes('node_modules/lucide/')) return 'icons'
        },
      },
    },
  },
})

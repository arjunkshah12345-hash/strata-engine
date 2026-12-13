import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

const root = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  base: process.env.PAGES_BASE ?? '/',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': root('./src') } },
  build: {
    chunkSizeWarningLimit: 1400,
    rollupOptions: {
      input: { site: root('./index.html'), editor: root('./editor/index.html') },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/examples')) return 'three-addons'
          if (id.includes('node_modules/three/')) return 'three'
          if (id.includes('node_modules/lucide/')) return 'icons'
        },
      },
    },
  },
})

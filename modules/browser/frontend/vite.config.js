import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { accentBootPlugin } from '@myprout/ui/vite'

// Le module est servi sous /browser/ (voir proxy/Caddyfile)
export default defineConfig({
  base: '/browser/',
  plugins: [vue(), accentBootPlugin()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    dedupe: ['vue'],
  },
  server: {
    port: 5176,
    proxy: {
      '/api/browser': { target: process.env.VITE_BROWSER_API ?? 'http://127.0.0.1:3004', changeOrigin: true },
      '/api/core': { target: process.env.VITE_CORE_API ?? 'http://127.0.0.1:3000', changeOrigin: true },
    },
  },
})

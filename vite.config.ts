import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_')
  const gasUrl = mode === 'public' ? '' : env.VITE_GAS_URL || ''

  return {
  define: { 'import.meta.env.VITE_GAS_URL': JSON.stringify(gasUrl) },
  plugins: [react(), tailwindcss(), VitePWA({
    registerType: 'autoUpdate',
    includeAssets: ['favicon.svg'],
    manifest: {
      name: 'โปรแกรมจัดตารางเวร', short_name: 'ตารางเวร', description: 'โปรแกรมจัดตารางเวรประจำเดือน ใช้งานได้แม้ออฟไลน์',
      theme_color: '#0284c7', background_color: '#f8fafc', display: 'standalone', orientation: 'portrait',
      start_url: '/', lang: 'th',
      icons: [{ src: '/pwa.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }]
    },
    workbox: { navigateFallback: '/index.html', globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'], runtimeCaching: [{ urlPattern: /^https:\/\/date\.nager\.at\/api\//, handler: 'NetworkFirst', options: { cacheName: 'thai-holidays', expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 } } }] }
  })]
  }
})

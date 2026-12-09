/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * 데이터 모드 (VITE_DATA_MODE)
 * - mock   : seed 가짜 데이터 + localStorage (npm run dev, npm run build:mock, 테스트)
 * - worker : Cloudflare Worker API (npm run build = 운영, npm run dev:worker = 로컬 Worker 연결)
 * 운영 빌드(production)는 worker 만 허용 — 목업 어댑터·seed·프로토타입 계정이 번들에 들어가지 않는다.
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const dataMode = env.VITE_DATA_MODE || (mode === 'production' || mode === 'worker-dev' ? 'worker' : 'mock')
  if (dataMode !== 'mock' && dataMode !== 'worker') throw new Error(`VITE_DATA_MODE 는 mock 또는 worker 예요: ${dataMode}`)
  if (mode === 'production' && dataMode !== 'worker')
    throw new Error('운영 빌드(npm run build)는 VITE_DATA_MODE=worker 만 가능해요. 목업 빌드는 npm run build:mock')
  const apiBase = env.VITE_API_BASE || (mode === 'worker-dev' ? 'http://127.0.0.1:8787' : '')
  if (mode === 'production' && !apiBase) throw new Error('운영 빌드에는 VITE_API_BASE(Worker 주소, 예: https://ukulele-api.<계정>.workers.dev)가 필요해요')

  return {
    // GitHub Pages 하위 경로에서도 동작하도록 상대 경로 (HashRouter와 함께 사용)
    base: './',
    define: {
      'import.meta.env.VITE_DATA_MODE': JSON.stringify(dataMode),
      'import.meta.env.VITE_API_BASE': JSON.stringify(apiBase),
    },
    resolve: {
      alias: {
        '@data-impl': fileURLToPath(new URL(dataMode === 'worker' ? './src/data/workerAdapter.ts' : './src/data/mockAdapter.ts', import.meta.url)),
      },
    },
    build: {
      // 운영 결과물(dist)은 production 만. 목업·로컬 Worker 확인용 빌드는 따로
      outDir: mode === 'production' ? 'dist' : dataMode === 'mock' ? 'dist-mock' : 'dist-dev',
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['logo.png', 'apple-touch-icon.png'],
        // DECISION: D4 — 앱 이름 기본값 "KIMSISO Ukulele"
        manifest: {
          name: 'KIMSISO Ukulele',
          short_name: 'KIMSISO',
          lang: 'ko',
          start_url: './',
          scope: './',
          display: 'standalone',
          theme_color: '#FFFFFF',
          background_color: '#FFFFFF',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
      }),
    ],
    test: {
      include: ['src/**/*.test.ts', 'worker/**/*.test.ts'],
      environment: 'node',
    },
  }
})

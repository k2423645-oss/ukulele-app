/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * 데이터 모드 (VITE_DATA_MODE)
 * - mock   : seed 가짜 데이터 + localStorage (npm run dev, npm run build:mock, 테스트)
 * - github : GitHub 전용 모드 — 공개 저장소의 암호화 파일 (SPEC 2·3·7장)
 *            npm run build = 운영 / npm run dev:github = 가짜 GitHub(npm run fake-github)로 로컬 확인
 * 운영 빌드(production)는 github 만 허용 — 목업 어댑터·seed·프로토타입 계정이 번들에 들어가지 않는다.
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const localGithub = mode === 'github-dev'
  const dataMode = env.VITE_DATA_MODE || (mode === 'production' || localGithub ? 'github' : 'mock')
  if (dataMode !== 'mock' && dataMode !== 'github') throw new Error(`VITE_DATA_MODE 는 mock 또는 github 예요: ${dataMode}`)
  if (mode === 'production' && dataMode !== 'github')
    throw new Error('운영 빌드(npm run build)는 VITE_DATA_MODE=github 만 가능해요. 목업 빌드는 npm run build:mock')
  // 데이터 저장소 "owner/ukulele-data" 와 GitHub 주소 (로컬 확인 때만 가짜 서버)
  const fake = 'http://127.0.0.1:8788'
  const dataRepo = env.VITE_DATA_REPO || (localGithub ? 'dev/ukulele-data' : '')
  const githubApi = env.VITE_GITHUB_API || (localGithub ? fake : 'https://api.github.com')
  const githubRaw = env.VITE_GITHUB_RAW || (localGithub ? `${fake}/raw` : 'https://raw.githubusercontent.com')
  // 신청곡 Apps Script 웹 앱 주소 (공개돼도 됨, SPEC 7.5). 비어 있으면 신청곡 탭은 "준비 중"
  const requestsUrl = env.VITE_REQUESTS_URL || (localGithub ? 'http://127.0.0.1:8789/exec' : '')
  if (mode === 'production' && !dataRepo) throw new Error('운영 빌드에는 VITE_DATA_REPO(데이터 저장소, 예: owner/ukulele-data)가 필요해요')

  return {
    // GitHub Pages 하위 경로에서도 동작하도록 상대 경로 (HashRouter와 함께 사용)
    base: './',
    define: {
      'import.meta.env.VITE_DATA_MODE': JSON.stringify(dataMode),
      'import.meta.env.VITE_DATA_REPO': JSON.stringify(dataRepo),
      'import.meta.env.VITE_GITHUB_API': JSON.stringify(githubApi),
      'import.meta.env.VITE_GITHUB_RAW': JSON.stringify(githubRaw),
      'import.meta.env.VITE_REQUESTS_URL': JSON.stringify(requestsUrl),
    },
    resolve: {
      alias: {
        '@data-impl': fileURLToPath(new URL(dataMode === 'github' ? './src/data/githubAdapter.ts' : './src/data/mockAdapter.ts', import.meta.url)),
      },
    },
    build: {
      // 운영 결과물(dist)은 production 만. 목업·로컬 GitHub 확인용 빌드는 따로
      outDir: mode === 'production' ? 'dist' : dataMode === 'mock' ? 'dist-mock' : 'dist-dev',
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        // 오프라인에서도 보이도록 미리 저장 (manifest 아이콘 3개는 플러그인이 자동으로 포함)
        includeAssets: ['logo.png', 'favicon.ico', 'favicon-32.png', 'apple-touch-icon.png'],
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
      include: ['src/**/*.test.ts', 'tools/**/*.test.mjs'],
      environment: 'node',
    },
  }
})

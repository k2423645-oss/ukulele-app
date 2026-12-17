import { defineConfig } from '@playwright/test'

// GitHub 전용 모드 E2E (npm run e2e:github): 가짜 GitHub(빈 저장소) + 가짜 신청곡 서버 + GitHub 모드로 빌드한 앱. 진짜 토큰 불필요.
export const GH = {
  app: 'http://127.0.0.1:5198',
  github: 'http://127.0.0.1:8788',
  requests: 'http://127.0.0.1:8789', // 가짜 신청곡 서버 (tools/apps-script/Code.gs 그대로 실행)
  requestsKey: 'fake-requests-admin-key-0123456789',
  token: 'fake-dev-token-0123456789',
  adminId: 'teacher',
  adminPassword: 'correct horse 1',
}

export default defineConfig({
  testDir: 'e2e-github',
  workers: 1, // 가짜 GitHub 상태를 공유
  timeout: 60_000,
  use: { baseURL: GH.app, viewport: { width: 375, height: 812 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul' },
  webServer: [
    { command: 'node tools/fake-github.mjs', url: `${GH.github}/__test/log`, reuseExistingServer: false },
    { command: 'node tools/fake-apps-script.mjs', url: `${GH.requests}/__test/rows`, reuseExistingServer: false },
    {
      command: 'npx vite build --mode github-dev && npx vite preview --mode github-dev --host 127.0.0.1 --port 5198 --strictPort',
      url: GH.app,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})

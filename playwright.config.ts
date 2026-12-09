import { defineConfig } from '@playwright/test'

// 개발 중인 `npm run dev`(5173)와 겹치지 않도록, 빌드 결과물을 테스트 전용 포트의 preview 서버로 띄운다.
const PORT = 5199

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 375, height: 812 },
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  },
  webServer: {
    command: `npm run build:mock && npx vite preview --mode mock --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
})

import { defineConfig } from '@playwright/test'
import { pbkdf2Sync, randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

// Worker 통합 확인 (npm run e2e:worker): 가짜 GitHub + wrangler dev + Worker 모드 앱. 진짜 토큰 불필요.
// 테스트용 값은 .wrangler/ (gitignore) 에 매번 새로 만든다. 운영 값과 무관.
export const E2E = {
  app: 'http://127.0.0.1:5198',
  api: 'http://127.0.0.1:8787',
  github: 'http://127.0.0.1:8788',
  adminId: 'admin',
  adminPassword: 'e2e-admin-password',
}

// Playwright 는 이 파일을 테스트 프로세스에서도 다시 읽는다 → 준비는 처음 한 번만 (값은 환경 변수로 물려줌)
// KV(로그인 잠금)는 실행마다 새 폴더를 써서 이전 실행 기록과 섞이지 않게 한다 (지우지 않음)
if (!process.env.UKULELE_E2E_STATE) {
  process.env.UKULELE_E2E_STATE = `.wrangler/e2e-state-${Date.now()}`
  const salt = randomBytes(16)
  const hash = `pbkdf2-sha256:100000:${salt.toString('base64')}:${pbkdf2Sync(E2E.adminPassword, salt, 100000, 32, 'sha256').toString('base64')}`
  mkdirSync('.wrangler', { recursive: true })
  writeFileSync(
    '.wrangler/e2e.env',
    [
      `GITHUB_API=${E2E.github}`,
      'GITHUB_TOKEN=fake-dev-token',
      'DATA_REPO=dev/ukulele-data',
      'DATA_BRANCH=main',
      `ADMIN_ID=${E2E.adminId}`,
      `ADMIN_PASSWORD_HASH=${hash}`,
      `JWT_SECRET=${randomBytes(32).toString('hex')}`,
      `ALLOWED_ORIGIN=${E2E.app}`,
    ].join('\n') + '\n',
  )
}
const STATE_DIR = process.env.UKULELE_E2E_STATE

export default defineConfig({
  testDir: 'e2e-worker',
  workers: 1, // 가짜 GitHub 상태를 공유
  use: { baseURL: E2E.app, viewport: { width: 375, height: 812 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul' },
  webServer: [
    { command: 'node worker/dev/fake-github.mjs', url: `${E2E.github}/__test/log`, reuseExistingServer: false },
    {
      // --env-file 은 절대 경로로 (상대 경로는 wrangler.toml 위치 기준이라 못 찾음)
      command: `npx wrangler dev --config worker/wrangler.toml --port 8787 --ip 127.0.0.1 --env-file "${resolve('.wrangler/e2e.env')}" --persist-to ${STATE_DIR}`,
      url: `${E2E.api}/api/settings`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: 'npx vite build --mode worker-dev && npx vite preview --mode worker-dev --host 127.0.0.1 --port 5198 --strictPort',
      url: E2E.app,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})

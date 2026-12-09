import { expect, test, type Page } from '@playwright/test'
import { E2E } from '../playwright.worker.config'

// 체크리스트 5 — Worker 통합 (SPEC 3장·7장, 완료 기준 1·2·3). 가짜 GitHub + wrangler dev
const gh = (page: Page, path: string, data?: unknown) =>
  data === undefined ? page.request.get(`${E2E.github}${path}`) : page.request.post(`${E2E.github}${path}`, { data })
const ghLog = async (page: Page) => (await (await gh(page, '/__test/log')).json()) as string[]

async function login(page: Page, id: string, pw: string) {
  await page.goto('/#/login')
  await page.getByLabel('아이디').fill(id)
  await page.getByLabel('비밀번호').fill(pw)
  await page.getByRole('button', { name: '로그인' }).click()
}
const token = (page: Page) => page.evaluate(() => localStorage.getItem('ukulele:token') ?? sessionStorage.getItem('ukulele:token'))

test.beforeEach(async ({ page }) => {
  await gh(page, '/__test/reset', {})
})

test('완료 기준 1: 학생 김하은 로그인 → 네트워크 응답 어디에도 다른 학생 정보 없음', async ({ page }) => {
  const bodies: string[] = []
  page.on('response', async (r) => {
    if (r.url().startsWith(E2E.api)) bodies.push(`${r.url()}\n${await r.text().catch(() => '')}`)
  })
  await login(page, '김하은', '0001')
  await expect(page).toHaveURL(/#\/student$/)
  await expect(page.getByText('수업 횟수', { exact: true }).locator('..')).toContainText('15회')
  for (const name of ['일정', '레슨곡', '내 기록']) {
    await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('link', { name, exact: true }).click()
    await expect(page.getByRole('main')).toBeVisible()
  }
  await page.waitForLoadState('networkidle')
  const all = bodies.join('\n')
  expect(bodies.some((b) => b.includes('/api/bootstrap'))).toBe(true)
  // ID 는 따옴표까지 ("series_002" 안의 s_002 오탐 방지)
  for (const leak of ['이준호', '"s_002"', '"s_003"', 'privateNote', '비공개 메모', '"pin"', '"phone"', '"guardianPhone"', '"memo":"가짜', '이준호 전용']) {
    expect(all, `응답에 "${leak}" 가 있으면 안 돼요`).not.toContain(leak)
  }
})

test('완료 기준 2: 학생 토큰으로 쓰기 API → 403, 토큰 없으면 401, 위조 토큰 401', async ({ page }) => {
  await login(page, '김하은', '0001')
  await expect(page).toHaveURL(/#\/student$/)
  const t = await token(page)
  const draft = { mode: 'individual', studentIds: ['s_001'], groupId: null, date: '2026-12-20', start: '10:00', durationMin: 50, location: '', memo: '', repeat: { kind: 'none', weekdays: [], end: { type: 'count', count: 1 } } }
  const asStudent = await page.request.post(`${E2E.api}/api/sessions/bulk`, { headers: { Authorization: `Bearer ${t}` }, data: { draft } })
  expect(asStudent.status()).toBe(403)
  expect((await asStudent.json()).error.code).toBe('FORBIDDEN')
  for (const [m, path] of [['GET', '/api/export'], ['PATCH', '/api/settings'], ['DELETE', '/api/students/s_002'], ['POST', '/api/students/s_002/reset-pin']] as const) {
    const r = await page.request.fetch(`${E2E.api}${path}`, { method: m, headers: { Authorization: `Bearer ${t}` }, data: {} })
    expect(r.status(), `${m} ${path}`).toBe(403)
  }
  expect((await page.request.post(`${E2E.api}/api/sessions/bulk`, { data: { draft } })).status()).toBe(401)
  const [h, , s] = t!.split('.')
  const forged = Buffer.from(JSON.stringify({ sub: 'admin', role: 'admin', iat: 0, exp: 9e9 })).toString('base64url')
  expect((await page.request.get(`${E2E.api}/api/export`, { headers: { Authorization: `Bearer ${h}.${forged}.${s}` } })).status()).toBe(401)
  expect(await ghLog(page)).toEqual([]) // 아무것도 저장되지 않음
})

test('완료 기준 3: 같은 아이디 5회 실패 → 15분 잠금 (KV), 맞는 비밀번호도 거부', async ({ page }) => {
  for (let i = 1; i <= 4; i++) {
    await login(page, '이준호', '9999')
    await expect(page.getByRole('alert')).toContainText(`아이디 또는 비밀번호가 맞지 않아요 (${i}/5)`)
  }
  await login(page, '이준호', '9999')
  await expect(page.getByRole('alert')).toContainText('15분 뒤에 다시 시도해 주세요')
  await login(page, '이준호', '0002')
  await expect(page.getByRole('alert')).toContainText('15분 뒤에 다시 시도해 주세요')
  // 없는 아이디도 같은 안내 (아이디 존재 여부를 알려주지 않음)
  await login(page, '없는사람', '0000')
  await expect(page.getByRole('alert')).toContainText('아이디 또는 비밀번호가 맞지 않아요 (1/5)')
})

test('관리자: 로그인 → 일정 추가가 GitHub 커밋 1개로 저장, 새로고침 후 유지, 비밀번호 해시는 응답에 없음', async ({ page }) => {
  const bodies: string[] = []
  page.on('response', async (r) => {
    if (r.url().includes('/api/bootstrap')) bodies.push(await r.text().catch(() => ''))
  })
  await login(page, E2E.adminId, E2E.adminPassword)
  await expect(page).toHaveURL(/#\/admin$/)
  await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('link', { name: '일정', exact: true }).click()
  await page.getByRole('button', { name: '일정 추가' }).click()
  const sheet = page.getByRole('dialog', { name: '일정 추가' })
  await sheet.getByRole('button', { name: '이준호', exact: true }).click()
  await sheet.getByLabel('날짜', { exact: true }).fill('2026-12-21')
  await sheet.getByRole('radio', { name: '매주' }).click()
  await sheet.getByLabel('반복 횟수').fill('3')
  await sheet.getByRole('button', { name: '일정 추가' }).click()
  await expect(page.getByRole('status').filter({ hasText: '일정 3건을 추가했어요' })).toBeVisible()
  expect(await ghLog(page)).toEqual(['[app] 일정 3건 추가: 이준호'])
  const sessions = JSON.parse(await (await gh(page, '/__test/file?path=data/sessions.json')).text())
  expect(sessions.filter((s: { date: string }) => ['2026-12-21', '2026-12-28', '2027-01-04'].includes(s.date))).toHaveLength(3)

  await page.reload()
  await page.getByRole('grid').getByRole('button', { name: /^12월 21일.*수업 1건/ }).waitFor()
  expect(bodies.length).toBeGreaterThan(0)
  for (const b of bodies) expect(b).not.toContain('"salt"')
  // 운영(Worker) 모드에는 샘플 데이터 초기화가 없음
  await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('link', { name: '설정', exact: true }).click()
  await expect(page.getByRole('button', { name: '백업 내보내기 (JSON)' })).toBeVisible()
  await expect(page.getByRole('button', { name: '샘플 데이터로 초기화' })).toHaveCount(0)
})

test('sha 충돌: 그사이 다른 커밋이 생겨도 다시 읽어 저장, 3번 연속이면 안내', async ({ page }) => {
  await login(page, E2E.adminId, E2E.adminPassword)
  await expect(page).toHaveURL(/#\/admin$/)
  await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('link', { name: '학생', exact: true }).click()
  await page.getByRole('list', { name: '학생 목록' }).getByRole('link', { name: /^이준호 남성/ }).click()

  await gh(page, '/__test/conflict', { n: 1 }) // 1번 충돌 → 재시도 성공
  await page.getByRole('button', { name: '+ 충전' }).click()
  await page.getByRole('dialog', { name: '회차 충전' }).getByRole('button', { name: '+10회 충전' }).click()
  await expect(page.getByRole('status').filter({ hasText: '10회 충전했어요' })).toBeVisible()
  expect(await ghLog(page)).toEqual(['(다른 곳에서 저장)', '[app] 회차 충전: 이준호 +10회'])
  await expect(page.getByText('잔여 회차', { exact: true }).locator('..')).toContainText('14회')

  await gh(page, '/__test/conflict', { n: 3 }) // 3번 연속 충돌 → 포기하고 안내, 저장 안 됨
  await page.getByRole('button', { name: '+ 충전' }).click()
  await page.getByRole('dialog', { name: '회차 충전' }).getByRole('button', { name: '+10회 충전' }).click()
  await expect(page.getByRole('alert').filter({ hasText: '다른 곳에서 동시에 저장하고 있어요' })).toBeVisible()
  expect((await ghLog(page)).filter((m) => m.startsWith('[app]'))).toHaveLength(1)
})

test('잘못된 토큰 → 로그인 화면, CORS 는 앱 주소만, 설정은 로그인 전에도', async ({ page }) => {
  await page.goto('/#/login')
  await page.evaluate(() => localStorage.setItem('ukulele:token', 'not-a-jwt'))
  await page.goto('/#/admin')
  await expect(page).toHaveURL(/#\/login$/)
  await expect(page.getByRole('heading', { name: 'KIMSISO Ukulele' })).toBeVisible() // /api/settings (로그인 전)

  const ok = await page.request.fetch(`${E2E.api}/api/login`, { method: 'OPTIONS', headers: { Origin: E2E.app } })
  expect(ok.headers()['access-control-allow-origin']).toBe(E2E.app)
  const bad = await page.request.fetch(`${E2E.api}/api/login`, { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } })
  expect(bad.headers()['access-control-allow-origin']).toBeUndefined()
})

import { expect, test, type Browser, type Page } from '@playwright/test'
import { readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { GH } from '../playwright.github.config'
import { typeHangul } from '../e2e/ime'

// GitHub 전용 모드 (SPEC 2·3·7장): 가져오기 → 관리자 저장 → 학생 로그인, 공개 저장소 평문 검사
const SEED = resolve('seed')
const seedFiles = readdirSync(SEED).filter((f) => f.endsWith('.json')).map((f) => join(SEED, f))

const fake = async <T,>(page: Page, path: string, data?: unknown): Promise<T> =>
  (await (data === undefined ? page.request.get(`${GH.github}${path}`) : page.request.post(`${GH.github}${path}`, { data }))).json()
const files = (page: Page) => fake<string[]>(page, '/__test/files')
const lastChange = (page: Page) => fake<{ changed: string[]; added: string[]; removed: string[] }>(page, '/__test/last-change')
const noHorizontalScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
const toast = (page: Page, text: string | RegExp) => expect(page.getByRole('status').filter({ hasText: text })).toBeVisible({ timeout: 15_000 })
/** 상단 저장 상태가 "저장됨"이 될 때까지 (업로드는 백그라운드라 GitHub 를 확인하기 전에 기다린다) */
const saveStatus = (page: Page) => page.getByRole('status', { name: '저장 상태' })
const synced = (page: Page) => expect(saveStatus(page)).toHaveText(/저장됨/, { timeout: 15_000 })
/** 하단 탭 이동 — 관리자 "설정"은 헤더 오른쪽 톱니바퀴 */
const tab = (page: Page, name: string) =>
  name === '설정'
    ? page.getByRole('banner').getByRole('link', { name: '설정' }).click()
    : page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('link', { name, exact: true }).click()

async function login(page: Page, id: string, pw: string) {
  await page.goto('/#/login')
  await page.getByLabel('아이디').fill(id)
  await page.getByLabel('비밀번호').fill(pw)
  await page.getByRole('button', { name: '로그인' }).click()
}
const logout = (page: Page) => page.getByRole('button', { name: '로그아웃' }).first().click()

/** 처음 설정: 관리자 계정·토큰 입력 + (기본) 빈 데이터 또는 변환기 결과(seed 가짜 데이터) → 암호화 업로드 */
async function setupRepo(page: Page, source: 'import' | 'empty' = 'import') {
  await page.goto('/#/login')
  await expect(page.getByText('아직 처음 설정을 하지 않았어요.')).toBeVisible()
  await page.getByRole('link', { name: '선생님: 처음 설정하기' }).click()
  await page.getByLabel('관리자 아이디').fill(GH.adminId)
  await page.getByLabel(/관리자 비밀번호/).fill(GH.adminPassword)
  await page.getByLabel('비밀번호 확인').fill(GH.adminPassword)
  await page.getByLabel('GitHub 토큰').fill(GH.token)
  await expect(page.getByRole('radio', { name: '빈 데이터로 시작' })).toHaveAttribute('aria-checked', 'true') // 기본값
  await expect(page.getByLabel('변환기 결과 파일 (JSON 7개)')).toHaveCount(0)
  if (source === 'import') {
    await page.getByRole('radio', { name: '엑셀 변환 파일 가져오기' }).click()
    await page.getByLabel('변환기 결과 파일 (JSON 7개)').setInputFiles(seedFiles)
    await expect(page.getByRole('status').filter({ hasText: '학생 3명' })).toBeVisible()
  }
  await page.getByRole('button', { name: '암호화해서 올리기' }).click()
  await expect(page.getByText('설정을 마쳤어요.')).toBeVisible({ timeout: 30_000 })
}

async function openStudent(page: Page, name: RegExp) {
  await tab(page, '학생')
  await page.getByRole('list', { name: '학생 목록' }).getByRole('link', { name }).click()
}
async function charge(page: Page) {
  await page.getByRole('button', { name: '+ 충전' }).click()
  await page.getByRole('dialog', { name: '회차 충전' }).getByRole('button', { name: '+10회 충전' }).click()
}

test.beforeEach(async ({ page }) => {
  await fake(page, '/__test/reset', {})
  await page.request.post(`${GH.requests}/__test/reset`, { data: {} })
})

test('전체 흐름: 처음 설정(가져오기) → 관리자 저장(바뀐 파일만) → 학생 로그인(자기 파일만)', async ({ page }) => {
  await setupRepo(page)
  const after = await files(page)
  expect(after.filter((f) => f.startsWith('students/'))).toHaveLength(3)
  expect(after).toEqual(expect.arrayContaining(['meta.json', 'admin.enc']))
  expect(after.every((f) => ['README.md', 'meta.json', 'admin.enc'].includes(f) || /^students\/[0-9a-f]{32}\.enc$/.test(f))).toBe(true)
  expect(await fake<string[]>(page, '/__test/log')).toEqual(['update data'])

  // 관리자 로그인 → 해독한 데이터로 화면
  await page.getByRole('link', { name: '로그인하러 가기' }).click()
  await login(page, GH.adminId, GH.adminPassword)
  await expect(page).toHaveURL(/#\/admin$/)
  await expect(page.getByRole('group', { name: /현황$/ }).getByRole('button', { name: /^레슨 완료/ })).toContainText('2')

  // 이준호 충전 → admin.enc + 이준호 파일만 바뀜 (한 커밋)
  await openStudent(page, /^이준호 남성/)
  await charge(page)
  await toast(page, '10회 충전했어요')
  await synced(page)
  const ch = await lastChange(page)
  expect(ch.added).toEqual([])
  expect(ch.removed).toEqual([])
  expect(ch.changed).toHaveLength(2)
  expect(ch.changed).toContain('admin.enc')
  expect(await fake<string[]>(page, '/__test/log')).toEqual(['update data', 'update data'])
  await logout(page)

  // 학생 이준호: 토큰 없이 자기 파일만 내려받아 최신 잔여(14회) 확인
  const before = (await fake<string[]>(page, '/__test/requests')).length
  await login(page, '이준호', '0002')
  await expect(page).toHaveURL(/#\/student$/)
  await expect(page.getByRole('heading', { name: '이준호님, 안녕하세요' })).toBeVisible()
  await expect(page.getByText('잔여 회차', { exact: true }).locator('..')).toContainText('14회')
  for (const name of ['일정', '신청곡', '내 기록']) await tab(page, name)
  const reqs = (await fake<string[]>(page, '/__test/requests')).slice(before)
  const rawPaths = new Set(reqs.filter((r) => r.startsWith('GET /raw/')).map((r) => r.replace(/^GET \/raw\/[^/]+\/[^/]+\/[^/]+\//, '')))
  expect(rawPaths.has('admin.enc')).toBe(false)
  expect([...rawPaths].filter((p) => p.startsWith('students/'))).toHaveLength(1)
  expect(reqs.some((r) => !r.startsWith('GET '))).toBe(false) // 학생은 쓰기 요청 없음
  await logout(page)

  // 틀린 비밀번호 = 파일이 없음
  await login(page, '김하은', '9999')
  await expect(page.getByRole('alert')).toContainText('아이디 또는 비밀번호가 맞지 않아요')
  await login(page, '김하은', '0001')
  await expect(page.getByText('수업 횟수', { exact: true }).locator('..')).toContainText('15회')
})

test('공개 저장소 검사: 모든 커밋·파일에 평문 이름·연락처·코멘트 없음, 커밋 메시지는 "update data"', async ({ page }) => {
  await setupRepo(page)
  await page.getByRole('link', { name: '로그인하러 가기' }).click()
  await login(page, GH.adminId, GH.adminPassword)
  await openStudent(page, /^이준호 남성/)
  await charge(page)
  await toast(page, '10회 충전했어요')
  await synced(page)

  const { blobs, messages } = await fake<{ blobs: { path: string; content: string }[]; messages: string[] }>(page, '/__test/all-blobs')
  expect(messages.filter((m) => m !== 'Initial commit').every((m) => m === 'update data')).toBe(true)
  const forbidden = ['김하은', '이준호', '010-0000', '스트로크', '박자를', '작업실', '오버 더 레인보우', '토요 합주반', '"s_001"', 'privateNote', '비공개 메모', GH.adminId, '0001']
  const data = blobs.filter((b) => b.path !== 'README.md')
  expect(data.length).toBeGreaterThan(5)
  for (const b of data) {
    for (const s of forbidden) expect(b.content, `${b.path} 에 "${s}"`).not.toContain(s)
    if (b.path.endsWith('.enc')) {
      // 암호문을 base64 로 풀어도 평문이 보이지 않아야 함 (실수로 인코딩만 하고 올리는 경우 방지)
      const f = JSON.parse(b.content) as { v: number; alg: string; iv: string; ct: string }
      expect(f).toMatchObject({ v: 1, alg: 'AES-GCM' })
      const decoded = Buffer.from(f.ct, 'base64').toString('utf8')
      for (const s of ['김하은', '이준호', '010-0000', 'students', 'lessonLogs']) expect(decoded, `${b.path} 암호문`).not.toContain(s)
    }
  }
  const meta = JSON.parse(data.find((b) => b.path === 'meta.json')!.content)
  expect(Object.keys(meta).sort()).toEqual(['adminIdHash', 'format', 'kdf', 'salt'])
})

test('토큰 없는 기기는 읽기 전용 → 토큰 등록하면 저장', async ({ page, browser }) => {
  await setupRepo(page)
  // 다른 기기 (저장된 토큰 없음)
  const other = await (browser as Browser).newContext({ baseURL: GH.app, viewport: { width: 375, height: 812 } })
  const p2 = await other.newPage()
  await login(p2, GH.adminId, GH.adminPassword)
  await expect(p2).toHaveURL(/#\/admin$/)
  await expect(p2.getByText('이 기기는 읽기 전용이에요.')).toBeVisible()
  await openStudent(p2, /^이준호 남성/)
  await charge(p2)
  await expect(p2.getByRole('alert').filter({ hasText: '읽기 전용' })).toBeVisible()
  expect(await fake<string[]>(page, '/__test/log')).toEqual(['update data']) // 저장 안 됨
  await p2.getByRole('button', { name: '닫기' }).click() // 실패하면 시트는 열린 채로 남아 있음

  await tab(p2, '설정')
  await p2.getByRole('button', { name: '토큰 등록하기' }).click()
  await p2.getByLabel('GitHub 토큰', { exact: true }).fill(GH.token)
  await p2.getByRole('dialog', { name: 'GitHub 토큰 등록' }).getByRole('button', { name: '등록' }).click()
  await toast(p2, '이 기기에서 저장할 수 있어요')
  await openStudent(p2, /^이준호 남성/)
  await charge(p2)
  await toast(p2, '10회 충전했어요')
  await synced(p2)
  expect(await fake<string[]>(page, '/__test/log')).toEqual(['update data', 'update data'])
  // 토큰은 이 기기에 암호화해서만 보관
  const stored = await p2.evaluate(() => localStorage.getItem('gh:deviceToken'))
  expect(stored).not.toContain(GH.token)
  await other.close()
})

test('비밀번호 재설정 → 새 파일로 옮기고 옛 파일 삭제, 종료 학생 파일 삭제', async ({ page }) => {
  await setupRepo(page)
  await page.getByRole('link', { name: '로그인하러 가기' }).click()
  await login(page, GH.adminId, GH.adminPassword)
  await openStudent(page, /김하은/)
  await page.getByRole('button', { name: '비밀번호' }).click()
  await page.getByRole('button', { name: '임의 4자리로' }).click()
  const pinSheet = page.getByRole('dialog', { name: '비밀번호를 알려 주세요' })
  const pin = (await pinSheet.locator('p[aria-label^="비밀번호"]').innerText()).trim()
  await pinSheet.getByRole('button', { name: '확인' }).click()
  await synced(page)
  const ch = await lastChange(page)
  expect(ch.changed).toEqual(['admin.enc'])
  expect(ch.added).toHaveLength(1)
  expect(ch.removed).toHaveLength(1)
  // 관리자 화면에서 비밀번호를 다시 볼 수 있음
  await page.getByRole('button', { name: '보기' }).click()
  await expect(page.getByRole('main')).toContainText(pin)

  // 이준호2 종료 → 파일 삭제만
  await openStudent(page, /이준호2/)
  await page.getByRole('button', { name: '정보 수정' }).click()
  const sheet = page.getByRole('dialog', { name: '학생 정보 수정' })
  await sheet.getByRole('radio', { name: '종료' }).click()
  await sheet.getByRole('button', { name: '저장' }).click()
  await toast(page, '저장했어요')
  await synced(page)
  const ch2 = await lastChange(page)
  expect(ch2.removed).toHaveLength(1)
  expect(ch2.added).toEqual([])
  expect((await files(page)).filter((f) => f.startsWith('students/'))).toHaveLength(2)
  await logout(page)

  if (pin !== '0001') {
    await login(page, '김하은', '0001')
    await expect(page.getByRole('alert')).toContainText('맞지 않아요')
  }
  await login(page, '김하은', pin)
  await expect(page).toHaveURL(/#\/student$/)
  await logout(page)
  await login(page, '이준호2', '0003')
  await expect(page.getByRole('alert')).toContainText('맞지 않아요')
})

test('충돌: 그사이 다른 커밋이 있어도 최신본에 다시 적용해서 저장', async ({ page }) => {
  await setupRepo(page)
  await page.getByRole('link', { name: '로그인하러 가기' }).click()
  await login(page, GH.adminId, GH.adminPassword)
  await openStudent(page, /^이준호 남성/)
  await fake(page, '/__test/conflict', { n: 1 })
  await charge(page)
  await toast(page, '10회 충전했어요')
  await synced(page)
  expect(await fake<string[]>(page, '/__test/log')).toEqual(['update data', '(다른 곳에서 저장)', 'update data'])
  await expect(page.getByText('잔여 회차', { exact: true }).locator('..')).toContainText('14회')
})

test('연달아 저장: 이어지는 수정은 한 커밋으로, 저장 직후 다시 저장해도 "동시에 저장" 없이 바로 (GitHub ref 응답 60초 캐시)', async ({ page }) => {
  await setupRepo(page)
  await page.getByRole('link', { name: '로그인하러 가기' }).click()
  await login(page, GH.adminId, GH.adminPassword)
  await openStudent(page, /^이준호 남성/)
  await charge(page)
  await toast(page, '10회 충전했어요')
  await charge(page)
  await toast(page, '10회 충전했어요')
  await synced(page)
  expect(await fake<string[]>(page, '/__test/log')).toEqual(['update data', 'update data']) // 두 수정이 한 커밋
  // 저장 직후 또 저장 → 바로 됨. 요청은 tree·commit·ref 3개뿐 (최신 커밋을 다시 묻지 않음)
  const before = (await fake<string[]>(page, '/__test/requests')).length
  await charge(page)
  await toast(page, '10회 충전했어요')
  await synced(page)
  const reqs = (await fake<string[]>(page, '/__test/requests')).slice(before).filter((r) => !r.startsWith('GET /raw/') && !r.includes('/commits/main'))
  expect(reqs).toEqual(['POST /repos/dev/ukulele-data/git/trees', 'POST /repos/dev/ukulele-data/git/commits', 'PATCH /repos/dev/ukulele-data/git/refs/heads/main'])
  await expect(page.getByText('동시에 저장')).toHaveCount(0)
  expect(await fake<string[]>(page, '/__test/log')).toHaveLength(3)
  await expect(page.getByText('잔여 회차', { exact: true }).locator('..')).toContainText('34회')
  await logout(page)
  await login(page, '이준호', '0002')
  await expect(page.getByText('잔여 회차', { exact: true }).locator('..')).toContainText('34회')
})

test('화면은 즉시 반영, 업로드는 뒤에서: 저장 중… → 저장됨', async ({ page }) => {
  await setupRepo(page)
  await page.getByRole('link', { name: '로그인하러 가기' }).click()
  await login(page, GH.adminId, GH.adminPassword)
  await openStudent(page, /^이준호 남성/)
  await fake(page, '/__test/latency', { ms: 1500 }) // 느린 GitHub
  const t = Date.now()
  await charge(page)
  await toast(page, '10회 충전했어요')
  await expect(page.getByText('잔여 회차', { exact: true }).locator('..')).toContainText('14회')
  expect(Date.now() - t).toBeLessThan(1500) // 업로드를 기다리지 않음
  await expect(saveStatus(page)).toHaveText(/저장 중…/)
  expect(await fake<string[]>(page, '/__test/log')).toEqual(['update data'])
  await expect(saveStatus(page)).toHaveText(/저장됨/, { timeout: 20_000 })
  expect(await fake<string[]>(page, '/__test/log')).toEqual(['update data', 'update data'])
})

test('저장 실패 → 상단 "다시 시도" / 앱을 닫았다 열어도 대기 중인 수정을 이어서 저장 (닫을 때 경고)', async ({ page, context }) => {
  await setupRepo(page)
  await page.getByRole('link', { name: '로그인하러 가기' }).click()
  await login(page, GH.adminId, GH.adminPassword)
  await openStudent(page, /^이준호 남성/)

  // 1) 실패 → 다시 시도
  await fake(page, '/__test/fail', { n: 1 })
  await charge(page)
  await toast(page, '10회 충전했어요')
  await expect(saveStatus(page)).toHaveText(/저장 실패/, { timeout: 15_000 })
  await expect(page.getByText('잔여 회차', { exact: true }).locator('..')).toContainText('14회') // 화면은 그대로
  await saveStatus(page).getByRole('button', { name: /다시 시도/ }).click()
  await synced(page)
  expect(await fake<string[]>(page, '/__test/log')).toEqual(['update data', 'update data'])

  // 2) 올리지 못한 채 새로고침 → 경고, 다시 열면 이어서 저장
  await fake(page, '/__test/fail', { n: 100 })
  await charge(page)
  await toast(page, '10회 충전했어요')
  await expect(saveStatus(page)).toHaveText(/저장 실패/, { timeout: 15_000 })
  const stored = await page.evaluate(() => localStorage.getItem('gh:pending'))
  expect(stored).toBeTruthy()
  expect(stored).not.toContain('이준호') // 기기에도 암호화해서만
  const dialogs: string[] = []
  page.on('dialog', (d) => {
    dialogs.push(d.type())
    void d.accept()
  })
  await fake(page, '/__test/fail', { n: 0 })
  await page.reload()
  expect(dialogs).toContain('beforeunload')
  await synced(page)
  expect(await fake<string[]>(page, '/__test/log')).toHaveLength(3)
  await expect(page.getByText('잔여 회차', { exact: true }).locator('..')).toContainText('24회')

  // 3) 탭을 닫았다가 새로 열어 로그인 → 이어서 저장
  await fake(page, '/__test/fail', { n: 100 })
  await charge(page)
  await toast(page, '10회 충전했어요')
  await expect(saveStatus(page)).toHaveText(/저장 실패/, { timeout: 15_000 })
  await page.close()
  await fake(context.pages()[0] ?? (await context.newPage()), '/__test/fail', { n: 0 })
  const p2 = context.pages()[0] ?? (await context.newPage())
  await login(p2, GH.adminId, GH.adminPassword)
  await synced(p2)
  expect(await fake<string[]>(p2, '/__test/log')).toHaveLength(4)
  await openStudent(p2, /^이준호 남성/)
  await expect(p2.getByText('잔여 회차', { exact: true }).locator('..')).toContainText('34회')
  expect(await p2.evaluate(() => localStorage.getItem('gh:pending'))).toBeNull()
})

test('신청곡(구글 시트): 학생 신청 → 관리자 키 저장(admin.enc) → 목록·필터·학생별·상태·한마디·삭제 → 학생 화면 반영, GitHub 저장과 별개', async ({ page }) => {
  const rows = async () => (await (await page.request.get(`${GH.requests}/__test/rows`)).json()) as string[][]
  await setupRepo(page)
  await page.getByRole('link', { name: '로그인하러 가기' }).click()

  // 학생: 신청 (https 검사 → 신청) — GitHub 에는 아무것도 쓰지 않음
  await login(page, '김하은', '0001')
  await tab(page, '신청곡')
  await expect(page.getByText('아직 신청한 곡이 없어요.')).toBeVisible()
  const before = (await fake<string[]>(page, '/__test/requests')).length
  await page.getByLabel('곡', { exact: true }).fill('소문의 낙원')
  // 한글 조합 입력 중 포커스 유지 (자료실 제목 버그와 같은 문제 재발 방지)
  await typeHangul(page, page.getByLabel('아티스트 (선택)'), '악뮤')
  await page.getByLabel('아티스트 (선택)').fill('AKMU')
  await page.getByLabel('참고링크 (선택)').fill('http://youtu.be/abc')
  await page.getByRole('button', { name: '신청하기' }).click()
  await expect(page.getByRole('alert')).toContainText('https:// 로 시작하는 주소만')
  await page.getByLabel('참고링크 (선택)').fill('https://youtu.be/abc')
  await page.getByRole('button', { name: '신청하기' }).click()
  await toast(page, '신청했어요')
  await expect(page.getByLabel('곡', { exact: true })).toHaveValue('')
  await page.getByLabel('곡', { exact: true }).fill('작은 별')
  await page.getByRole('button', { name: '신청하기' }).click()
  await toast(page, '신청했어요')
  const mine = page.getByRole('list', { name: '내 신청곡' }).getByRole('listitem')
  await expect(mine).toHaveCount(2)
  await expect(mine.first()).toContainText('작은 별')
  await expect(mine.nth(1)).toContainText('신청됨')
  await expect(mine.nth(1).getByRole('link', { name: '참고링크 열기 ↗' })).toHaveAttribute('target', '_blank')
  await noHorizontalScroll(page)
  await page.screenshot({ path: 'test-results/screens/requests-1-student.png', fullPage: true })
  expect((await fake<string[]>(page, '/__test/requests')).slice(before).filter((r) => !r.startsWith('GET'))).toEqual([]) // GitHub 쓰기 없음
  expect(await fake<string[]>(page, '/__test/log')).toEqual(['update data'])
  expect((await rows()).slice(1).map((r) => [r[2], r[3], r[6]])).toEqual([
    ['김하은', '소문의 낙원', '신청됨'],
    ['김하은', '작은 별', '신청됨'],
  ])
  await logout(page)

  await login(page, '이준호', '0002')
  await tab(page, '신청곡')
  await page.getByLabel('곡', { exact: true }).fill('오버 더 레인보우')
  await page.getByRole('button', { name: '신청하기' }).click()
  await toast(page, '신청했어요')
  await expect(page.getByRole('list', { name: '내 신청곡' }).getByRole('listitem')).toHaveText([/오버 더 레인보우/]) // 남의 신청은 안 보임
  await logout(page)

  // 관리자: 키가 없으면 안내 → 틀린 키 → 맞는 키 (admin.enc 에 암호화 저장, 평문은 저장소에 없음)
  await login(page, GH.adminId, GH.adminPassword)
  await tab(page, '신청곡')
  await expect(page.getByText('신청곡 관리자 키를 먼저 넣어 주세요')).toBeVisible()
  await page.getByRole('link', { name: '설정으로 가기' }).click()
  const keyInput = page.getByLabel('신청곡 관리자 키', { exact: true })
  await keyInput.fill('w'.repeat(32))
  await page.getByRole('button', { name: '키 저장' }).click()
  await toast(page, '신청곡 관리자 키를 저장했어요')
  await page.getByRole('button', { name: '연결 확인' }).click()
  await expect(page.getByRole('alert').filter({ hasText: '관리자 키가 맞지 않아요' })).toBeVisible()
  await keyInput.fill(GH.requestsKey)
  await page.getByRole('button', { name: '키 저장' }).click()
  await toast(page, '신청곡 관리자 키를 저장했어요')
  await expect(page.getByLabel('신청곡 관리자 키 상태')).toHaveText(`등록됨 (…${GH.requestsKey.slice(-4)})`)
  await page.getByRole('button', { name: '연결 확인' }).click()
  await toast(page, '연결됐어요 · 신청곡 3곡')
  await synced(page)
  expect((await lastChange(page)).changed).toEqual(['admin.enc']) // 학생 파일은 그대로 (키는 학생 파일에 없음)
  const { blobs } = await fake<{ blobs: { content: string }[] }>(page, '/__test/all-blobs')
  expect(blobs.some((b) => b.content.includes(GH.requestsKey))).toBe(false)

  // 목록 · 필터 · 학생별
  await tab(page, '신청곡')
  const list = page.getByRole('list', { name: '신청곡 목록' }).getByRole('listitem')
  await expect(list).toHaveCount(3)
  await expect(list.first()).toContainText('이준호')
  await page.screenshot({ path: 'test-results/screens/requests-2-admin.png', fullPage: true })
  await page.getByRole('radio', { name: '학생별' }).click()
  await expect(page.getByRole('region', { name: '김하은 신청곡' }).getByRole('listitem')).toHaveCount(2)
  await expect(page.getByRole('region', { name: '이준호 신청곡' }).getByRole('listitem')).toHaveCount(1)
  await page.getByRole('radio', { name: '최근순' }).click()

  // 상태·한마디 수정
  const logBefore = await fake<string[]>(page, '/__test/log')
  await page.getByRole('button', { name: '소문의 낙원 관리 (김하은)' }).click()
  const sheet = page.getByRole('dialog', { name: '신청곡 관리' })
  await sheet.getByRole('radio', { name: '연습 중' }).click()
  await typeHangul(page, sheet.getByLabel('선생님 한마디'), '악뮤')
  await sheet.getByLabel('선생님 한마디').fill('좋은 곡이에요!\n다음 주에 같이 쳐 봐요')
  await page.screenshot({ path: 'test-results/screens/requests-3-admin-sheet.png' })
  await sheet.getByRole('button', { name: '저장' }).click()
  await toast(page, '저장했어요')
  await page.getByRole('radio', { name: /^연습 중 1$/ }).click()
  await expect(list).toHaveText([/소문의 낙원.*연습 중/])
  await page.getByRole('radio', { name: /^전체 3$/ }).click()
  await noHorizontalScroll(page)

  // 삭제
  await page.getByRole('button', { name: '작은 별 관리 (김하은)' }).click()
  await page.getByRole('dialog', { name: '신청곡 관리' }).getByRole('button', { name: '삭제' }).click()
  await page.getByRole('dialog', { name: '신청곡을 지울까요?' }).getByRole('button', { name: '삭제' }).click()
  await toast(page, '신청곡을 지웠어요')
  await expect(list).toHaveCount(2)
  expect((await rows()).slice(1).map((r) => [r[3], r[6], r[7]])).toEqual([
    ['소문의 낙원', '연습 중', '좋은 곡이에요!\n다음 주에 같이 쳐 봐요'],
    ['오버 더 레인보우', '신청됨', ''],
  ])
  expect(await fake<string[]>(page, '/__test/log')).toEqual(logBefore) // 신청곡 처리는 GitHub 커밋 없음
  await logout(page)

  // 학생 화면 반영
  await login(page, '김하은', '0001')
  await tab(page, '신청곡')
  await expect(mine).toHaveCount(1)
  await expect(mine.first()).toContainText('연습 중')
  await expect(mine.first()).toContainText('다음 주에 같이 쳐 봐요')
  await page.screenshot({ path: 'test-results/screens/requests-4-student-after.png', fullPage: true })
  await logout(page)

  // 다시 로그인해도 키가 남아 있음 (admin.enc)
  await login(page, GH.adminId, GH.adminPassword)
  await tab(page, '신청곡')
  await expect(list).toHaveCount(2)
})

test('빈 데이터로 시작 → 학생 추가 → 학생 로그인, 나중에 설정에서 엑셀 변환 파일 가져오기', async ({ page }) => {
  await setupRepo(page, 'empty')
  await expect(page.getByText('빈 데이터로 시작했어요.')).toBeVisible()
  expect(await files(page)).toEqual(['README.md', 'admin.enc', 'meta.json']) // 학생 파일 없음
  expect(await fake<string[]>(page, '/__test/log')).toEqual(['update data'])

  await page.getByRole('link', { name: '로그인하러 가기' }).click()
  await login(page, GH.adminId, GH.adminPassword)
  await expect(page).toHaveURL(/#\/admin$/)
  await expect(page.getByRole('group', { name: /현황$/ }).getByRole('button')).toHaveText(['신규 등록0', '레슨 회원0', '레슨 완료0', '취소0'])
  await tab(page, '학생')
  await expect(page.getByText('아직 학생이 없어요.')).toBeVisible()
  await tab(page, '설정')
  await expect(page.getByRole('switch', { name: '당일 취소 차감' })).toHaveAttribute('aria-checked', 'true')

  // 학생 추가 → 학생 파일 1개 생김
  await tab(page, '학생')
  await page.getByRole('button', { name: '학생 추가' }).click()
  const sheet = page.getByRole('dialog', { name: '학생 추가' })
  await sheet.getByLabel('이름').fill('박서연')
  await sheet.getByLabel('연락처', { exact: true }).fill('010-0000-0007')
  await sheet.getByLabel('잔여 회차 (도입 시점)').fill('8')
  await sheet.getByRole('button', { name: '학생 추가' }).click()
  await expect(page.getByRole('dialog', { name: '비밀번호를 알려 주세요' })).toContainText('0007', { timeout: 15_000 })
  await page.getByRole('dialog', { name: '비밀번호를 알려 주세요' }).getByRole('button', { name: '확인' }).click()
  await synced(page)
  expect((await files(page)).filter((f) => f.startsWith('students/'))).toHaveLength(1)
  await logout(page)
  await login(page, '박서연', '0007')
  await expect(page.getByText('잔여 회차', { exact: true }).locator('..')).toContainText('8회')
  await logout(page)

  // 나중에 설정 → 데이터 가져오기 (전체 바꿔 넣기): seed 3명 파일, 박서연 파일은 지워짐
  await login(page, GH.adminId, GH.adminPassword)
  await tab(page, '설정')
  await page.getByLabel('변환기 결과 파일 (JSON 7개)').setInputFiles(seedFiles)
  await expect(page.getByRole('status').filter({ hasText: '학생 3명' })).toBeVisible()
  await page.getByRole('button', { name: '가져오기', exact: true }).click()
  await page.getByRole('dialog', { name: '데이터를 바꿔 넣을까요?' }).getByRole('button', { name: '가져오기' }).click()
  await toast(page, '데이터를 가져왔어요')
  const ch = await lastChange(page)
  expect(ch.added).toHaveLength(3)
  expect(ch.removed).toHaveLength(1)
  expect((await files(page)).filter((f) => f.startsWith('students/'))).toHaveLength(3)
  await logout(page)
  await login(page, '김하은', '0001')
  await expect(page.getByText('수업 횟수', { exact: true }).locator('..')).toContainText('15회')
})

test('토큰에 한글·띄어쓰기가 섞이면 "인터넷 연결" 대신 분명한 안내, 저장소는 그대로', async ({ page }) => {
  await page.goto('/#/setup')
  await page.getByLabel('관리자 아이디').fill(GH.adminId)
  await page.getByLabel(/관리자 비밀번호/).fill(GH.adminPassword)
  await page.getByLabel('비밀번호 확인').fill(GH.adminPassword)
  await page.getByLabel('GitHub 토큰').fill(`토큰 ${GH.token}`)
  await expect(page.getByRole('alert').filter({ hasText: '쓸 수 없는 글자' }).first()).toBeVisible() // 입력하자마자
  await page.getByRole('button', { name: '암호화해서 올리기' }).click()
  await expect(page.getByRole('alert').filter({ hasText: '쓸 수 없는 글자' }).last()).toBeVisible()
  await expect(page.getByText('인터넷 연결을 확인해 주세요')).toHaveCount(0)
  expect(await files(page)).toEqual(['README.md'])
  // 앞뒤 공백은 지우고 통과
  await page.getByLabel('GitHub 토큰').fill(`  ${GH.token}  `)
  await page.getByRole('button', { name: '암호화해서 올리기' }).click()
  await expect(page.getByText('설정을 마쳤어요.')).toBeVisible({ timeout: 30_000 })
})

test('신청곡 빠르게: 로그인 직후 미리 불러오기 → 기기에 저장한 목록(관리자는 암호화)을 즉시 보여 주고 뒤에서 "새로고침 중" → 갱신, 학생은 로그아웃하면 지움', async ({ page }) => {
  const req = (data: unknown) => page.request.post(`${GH.requests}/exec`, { data: JSON.stringify(data), headers: { 'Content-Type': 'text/plain' } })
  const calls = async () => (await (await page.request.get(`${GH.requests}/__test/calls`)).json()) as string[]
  const latency = (ms: number) => page.request.post(`${GH.requests}/__test/latency`, { data: { ms } })
  await setupRepo(page)
  await page.getByRole('link', { name: '로그인하러 가기' }).click()
  await req({ action: 'add', student: '김하은', title: '소문의 낙원' })

  // 관리자 키 등록
  await login(page, GH.adminId, GH.adminPassword)
  await tab(page, '설정')
  await page.getByLabel('신청곡 관리자 키', { exact: true }).fill(GH.requestsKey)
  await page.getByRole('button', { name: '키 저장' }).click()
  await toast(page, '신청곡 관리자 키를 저장했어요')
  await synced(page)
  await logout(page)
  // 메모리·기기 저장본 없이 새로 시작 (앱을 새로 연 것처럼)
  await page.evaluate(() => localStorage.removeItem('rq:all'))
  await page.reload()

  // 1) 관리자 로그인 직후: 신청곡 탭을 열기 전에 목록을 받아 둔다
  const n0 = (await calls()).length
  await login(page, GH.adminId, GH.adminPassword)
  await expect(page).toHaveURL(/#\/admin$/)
  await expect.poll(async () => (await calls()).slice(n0)).toContain('list')
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('rq:all'))).toBe(true)
  await latency(3000)
  await tab(page, '신청곡')
  const list = page.getByRole('list', { name: '신청곡 목록' }).getByRole('listitem')
  await expect(list).toHaveText([/소문의 낙원/], { timeout: 1000 }) // 서버를 기다리지 않음

  // 기기 저장본은 관리자 키로 암호화 — 이름·곡이 평문으로 없음
  const stored = (await page.evaluate(() => localStorage.getItem('rq:all')))!
  for (const plain of ['김하은', '소문의 낙원', GH.requestsKey]) expect(stored).not.toContain(plain)

  // 2) 새로고침(메모리 비움) + 그사이 새 신청: 저장본을 바로 보여 주고 "새로고침 중" → 새 목록으로
  await latency(0)
  await req({ action: 'add', student: '이준호', title: '작은 별' })
  await latency(3000)
  await page.reload()
  await expect(list).toHaveText([/소문의 낙원/], { timeout: 2500 })
  await expect(page.getByRole('status').filter({ hasText: '새로고침 중' })).toBeVisible()
  await page.screenshot({ path: 'test-results/screens/requests-4-admin-refreshing.png', fullPage: true })
  await noHorizontalScroll(page)
  await expect(list).toHaveText([/작은 별/, /소문의 낙원/], { timeout: 10_000 })
  await expect(page.getByRole('status').filter({ hasText: '새로고침 중' })).toHaveCount(0)

  await latency(0)
  await logout(page)
  await page.reload()

  // 4) 학생: 로그인 직후 "내 신청곡" 미리 불러오기 → 탭을 열면 바로
  const n1 = (await calls()).length
  await login(page, '김하은', '0001')
  await expect(page).toHaveURL(/#\/student$/)
  await expect.poll(async () => (await calls()).slice(n1)).toContain('mine')
  await latency(3000)
  await tab(page, '신청곡')
  const mine = page.getByRole('list', { name: '내 신청곡' }).getByRole('listitem')
  await expect(mine).toHaveText([/소문의 낙원/], { timeout: 1000 })
  await latency(0)
  await logout(page)
  expect(await page.evaluate(() => localStorage.getItem('rq:mine') ?? sessionStorage.getItem('rq:mine'))).toBeNull()
})

test('자료실 PDF(구글 드라이브): 10MB·PDF 검사는 올리기 전에 → 진행 표시 → 드라이브 저장·공유 → 학생은 링크로 열기 → 바꾸기·닫기·삭제 때 휴지통, 저장소에는 PDF 없음', async ({ page }) => {
  type Drive = { folders: { name: string }[]; files: { id: string; name: string; size: number; parentName: string; sharing: string; trashed: boolean }[] }
  const drive = async () => (await (await page.request.get(`${GH.requests}/__test/drive`)).json()) as Drive
  const calls = async () => (await (await page.request.get(`${GH.requests}/__test/calls`)).json()) as string[]
  const pdf = (name: string, size = 2048) => {
    const buffer = Buffer.alloc(size, 0x20)
    buffer.write('%PDF-1.4\n')
    return { name, mimeType: 'application/pdf', buffer }
  }
  await setupRepo(page)
  await page.getByRole('link', { name: '로그인하러 가기' }).click()
  await login(page, GH.adminId, GH.adminPassword)

  // 관리자 키가 없으면 안내
  await tab(page, '자료실')
  await page.getByRole('button', { name: '자료 추가' }).click()
  let sheet = page.getByRole('dialog', { name: '자료 추가' })
  await expect(sheet.getByText('에서 신청곡 관리자 키를 먼저 넣어 주세요.')).toBeVisible()
  await sheet.getByRole('button', { name: '닫기' }).click()
  await tab(page, '설정')
  await page.getByLabel('신청곡 관리자 키', { exact: true }).fill(GH.requestsKey)
  await page.getByRole('button', { name: '키 저장' }).click()
  await toast(page, '신청곡 관리자 키를 저장했어요')

  await tab(page, '자료실')
  await page.getByRole('button', { name: '자료 추가' }).click()
  sheet = page.getByRole('dialog', { name: '자료 추가' })
  const input = sheet.getByLabel('PDF 파일')
  // 올리기 전에 막기: 10MB 넘음 · PDF 아님 → 서버로 보내지 않음
  await input.setInputFiles(pdf('큰 악보.pdf', 10 * 1024 * 1024 + 1))
  await expect(sheet.getByRole('alert')).toHaveText('파일이 10MB예요. 10MB 까지 올릴 수 있어요.')
  await input.setInputFiles({ name: '사진.png', mimeType: 'image/png', buffer: Buffer.from('png') })
  await expect(sheet.getByRole('alert')).toHaveText('PDF 파일만 올릴 수 있어요.')
  expect(await calls()).not.toContain('upload')

  // 올리기: 진행 표시 → 드라이브 "KIMSISO 자료실" 폴더, 링크가 있는 모든 사용자 보기
  await page.request.post(`${GH.requests}/__test/latency`, { data: { ms: 1500 } })
  await input.setInputFiles(pdf('소문의 낙원 악보.pdf', 300 * 1024))
  await expect(sheet.getByRole('status', { name: '올리기 진행' })).toContainText('드라이브에 올리는 중')
  await expect(sheet.getByRole('button', { name: '올리는 중…' })).toBeDisabled()
  await page.screenshot({ path: 'test-results/screens/library-5-uploading.png' })
  await toast(page, 'PDF 를 올렸어요')
  await page.request.post(`${GH.requests}/__test/latency`, { data: { ms: 0 } })
  await expect(sheet.getByLabel('올린 PDF')).toContainText('소문의 낙원 악보.pdf')
  await expect(sheet.getByLabel('올린 PDF')).toContainText('300KB')
  await expect(sheet.getByLabel('제목')).toHaveValue('소문의 낙원 악보') // 제목이 비어 있으면 파일 이름으로
  await expect(sheet.getByText('구글 드라이브 자료실 폴더에 저장되고, 링크가 있는 사람은 누구나 볼 수 있어요.')).toBeVisible()
  await expect(sheet.getByText('KIMSISO 자료실')).toHaveCount(0) // 폴더 이름은 바뀔 수 있어서 화면에 안 씀
  let d = await drive()
  expect(d.folders.map((f) => f.name)).toEqual(['KIMSISO 자료실'])
  expect(d.files).toEqual([expect.objectContaining({ name: '소문의 낙원 악보.pdf', size: 300 * 1024, parentName: 'KIMSISO 자료실', sharing: 'ANYONE_WITH_LINK:VIEW', trashed: false })])
  const first = d.files[0].id
  await sheet.getByRole('radiogroup', { name: '분류' }).getByRole('radio', { name: '악보' }).click()
  await noHorizontalScroll(page)
  await page.screenshot({ path: 'test-results/screens/library-6-uploaded.png', fullPage: true })
  await sheet.getByRole('button', { name: '저장' }).click()
  await toast(page, '저장했어요')
  const item = page.getByRole('list', { name: '자료 목록' }).getByRole('listitem').filter({ hasText: '소문의 낙원 악보' })
  await expect(item).toContainText('PDF 300KB')
  await synced(page)

  // 공개 저장소에는 PDF·파일 이름이 없음 (암호화 파일만)
  const { blobs } = await fake<{ blobs: { content: string }[] }>(page, '/__test/all-blobs')
  expect(blobs.some((b) => b.content.includes('%PDF') || b.content.includes('소문의 낙원 악보'))).toBe(false)
  await logout(page)

  // 학생: 누르면 드라이브 PDF 를 새 탭으로
  await login(page, '이준호', '0002')
  await tab(page, '자료실')
  await expect(page.getByRole('link', { name: '소문의 낙원 악보 PDF 열기' })).toHaveAttribute('href', `https://drive.google.com/file/d/${first}/view`)
  await expect(page.getByRole('link', { name: '소문의 낙원 악보 PDF 열기' })).toHaveAttribute('target', '_blank')
  await logout(page)

  // 다른 PDF 로 바꾸고 저장 → 원래 파일은 휴지통
  await login(page, GH.adminId, GH.adminPassword)
  await tab(page, '자료실')
  await item.click()
  sheet = page.getByRole('dialog', { name: '자료 수정' })
  await sheet.getByLabel('PDF 파일').setInputFiles(pdf('소문의 낙원 악보 v2.pdf'))
  await toast(page, 'PDF 를 올렸어요')
  await sheet.getByRole('button', { name: '저장' }).click()
  await toast(page, '저장했어요')
  await expect.poll(async () => (await drive()).files.find((f) => f.id === first)?.trashed).toBe(true)
  d = await drive()
  const second = d.files.find((f) => f.name === '소문의 낙원 악보 v2.pdf')!
  expect(second.trashed).toBe(false)

  // 올리고 저장하지 않고 닫기 → 휴지통
  await page.getByRole('button', { name: '자료 추가' }).click()
  sheet = page.getByRole('dialog', { name: '자료 추가' })
  await sheet.getByLabel('PDF 파일').setInputFiles(pdf('안 쓸 파일.pdf'))
  await toast(page, 'PDF 를 올렸어요')
  await sheet.getByRole('button', { name: '닫기' }).click()
  await expect.poll(async () => (await drive()).files.find((f) => f.name === '안 쓸 파일.pdf')?.trashed).toBe(true)

  // 삭제 → 드라이브 파일도 휴지통, 목록에서 사라짐
  await item.click()
  await page.getByRole('dialog', { name: '자료 수정' }).getByRole('button', { name: '삭제' }).click()
  const confirm = page.getByRole('dialog', { name: '자료를 삭제할까요?' })
  await expect(confirm).toContainText('드라이브의 PDF 는 휴지통으로 가요')
  await confirm.getByRole('button', { name: '삭제' }).click()
  await toast(page, '삭제했어요')
  await expect(item).toHaveCount(0)
  expect((await drive()).files.find((f) => f.id === second.id)!.trashed).toBe(true)
  expect((await drive()).files.filter((f) => !f.trashed)).toEqual([])
})

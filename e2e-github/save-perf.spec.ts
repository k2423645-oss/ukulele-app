import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { GH } from '../playwright.github.config'

// 저장 속도 측정 (PERF=1 일 때만): 가짜 데이터(학생 PERF_STUDENTS명, 기본 3명·수업 약 1년 반)로 수업 처리 / 학생 추가 / 설정 변경 1건씩.
// 결과: 콘솔 + PERF_OUT 폴더/save-perf-<라벨>.json  (PERF_LABEL, PERF_CPU=4 → CPU 4배 느리게, 휴대폰 가정)
test.skip(!process.env.PERF, 'PERF=1 일 때만')
test.setTimeout(600_000)

const N_STUDENTS = Number(process.env.PERF_STUDENTS ?? 3)
const DIR = resolve('test-results/perf-seed')

function makeSeed() {
  const pad = (n: number, w = 3) => String(n).padStart(w, '0')
  const day = (offset: number) => new Date(Date.UTC(2026, 11, 17) + offset * 86400000).toISOString().slice(0, 10)
  const students = [], sessions = [], logs = [], credits = []
  let ses = 0, lg = 0
  for (let i = 1; i <= N_STUDENTS; i++) {
    const id = `s_${pad(i)}`
    students.push({ id, loginId: `학생${i}`, name: `학생${i}`, phone: `010-0000-${pad(i, 4)}`, guardianPhone: '', gender: '여성', registeredAt: '2025-06-01', status: 'active', openingLessonCount: 0, openingRemaining: 4, memo: '', pin: pad(i, 4), createdAt: '2026-01-01T00:00:00' })
    credits.push({ id: `cr_${pad(i)}`, studentId: id, date: '2025-06-01', count: 80, note: '' })
    // 주 1회: 지난 52주 + 앞으로 26주. 지난주 것은 미처리로 남김
    for (let w = -52; w <= 26; w++) {
      const sid = `ses_${pad(++ses, 5)}`
      const date = day(w * 7 - (i % 7))
      const past = w < -1
      sessions.push({ id: sid, date, start: '16:00', durationMin: 50, type: 'private', groupId: null, studentIds: [id], seriesId: `series_${pad(i)}`, location: '', memo: '', state: past ? 'done' : 'scheduled' })
      if (past) logs.push({ id: `log_${pad(++lg, 5)}`, studentId: id, sessionId: sid, date, status: 'completed', progress: '스트로크 연습, 코드 전환 C-Am-F-G, 새 곡 1절', comment: '박자가 좋아졌어요. 다음 주까지 2절 연습해 오기', privateNote: '', imported: true, createdAt: '2026-01-01T00:00:00' })
    }
  }
  const songs = Array.from({ length: 30 }, (_, k) => ({ id: `song_${pad(k + 1)}`, startDate: '2026-06-01', title: `연습곡 ${k + 1}`, artist: '예시', body: '1절까지 연습해요.', sheets: [], videoUrl: '', audience: { type: 'all', studentIds: [], groupIds: [] }, createdAt: '2026-01-01T00:00:00' }))
  const settings = { appName: 'Ukulele', timezone: 'Asia/Seoul', defaultDurationMin: 50, lowRemainingThreshold: 1, deductRules: { completed: true, same_day_cancel: true, advance_cancel: false, no_show: true, makeup_done: true }, schemaVersion: 3 }
  mkdirSync(DIR, { recursive: true })
  const all = { students, groups: [], sessions, lessonLogs: logs, credits, songs, settings }
  return Object.entries(all).map(([k, v]) => {
    const f = join(DIR, `${k}.json`)
    writeFileSync(f, JSON.stringify(v))
    return f
  })
}

const fake = async (page: Page, path: string, data?: unknown) =>
  (await (data === undefined ? page.request.get(`${GH.github}${path}`) : page.request.post(`${GH.github}${path}`, { data }))).json()
/** 하단 탭 이동 — 관리자 "설정"은 헤더 오른쪽 톱니바퀴 */
const tab = (page: Page, name: string) =>
  name === '설정'
    ? page.getByRole('banner').getByRole('link', { name: '설정' }).click()
    : page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('link', { name, exact: true }).click()

type Timing = { kind?: string; stages: { name: string; ms: number }[]; info: Record<string, number>; totalMs: number }
const logLen = async (page: Page) => ((await fake(page, '/__test/log')) as string[]).length

/**
 * 저장 1건: submit 을 누르고 성공 알림까지(=다음 작업 가능) · GitHub 에 커밋이 생길 때까지 시간.
 * "동시에 저장" 같은 오류가 나면 사람처럼 10초 기다렸다 다시 누른다.
 */
async function measure(page: Page, label: string, submit: () => Promise<void>, okText: string | RegExp) {
  await page.evaluate(() => ((globalThis as unknown as { __saveTimings: unknown[] }).__saveTimings.length = 0))
  const before = await logLen(page)
  const t0 = Date.now()
  let failures = 0
  const errors: string[] = []
  for (;;) {
    await submit()
    const ok = page.getByRole('status').filter({ hasText: okText })
    const err = page.getByRole('alert').filter({ hasText: /저장|시도/ })
    await expect(ok.or(err).first()).toBeVisible({ timeout: 300_000 })
    if (await ok.isVisible()) break
    errors.push((await err.first().innerText()).trim())
    if (++failures > 15) throw new Error('계속 실패')
    await expect(err).toHaveCount(0, { timeout: 10_000 }) // 오류 알림이 사라질 때까지(4초)
    await page.waitForTimeout(6_000) // 합쳐서 약 10초 뒤 다시 누르기
  }
  const clickToScreen = Date.now() - t0
  await expect.poll(() => logLen(page), { timeout: 300_000, intervals: [100] }).toBeGreaterThan(before)
  const clickToUploaded = Date.now() - t0
  const timings = (await page.evaluate(() => (globalThis as unknown as { __saveTimings: Timing[] }).__saveTimings)) as Timing[]
  const upload = [...timings].reverse().find((t) => t.stages.some((x) => x.name.startsWith('GitHub:')))
  return { label, clickToScreen, clickToUploaded, failures, errors: [...new Set(errors)], upload, all: timings }
}

test('저장 속도 측정', async ({ page }) => {
  await fake(page, '/__test/reset', {})
  const files = makeSeed()
  await page.goto('/#/setup')
  await page.getByLabel('관리자 아이디').fill(GH.adminId)
  await page.getByLabel(/관리자 비밀번호/).fill(GH.adminPassword)
  await page.getByLabel('비밀번호 확인').fill(GH.adminPassword)
  await page.getByLabel('GitHub 토큰').fill(GH.token)
  await page.getByRole('radio', { name: '엑셀 변환 파일 가져오기' }).click()
  await page.getByLabel('변환기 결과 파일 (JSON 7개)').setInputFiles(files)
  await expect(page.getByRole('status').filter({ hasText: `학생 ${N_STUDENTS}명` })).toBeVisible()
  await page.getByRole('button', { name: '암호화해서 올리기' }).click()
  await expect(page.getByText('설정을 마쳤어요.')).toBeVisible({ timeout: 300_000 })

  const cpu = Number(process.env.PERF_CPU ?? 1)
  if (cpu > 1) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
  }
  const loginT = Date.now()
  await page.goto('/#/login')
  await page.getByLabel('아이디').fill(GH.adminId)
  await page.getByLabel('비밀번호').fill(GH.adminPassword)
  await page.getByRole('button', { name: '로그인' }).click()
  await expect(page).toHaveURL(/#\/admin$/, { timeout: 120_000 })
  const loginMs = Date.now() - loginT

  const results = []
  // 1) 수업 처리: 홈의 처리하지 않은 수업 첫 번째
  await page.getByRole('list', { name: '처리하지 않은 수업' }).getByRole('listitem').first().getByRole('button', { name: '수업 처리' }).click()
  results.push(
    await measure(page, '수업 처리', () => page.getByRole('dialog', { name: '수업 처리' }).getByRole('button', { name: '저장', exact: true }).click(), '수업을 처리했어요'),
  )
  // 2) 학생 추가
  await tab(page, '학생')
  await page.getByRole('button', { name: '학생 추가' }).click()
  const sheet = page.getByRole('dialog', { name: '학생 추가' })
  await sheet.getByLabel('이름').fill('새학생')
  await sheet.getByLabel('연락처', { exact: true }).fill('010-0000-9999')
  await sheet.getByLabel('잔여 회차 (도입 시점)').fill('8')
  results.push(
    await measure(
      page,
      '학생 추가',
      async () => {
        await sheet.getByRole('button', { name: '학생 추가' }).click()
        // 성공하면 비밀번호 안내가 뜸 → 확인 (알림 대신 이 창을 성공으로 본다)
        const pinSheet = page.getByRole('dialog', { name: '비밀번호를 알려 주세요' })
        await expect(pinSheet.or(page.getByRole('alert')).first()).toBeVisible({ timeout: 300_000 })
        if (await pinSheet.isVisible()) await pinSheet.getByRole('button', { name: '확인' }).click()
      },
      '학생을 추가했어요',
    ),
  )
  // 3) 설정 변경
  await tab(page, '설정')
  results.push(await measure(page, '설정 변경', () => page.getByRole('switch', { name: '당일 취소 차감' }).click(), '당일 취소'))
  const out = { label: process.env.PERF_LABEL ?? 'run', cpu, students: N_STUDENTS, loginMs, results }
  if (process.env.PERF_OUT) writeFileSync(join(process.env.PERF_OUT, `save-perf-${out.label}.json`), JSON.stringify(out, null, 2))
  console.log(JSON.stringify(out.results.map(({ all: _a, ...r }) => r), null, 2))
})

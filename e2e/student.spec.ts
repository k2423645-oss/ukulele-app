import { expect, test, type Page } from '@playwright/test'

// 체크리스트 3 — 학생 화면 4개 (SPEC 5.2), 375px. 날짜는 2026-12-09(수) 10:00 서울로 고정.
const NOW = new Date('2026-12-09T10:00:00+09:00')

async function loginAs(page: Page, id: string, pw: string) {
  await page.clock.setFixedTime(NOW)
  await page.goto('/#/login')
  await page.getByLabel('아이디').fill(id)
  await page.getByLabel('비밀번호').fill(pw)
  await page.getByRole('button', { name: '로그인' }).click()
  await expect(page).toHaveURL(/#\/student$/)
}

const tab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('link', { name, exact: true }).click()

async function noHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
}

async function shot(page: Page, name: string) {
  await page.screenshot({ path: `test-results/screens/${name}.png`, fullPage: true })
}

/** 화면 전체 텍스트에 다른 학생 정보가 없는지 */
async function expectNoText(page: Page, words: string[]) {
  const text = await page.locator('body').innerText()
  for (const w of words) expect(text, `"${w}" 가 보이면 안 돼요`).not.toContain(w)
}

test('김하은 (수강중, 기록·충전 있음)', async ({ page }) => {
  await loginAs(page, '김하은', '0001')

  // 홈
  await expect(page.getByRole('heading', { name: '김하은님, 안녕하세요' })).toBeVisible()
  await expect(page.getByText('12월 9일 (수)').first()).toBeVisible()
  await expect(page.getByText('수업 횟수').locator('..')).toContainText('15회')
  await expect(page.getByText('잔여 회차').locator('..')).toContainText('11회')
  await expect(page.getByText('충전 27회 중 16회 사용')).toBeVisible()
  await expect(page.getByRole('progressbar', { name: '회차 사용률' })).toHaveAttribute('aria-valuenow', '59')
  await expect(page.getByText('12월 10일 (목)')).toBeVisible() // 다음 수업
  await expect(page.getByRole('link', { name: /오버 더 레인보우/ })).toBeVisible() // 이번 주 곡
  await expect(page.getByText(/스트로크가 안정적이에요/)).toBeVisible() // 최근 코멘트
  await expectNoText(page, ['이준호', '비공개 메모'])
  await noHorizontalScroll(page)
  await shot(page, 'kim-1-home')

  // 일정
  await tab(page, '일정')
  await expect(page.getByRole('heading', { name: '2026년 12월' })).toBeVisible()
  for (const d of [1, 5, 8, 10, 15, 19, 22, 29]) {
    await expect(page.getByRole('button', { name: new RegExp(`^12월 ${d}일.*수업 1건`) })).toBeVisible()
  }
  await expect(page.getByRole('button', { name: '12월 9일, 오늘' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('이 날은 수업이 없어요.')).toBeVisible()
  const upcoming = page.getByRole('list', { name: '다가오는 수업' }).getByRole('listitem')
  await expect(upcoming).toHaveCount(3)
  await expect(upcoming.nth(0)).toContainText('12월 10일 (목)')
  await expect(upcoming.nth(2)).toContainText('토요 합주반')
  await page.getByRole('button', { name: /^12월 5일/ }).click()
  await expect(page.getByRole('list', { name: '선택한 날 수업' })).toContainText('토요 합주반')
  await expect(page.getByRole('list', { name: '선택한 날 수업' })).toContainText('수업 완료')
  await page.getByRole('button', { name: /^12월 1일/ }).click()
  await expect(page.getByRole('list', { name: '선택한 날 수업' })).toContainText('당일 취소')
  await noHorizontalScroll(page)
  await shot(page, 'kim-2-schedule')
  await page.getByRole('button', { name: '다음 달' }).click()
  await expect(page.getByRole('heading', { name: '2027년 1월' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^1월 2일.*수업 1건/ })).toBeVisible()

  // 레슨곡
  await tab(page, '레슨곡')
  // 등록 즉시 공개: 다가오는 곡 → 이번 주 → 지난 곡 순서
  const sections = await page.locator('main h2').allInnerTexts()
  expect(sections).toEqual(['다가오는 곡', '이번 주', '지난 곡'])
  await expect(page.getByRole('list', { name: '다가오는 곡' }).getByRole('listitem')).toHaveText([/소문의 낙원.*12\/14 수업용/])
  await expect(page.getByRole('list', { name: '이번 주 레슨곡' }).getByRole('listitem')).toHaveText([/오버 더 레인보우.*12\/7 수업용/])
  await expect(page.getByRole('list', { name: '지난 곡' }).getByRole('listitem')).toHaveText([/작은 별.*11\/23 수업용/])
  await expectNoText(page, ['지정 학생 전용']) // 다른 학생 대상 곡
  await noHorizontalScroll(page)
  await shot(page, 'kim-3-songs')
  await page.getByRole('link', { name: /오버 더 레인보우/ }).click()
  await expect(page.getByRole('heading', { name: '오버 더 레인보우' })).toBeVisible()
  const links = page.locator('a[href^="https://"]')
  await expect(links).toHaveCount(4) // 본문 링크 1 + 악보 2 + 영상 1
  for (const a of await links.all()) {
    await expect(a).toHaveAttribute('target', '_blank')
    await expect(a).toHaveAttribute('rel', /noopener/)
  }
  await expect(page.getByRole('link', { name: 'Google Drive 링크' })).toBeVisible() // 이름 없는 링크
  await expect(page.getByRole('link', { name: '참고 영상 보기' })).toBeVisible()
  await noHorizontalScroll(page)
  await shot(page, 'kim-3b-song-detail')

  // 내 기록
  await tab(page, '내 기록')
  await expect(page.getByText('등록일 2026. 3. 2.')).toBeVisible()
  await expect(page.getByText('16 / 27회 · 59%')).toBeVisible()
  const rows = page.getByRole('list', { name: '회차 기록' }).getByRole('listitem')
  await expect(rows).toHaveCount(5)
  await expect(rows.nth(0)).toContainText('15회차12월 8일 (화)')
  await expect(rows.nth(1)).toContainText('14회차12월 5일 (토)')
  await expect(rows.nth(2)).toContainText('당일 취소')
  await expect(rows.nth(2)).not.toContainText('회차')
  await expect(rows.nth(3)).toContainText('13회차')
  await expect(rows.nth(4)).toContainText('이전 기록')
  await expect(page.getByText('다음 시간에는 칼립소')).toHaveCount(0)
  await rows.nth(0).getByRole('button', { name: '코멘트 보기' }).click()
  await expect(page.getByText(/다음 시간에는 칼립소 리듬을 해 볼게요/)).toBeVisible()
  await expectNoText(page, ['비공개 메모', '이준호'])
  await noHorizontalScroll(page)
  await shot(page, 'kim-4-records')
})

test('이준호 (수강중, 기록 없음)', async ({ page }) => {
  await loginAs(page, '이준호', '0002')

  await expect(page.getByRole('heading', { name: '이준호님, 안녕하세요' })).toBeVisible()
  await expect(page.getByText('수업 횟수').locator('..')).toContainText('0회')
  await expect(page.getByText('잔여 회차').locator('..')).toContainText('4회')
  await expect(page.getByText('12월 16일 (수)')).toBeVisible()
  await expect(page.getByText('아직 받은 코멘트가 없어요.')).toBeVisible()
  await expectNoText(page, ['김하은', '토요 합주반'])
  await shot(page, 'lee-1-home')

  await tab(page, '일정')
  await expect(page.getByRole('button', { name: /수업 \d건/ })).toHaveCount(1)
  await expect(page.getByRole('list', { name: '다가오는 수업' }).getByRole('listitem')).toHaveCount(1)
  await expectNoText(page, ['토요 합주반', '단체'])
  await shot(page, 'lee-2-schedule')

  await tab(page, '레슨곡')
  await expect(page.getByRole('list', { name: '지난 곡' }).getByRole('listitem')).toHaveText([/지정 학생 전용/])
  await expect(page.getByRole('list', { name: '다가오는 곡' })).toHaveCount(0) // 대상 곡이 없으면 섹션 숨김
  await expectNoText(page, ['작은 별', '소문의 낙원'])
  await shot(page, 'lee-3-songs')

  await tab(page, '내 기록')
  await expect(page.getByText('아직 수업 기록이 없어요.')).toBeVisible()
  await expect(page.getByText('0 / 4회 · 0%')).toBeVisible()
  await noHorizontalScroll(page)
  await shot(page, 'lee-4-records')
})

test('이준호2 (휴강, 동명이인, 보호자 번호 로그인)', async ({ page }) => {
  await loginAs(page, '이준호2', '0003')

  // 학생 파일에는 이름이 없어 인사말은 로그인할 때 입력한 아이디 (SPEC 3.5)
  await expect(page.getByRole('heading', { name: '이준호2님, 안녕하세요' })).toBeVisible()
  await expect(page.getByText('휴강 중이에요')).toBeVisible()
  await expect(page.getByText('수업 횟수').locator('..')).toContainText('3회')
  await expect(page.getByText('잔여 회차').locator('..')).toContainText('1회')
  await expect(page.getByText('12월 19일 (토)')).toBeVisible()
  await expectNoText(page, ['김하은'])
  await shot(page, 'lee2-1-home')

  await tab(page, '일정')
  await page.getByRole('button', { name: /^12월 5일/ }).click()
  const day = page.getByRole('list', { name: '선택한 날 수업' })
  await expect(day).toContainText('토요 합주반')
  await expect(day).toContainText('결석') // 단체 수업 자체는 완료지만 본인 기록은 결석
  await expectNoText(page, ['김하은'])
  await shot(page, 'lee2-2-schedule')

  await tab(page, '레슨곡')
  await expect(page.getByRole('list', { name: '다가오는 곡' }).getByRole('listitem')).toHaveText([/소문의 낙원/]) // 합주반 대상
  await expect(page.getByRole('list', { name: '지난 곡' }).getByRole('listitem')).toHaveText([/작은 별/])
  await expectNoText(page, ['지정 학생 전용'])
  await shot(page, 'lee2-3-songs')

  await tab(page, '내 기록')
  const rows = page.getByRole('list', { name: '회차 기록' }).getByRole('listitem')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText('결석')
  await expect(rows.nth(1)).toContainText('이전 기록')
  await expect(page.getByText('4 / 5회 · 80%')).toBeVisible()
  await shot(page, 'lee2-4-records')
})

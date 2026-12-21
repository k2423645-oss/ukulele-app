import { expect, test, type Page } from '@playwright/test'
import { loginAt, noHorizontalScroll, shot, tab, toast } from './helpers'

// 선생님 피드백: "수업 내용은 길게, 코멘트는 짧게" — 카톡에서 복사한 글을 붙여 넣어도 375px 에서 깨지지 않는지
const PM_1210 = '2026-12-10T18:00:00+09:00'
const EXAMPLE = `무료 수업 (12/7)
- 개방현 : 솔도미라 (GCEA)
- 튜닝 하는 법
- 타브악보 보는 법
🎼 악보
1. 타브 악보 읽기
2. 꼭꼭숨어라`
const LINK = 'https://example.com/tab-sheet'
const day = (page: Page, label: RegExp) => page.getByRole('grid').getByRole('button', { name: label })
const dayList = (page: Page) => page.getByRole('list', { name: '선택한 날 일정' }).getByRole('listitem')

/** 입력 칸 안에 스크롤이 생기지 않고(내용만큼 늘어남) 기본 8줄 이상인지 */
async function expectGrown(page: Page, label: string | RegExp) {
  const box = page.getByRole('dialog').getByLabel(label)
  const m = await box.evaluate((el: HTMLTextAreaElement) => ({
    scroll: el.scrollHeight,
    client: el.clientHeight,
    line: parseFloat(getComputedStyle(el).lineHeight) || 24,
  }))
  expect(m.scroll).toBeLessThanOrEqual(m.client + 1)
  expect(m.client).toBeGreaterThanOrEqual(m.line * 8)
}

test('예시 글 붙여 넣기: 관리자 수업 처리 · 기록 추가 → 학생 내 기록 · 홈', async ({ page }) => {
  await loginAt(page, PM_1210, 'admin', '1234', /#\/admin$/)

  // 1) 학생 상세의 기록 추가 (12/7, 지난 회차가 될 기록)
  await tab(page, '학생')
  await page.getByRole('list', { name: '학생 목록' }).getByRole('listitem').filter({ hasText: '김하은' }).first().click()
  await page.getByRole('button', { name: '+ 기록' }).click()
  const add = page.getByRole('dialog', { name: '기록 추가' })
  await add.getByLabel('날짜').fill('2026-12-07')
  await add.getByLabel('수업 내용').fill(`${EXAMPLE}\n${LINK}`)
  await add.getByLabel(/코멘트/).fill('튜닝 잘 따라왔어요')
  await expectGrown(page, '수업 내용')
  await noHorizontalScroll(page)
  await shot(page, 'content-1-admin-log-add')
  await add.getByRole('button', { name: '저장' }).click()
  await toast(page, '저장했어요')
  await noHorizontalScroll(page)

  // 2) 오늘(12/10) 수업 처리 — 수업 내용이 길어 8줄을 넘으면 칸이 늘어난다
  await tab(page, '일정')
  await day(page, /^12월 10일/).click()
  await dayList(page).getByRole('button', { name: '수업 처리' }).click()
  const sheet = page.getByRole('dialog', { name: '수업 처리' })
  const long = `${EXAMPLE}\n\n복습\n- C 코드\n- Am 코드\n- 다운 스트로크\n참고 영상 ${LINK}`
  await sheet.getByLabel('수업 내용').fill(long)
  await sheet.getByLabel('💬 선생님 코멘트').fill('다음 시간엔 꼭꼭숨어라 끝까지!')
  await expectGrown(page, '수업 내용')
  // 코멘트 칸은 수업 내용 아래
  const yProgress = (await sheet.getByLabel('수업 내용').boundingBox())!.y
  const yComment = (await sheet.getByLabel('💬 선생님 코멘트').boundingBox())!.y
  expect(yComment).toBeGreaterThan(yProgress)
  await noHorizontalScroll(page)
  await shot(page, 'content-2-admin-attendance')
  await sheet.getByRole('button', { name: '저장', exact: true }).click()
  await toast(page, '수업을 처리했어요')
  await page.getByRole('button', { name: '로그아웃' }).click()

  // 3) 학생 홈: 수업 내용 첫 줄 + 코멘트
  await loginAt(page, PM_1210, '김하은', '0001', /#\/student$/)
  await expect(page.getByRole('heading', { name: '최근 코멘트' })).toBeVisible()
  await expect(page.getByText('무료 수업 (12/7)', { exact: true })).toBeVisible() // 첫 줄만
  await expect(page.getByText('다음 시간엔 꼭꼭숨어라 끝까지!')).toBeVisible()
  await expect(page.getByText(/튜닝 하는 법/)).toHaveCount(0)
  await noHorizontalScroll(page)
  await shot(page, 'content-3-student-home')

  // 4) 내 기록: 최근 회차는 줄바꿈·이모지·번호 그대로 펼쳐서, 링크는 누를 수 있게
  await tab(page, '내 기록')
  const rows = page.getByRole('list', { name: '회차 기록' }).getByRole('listitem')
  const latest = rows.nth(0)
  await expect(latest).toContainText('12월 10일 (목)')
  const text = await latest.getByLabel('수업 내용').innerText()
  expect(text).toContain('무료 수업 (12/7)\n- 개방현 : 솔도미라 (GCEA)')
  expect(text).toContain('🎼 악보\n1. 타브 악보 읽기\n2. 꼭꼭숨어라')
  await expect(latest.getByRole('button', { name: '더보기' })).toHaveCount(0)
  await expect(latest.getByRole('link', { name: LINK })).toHaveAttribute('href', LINK)
  await expect(latest.getByRole('link', { name: LINK })).toHaveAttribute('target', '_blank')
  await expect(latest.getByLabel('코멘트')).toBeVisible() // 접지 않음
  await expect(latest.getByLabel('코멘트')).toContainText('다음 시간엔 꼭꼭숨어라 끝까지!')

  // 지난 회차(12/7)는 4줄까지만 + 더보기, 코멘트는 그대로 보임
  const old = rows.filter({ hasText: '12월 7일' })
  await expect(old.getByLabel('코멘트')).toContainText('튜닝 잘 따라왔어요')
  await expect(old.getByText('2. 꼭꼭숨어라')).not.toBeInViewport({ ratio: 1 }) // 잘려서 안 보임
  const more = old.getByRole('button', { name: '더보기' })
  await expect(more).toBeVisible()
  await noHorizontalScroll(page)
  await shot(page, 'content-4-student-records')
  await more.click()
  await expect(old.getByRole('button', { name: '접기' })).toBeVisible()
  await expect(old.getByRole('link', { name: LINK })).toBeVisible()
  await noHorizontalScroll(page)
  await shot(page, 'content-5-student-records-more')
})

test('단체 수업: 수업 내용은 한 번, 코멘트는 학생별', async ({ page }) => {
  await loginAt(page, '2026-12-09T10:00:00+09:00', 'admin', '1234', /#\/admin$/)
  await tab(page, '일정')
  await day(page, /^12월 19일/).click()
  await dayList(page).getByRole('button', { name: '수업 처리' }).click()
  const sheet = page.getByRole('dialog', { name: '수업 처리' })
  await expect(sheet.getByLabel(/공통 코멘트/)).toHaveCount(0)
  await sheet.getByLabel(/^수업 내용/).fill(EXAMPLE)
  await sheet.getByLabel('김하은 코멘트').fill('하은: 리듬 좋아요')
  await sheet.getByLabel('이준호 코멘트').fill('준호: 튜닝 연습')
  await expectGrown(page, /^수업 내용/)
  await noHorizontalScroll(page)
  await shot(page, 'content-6-admin-group')
  await sheet.getByRole('button', { name: '저장', exact: true }).click()
  await toast(page, '수업을 처리했어요')
  await page.getByRole('button', { name: '로그아웃' }).click()

  await loginAt(page, '2026-12-09T10:00:00+09:00', '이준호2', '0003', /#\/student$/)
  await tab(page, '내 기록')
  const first = page.getByRole('list', { name: '회차 기록' }).getByRole('listitem').first()
  await expect(first.getByLabel('수업 내용')).toContainText('🎼 악보')
  await expect(first.getByLabel('코멘트')).toContainText('준호: 튜닝 연습')
  await expect(first).not.toContainText('하은: 리듬 좋아요')
})

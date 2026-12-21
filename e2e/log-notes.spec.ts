import { expect, test, type Locator, type Page } from '@playwright/test'
import { loginAt, noHorizontalScroll, shot, tab, toast } from './helpers'

// 선생님 피드백: 수업 기록에서 학생 공개 코멘트와 비공개 메모를 한눈에 구분 (375px)
const WHEN = '2026-12-10T18:00:00+09:00'
const PINK = 'rgb(253, 236, 236)' // --color-primary-soft (연분홍)

const style = (el: Locator) =>
  el.evaluate((e) => {
    const s = getComputedStyle(e)
    return { bg: s.backgroundColor, border: s.borderTopStyle }
  })
/** 입력 칸을 감싼 상자 */
const boxOf = (input: Locator) => input.locator('xpath=ancestor::div[contains(@class,"field")][1]')

async function checkFields(page: Page, dialog: Locator, name: string) {
  const comment = dialog.getByLabel('💬 선생님 코멘트')
  const note = dialog.getByLabel('🔒 비공개 · 학생에게 안 보여요')
  await expect(comment).toBeVisible()
  await expect(note).toBeVisible()
  expect((await style(boxOf(comment))).bg).toBe(PINK)
  expect((await style(boxOf(note))).border).toBe('dashed')
  // 순서: 수업 내용 → 코멘트 → 비공개 메모
  const y = async (l: Locator) => (await l.boundingBox())!.y
  expect(await y(comment)).toBeGreaterThan(await y(dialog.getByLabel(/^수업 내용/)))
  expect(await y(note)).toBeGreaterThan(await y(comment))
  await noHorizontalScroll(page)
  await shot(page, name)
}

test('코멘트(연분홍)·비공개 메모(회색 점선) 구분: 수업 처리·기록 수정 입력칸 → 관리자 기록 → 학생 화면엔 코멘트만', async ({ page }) => {
  await loginAt(page, WHEN, 'admin', '1234', /#\/admin$/)

  // 1) 수업 처리 시트
  await tab(page, '일정')
  await page.getByRole('grid').getByRole('button', { name: /^12월 10일/ }).click()
  await page.getByRole('list', { name: '선택한 날 일정' }).getByRole('listitem').getByRole('button', { name: '수업 처리' }).click()
  const sheet = page.getByRole('dialog', { name: '수업 처리' })
  await sheet.getByLabel('수업 내용').fill('C 코드 · 다운 스트로크')
  await sheet.getByLabel('💬 선생님 코멘트').fill('리듬이 아주 좋아졌어요')
  await sheet.getByLabel(/비공개/).fill('손목에 힘이 들어감')
  await checkFields(page, sheet, 'notes-1-attendance')
  await sheet.getByRole('button', { name: '저장', exact: true }).click()
  await toast(page, '수업을 처리했어요')

  // 2) 관리자 학생 상세: 구분선 아래 연분홍 코멘트 + 회색 점선 비공개 메모
  await tab(page, '학생')
  await page.getByRole('list', { name: '학생 목록' }).getByRole('listitem').filter({ hasText: '김하은' }).first().click()
  const log = page.getByRole('list', { name: '학습 현황' }).getByRole('listitem').filter({ hasText: '리듬이 아주 좋아졌어요' })
  const c = log.getByRole('group', { name: '선생님 코멘트' })
  const n = log.getByRole('group', { name: '비공개 메모' })
  await expect(c).toContainText('💬 선생님 코멘트')
  await expect(c).toContainText('리듬이 아주 좋아졌어요')
  await expect(n).toContainText('🔒 비공개 · 학생에게 안 보여요')
  await expect(n).toContainText('손목에 힘이 들어감')
  expect((await style(c)).bg).toBe(PINK)
  expect((await style(n)).border).toBe('dashed')
  await noHorizontalScroll(page)
  await shot(page, 'notes-2-admin-detail')

  // 3) 기록 수정 시트도 같은 라벨·색
  await log.click()
  await checkFields(page, page.getByRole('dialog', { name: '기록 수정' }), 'notes-3-log-edit')
  await page.getByRole('dialog', { name: '기록 수정' }).getByRole('button', { name: '닫기' }).click()
  await page.getByRole('button', { name: '로그아웃' }).click()

  // 4) 학생: 코멘트는 연분홍 상자로, 비공개 메모는 어디에도 없음
  await loginAt(page, WHEN, '김하은', '0001', /#\/student$/)
  const homeBox = page.getByRole('group', { name: '선생님 코멘트' })
  await expect(homeBox).toContainText('리듬이 아주 좋아졌어요')
  expect((await style(homeBox)).bg).toBe(PINK)
  await expect(page.getByText(/비공개|손목에 힘이/)).toHaveCount(0)
  await tab(page, '내 기록')
  const latest = page.getByRole('list', { name: '회차 기록' }).getByRole('listitem').first()
  await expect(latest.getByRole('group', { name: '선생님 코멘트' })).toContainText('💬 선생님 코멘트')
  await expect(page.getByText(/비공개|손목에 힘이/)).toHaveCount(0)
  await expect(page.getByRole('group', { name: '비공개 메모' })).toHaveCount(0)
  await noHorizontalScroll(page)
  await shot(page, 'notes-4-student-records')
})

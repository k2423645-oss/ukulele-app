import { expect, test, type Page } from '@playwright/test'
import { loginAt, tab } from './helpers'
import { typeHangul } from './ime'

// 한글 조합 입력 중 포커스가 풀리지 않는지 (자료 추가 제목 버그 재발 방지) — 입력 화면 전부, 375px
const AM = '2026-12-09T10:00:00+09:00'
const admin = (page: Page, when = AM) => loginAt(page, when, 'admin', '1234', /#\/admin$/)
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name })

test('자료 추가·수정: 제목·설명에 "악뮤"', async ({ page }) => {
  await admin(page)
  await tab(page, '자료실')
  await page.getByRole('button', { name: '자료 추가' }).click()
  const sheet = dialog(page, '자료 추가')
  await typeHangul(page, sheet.getByLabel('제목'), '악뮤')
  await typeHangul(page, sheet.getByLabel('설명 (선택)'), '악뮤')
  await typeHangul(page, sheet.getByLabel('링크 (선택)'), '악뮤') // 잘못된 주소 안내가 떠도 포커스 유지
  await sheet.getByLabel('링크 (선택)').fill('')
  await sheet.getByRole('button', { name: '저장' }).click()
  const item = page.getByRole('list', { name: '자료 목록' }).getByRole('button', { name: /악뮤/ })
  await item.click()
  await typeHangul(page, dialog(page, '자료 수정').getByLabel('제목'), '악뮤')
  await expect(dialog(page, '자료 수정').getByLabel('제목')).toHaveValue('악뮤악뮤')
})

test('학생 추가·정보 수정, 단체반, 일정 추가: 이름·메모에 "악뮤"', async ({ page }) => {
  await admin(page)
  await tab(page, '학생')
  await page.getByRole('button', { name: '학생 추가' }).click()
  await typeHangul(page, dialog(page, '학생 추가').getByLabel('이름'), '악뮤')
  await typeHangul(page, dialog(page, '학생 추가').getByLabel('메모 (선생님만)'), '악뮤')
  await dialog(page, '학생 추가').getByRole('button', { name: '닫기' }).click()

  await page.getByRole('list').getByRole('link', { name: /^김하은/ }).first().click()
  await page.getByRole('button', { name: '정보 수정' }).click()
  await typeHangul(page, dialog(page, '학생 정보 수정').getByLabel('메모 (선생님만)'), '악뮤')
  await dialog(page, '학생 정보 수정').getByRole('button', { name: '닫기' }).click()

  await tab(page, '일정')
  await page.getByRole('button', { name: '일정 추가' }).click()
  await typeHangul(page, dialog(page, '일정 추가').getByLabel('장소'), '악뮤')
  await typeHangul(page, dialog(page, '일정 추가').getByLabel('메모'), '악뮤')
})

test('수업 처리, 기록 추가·수정: 수업 내용·코멘트·비공개 메모·회차 표기에 "악뮤"', async ({ page }) => {
  await admin(page, '2026-12-16T10:00:00+09:00')
  await page.getByRole('list', { name: '처리하지 않은 수업' }).getByRole('listitem').first().getByRole('button', { name: '수업 처리' }).click()
  const at = dialog(page, '수업 처리')
  await typeHangul(page, at.getByLabel('수업 내용'), '악뮤')
  await typeHangul(page, at.getByLabel(/코멘트/).first(), '악뮤')
  await typeHangul(page, at.getByLabel(/비공개/).first(), '악뮤')
  await at.getByRole('button', { name: '닫기' }).click()

  await tab(page, '학생')
  await page.getByRole('list').getByRole('link', { name: /^김하은/ }).first().click()
  await page.getByRole('button', { name: '+ 기록' }).click()
  const add = dialog(page, '기록 추가')
  await typeHangul(page, add.getByLabel('수업 내용'), '악뮤')
  await typeHangul(page, add.getByLabel(/코멘트/), '악뮤')
  await typeHangul(page, add.getByLabel(/비공개/), '악뮤')
  await typeHangul(page, add.getByLabel('회차 표기'), '악뮤')
  await add.getByRole('button', { name: '저장' }).click()
  await page.getByRole('list', { name: '학습 현황' }).getByRole('listitem').filter({ hasText: '악뮤' }).first().getByRole('button').first().click()
  await typeHangul(page, dialog(page, '기록 수정').getByLabel(/코멘트/), '악뮤')
  await expect(dialog(page, '기록 수정').getByLabel(/코멘트/)).toHaveValue('악뮤악뮤')
})

test('설정: 앱 이름에 "악뮤"', async ({ page }) => {
  await admin(page)
  await tab(page, '설정')
  await page.getByLabel('앱 이름').fill('')
  await typeHangul(page, page.getByLabel('앱 이름'), '악뮤')
})

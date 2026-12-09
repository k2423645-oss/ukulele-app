import { expect, test, type Page } from '@playwright/test'
import { loginAt, noHorizontalScroll, shot, tab, toast } from './helpers'

// 체크리스트 4 — 관리자 학생 관리 · 회차 충전 · 학습 현황 (SPEC 5.3), 375px
const AM = '2026-12-09T10:00:00+09:00'
const admin = (page: Page) => loginAt(page, AM, 'admin', '1234', /#\/admin$/)
const cards = (page: Page) => page.getByRole('list', { name: '학생 목록' }).getByRole('listitem')
const openStudent = async (page: Page, name: RegExp) => {
  await tab(page, '학생')
  await cards(page).filter({ hasText: name }).first().click()
}
const stat = (page: Page, label: string) => page.getByText(label, { exact: true }).locator('..')

test('목록: 회차 요약 · 검색 · 필터', async ({ page }) => {
  await admin(page)
  await tab(page, '학생')
  await expect(cards(page)).toHaveCount(3)
  await expect(cards(page).filter({ hasText: '김하은' })).toContainText('수업 15회 · 충전 27회 · 사용 16회 · 잔여 11회')
  await expect(cards(page).filter({ hasText: '이준호2' })).toContainText('회차 충전 필요') // 잔여 1 ≤ 기준 1
  await noHorizontalScroll(page)
  await shot(page, 'admin-5-students')

  await page.getByLabel('이름 검색').fill('김')
  await expect(cards(page)).toHaveCount(1)
  await page.getByLabel('이름 검색').fill('')
  await page.getByRole('button', { name: '잔여 부족' }).click()
  await expect(cards(page)).toHaveText([/이준호2/])
  await page.getByRole('button', { name: '휴강' }).click()
  await expect(cards(page)).toHaveText([/이준호2/])
  await page.getByRole('button', { name: '종료' }).click()
  await expect(page.getByText('조건에 맞는 학생이 없어요.')).toBeVisible()
})

test('학생 추가 → 비밀번호 안내 → 그 계정으로 로그인, 동명이인 아이디 막기', async ({ page }) => {
  await admin(page)
  await tab(page, '학생')
  await page.getByRole('button', { name: '학생 추가' }).click()
  const sheet = page.getByRole('dialog', { name: '학생 추가' })
  await sheet.getByLabel('이름').fill('이준호')
  await expect(sheet.getByLabel('로그인 아이디')).toHaveValue('이준호') // 이름으로 자동
  await expect(sheet.getByRole('alert')).toContainText('이미 쓰는 아이디예요')
  await sheet.getByLabel('이름').fill('박서연')
  await expect(sheet.getByLabel('로그인 아이디')).toHaveValue('박서연')
  await sheet.getByLabel('연락처', { exact: true }).fill('010-0000-0004')
  await sheet.getByRole('radio', { name: '여성' }).click()
  await sheet.getByLabel('잔여 회차 (도입 시점)').fill('8')
  await shot(page, 'admin-6-add-student')
  await sheet.getByRole('button', { name: '학생 추가' }).click()
  await toast(page, '학생을 추가했어요')
  const pinSheet = page.getByRole('dialog', { name: '비밀번호를 알려 주세요' })
  await expect(pinSheet).toContainText('0004')
  await pinSheet.getByRole('button', { name: '확인' }).click()
  await expect(cards(page).filter({ hasText: '박서연' })).toContainText('잔여 8회')

  await page.reload() // localStorage 유지
  await expect(cards(page)).toHaveCount(4)
  await page.getByRole('button', { name: '로그아웃' }).click()
  await loginAt(page, AM, '박서연', '0004', /#\/student$/)
  await expect(page.getByRole('heading', { name: '박서연님, 안녕하세요' })).toBeVisible()
  await expect(stat(page, '잔여 회차')).toContainText('8회')
})

test('상세: 회차 충전 추가·삭제, 수동 기록 추가·수정·삭제', async ({ page }) => {
  await admin(page)
  await openStudent(page, /^이준호(?!2)/)
  await expect(page.getByRole('heading', { name: '이준호' })).toBeVisible()
  await expect(stat(page, '잔여 회차')).toContainText('4회')

  await page.getByRole('button', { name: '+ 충전' }).click()
  const cr = page.getByRole('dialog', { name: '회차 충전' })
  await cr.getByLabel('메모').fill('10회 등록')
  await cr.getByRole('button', { name: '+10회 충전' }).click()
  await toast(page, '10회 충전했어요')
  await expect(stat(page, '잔여 회차')).toContainText('14회')
  await expect(page.getByRole('list', { name: '충전 내역' })).toContainText('10회 등록')

  await page.getByRole('button', { name: /충전 삭제/ }).click()
  await page.getByRole('dialog', { name: '충전 내역을 삭제할까요?' }).getByRole('button', { name: '삭제' }).click()
  await toast(page, '삭제했어요')
  await expect(stat(page, '잔여 회차')).toContainText('4회')

  await page.getByRole('button', { name: '+ 기록' }).click()
  const add = page.getByRole('dialog', { name: '기록 추가' })
  await add.getByLabel('날짜').fill('2026-12-02')
  await add.getByLabel('진도 · 곡').fill('C 코드')
  await add.getByLabel(/코멘트/).fill('처음인데 잘했어요')
  await add.getByLabel(/비공개 메모/).fill('손톱이 길어요')
  await add.getByRole('button', { name: '저장' }).click()
  await toast(page, '저장했어요')
  const logs = page.getByRole('list', { name: '학습 현황' }).getByRole('listitem')
  await expect(logs).toHaveCount(1)
  await expect(logs.first()).toContainText('1회차')
  await expect(logs.first()).toContainText('수동')
  await expect(logs.first()).toContainText('손톱이 길어요')
  await expect(stat(page, '수업 횟수')).toContainText('1회')
  await expect(stat(page, '잔여 회차')).toContainText('3회')
  await noHorizontalScroll(page)
  await shot(page, 'admin-7-student-detail')

  await logs.first().click()
  const edit = page.getByRole('dialog', { name: '기록 수정' })
  await edit.getByRole('radio', { name: '사전 취소' }).click()
  await edit.getByRole('button', { name: '저장' }).click()
  await expect(logs.first()).toContainText('사전 취소')
  await expect(stat(page, '수업 횟수')).toContainText('0회')
  await expect(stat(page, '잔여 회차')).toContainText('4회') // 사전 취소 = 차감 안 함

  await logs.first().click()
  await page.getByRole('dialog', { name: '기록 수정' }).getByRole('button', { name: '삭제' }).click()
  await page.getByRole('dialog', { name: '기록을 삭제할까요?' }).getByRole('button', { name: '삭제' }).click()
  await expect(page.getByText('아직 수업 기록이 없어요.')).toBeVisible()
})

test('비밀번호 재설정 → 새 비밀번호로 로그인, 종료 처리 → 로그인 차단', async ({ page }) => {
  await admin(page)
  await openStudent(page, /이준호2/)
  await page.getByRole('button', { name: '비밀번호' }).click()
  await page.getByRole('button', { name: '임의 4자리로' }).click()
  const pinSheet = page.getByRole('dialog', { name: '비밀번호를 알려 주세요' })
  const pin = (await pinSheet.locator('p[aria-label^="비밀번호"]').innerText()).trim()
  expect(pin).toMatch(/^\d{4}$/)
  await pinSheet.getByRole('button', { name: '확인' }).click()
  await page.getByRole('button', { name: '로그아웃' }).click()

  if (pin !== '0003') {
    await page.getByLabel('아이디').fill('이준호2')
    await page.getByLabel('비밀번호').fill('0003')
    await page.getByRole('button', { name: '로그인' }).click()
    await expect(page.getByRole('alert')).toContainText('맞지 않아요')
  }
  await loginAt(page, AM, '이준호2', pin, /#\/student$/)
  await page.getByRole('button', { name: '로그아웃' }).click()

  // 기록이 있는 학생 삭제 → 종료 처리 권장
  await loginAt(page, AM, 'admin', '1234', /#\/admin$/)
  await openStudent(page, /이준호2/)
  await page.getByRole('button', { name: '삭제' }).click()
  const del = page.getByRole('dialog', { name: '이준호 학생을 삭제할까요?' })
  await expect(del).toContainText('수업 기록이 2건 있어요')
  await del.getByRole('button', { name: '종료 처리' }).click()
  await toast(page, '종료 처리했어요')
  // 상세 화면엔 숨김 상태의 목록(필터 칩 "종료" 등)도 DOM에 있으므로 보이는 것만
  await expect(page.getByRole('main').getByText('종료', { exact: true }).filter({ visible: true })).toBeVisible()
  await page.getByRole('button', { name: '로그아웃' }).click()

  await page.getByLabel('아이디').fill('이준호2')
  await page.getByLabel('비밀번호').fill(pin)
  await page.getByRole('button', { name: '로그인' }).click()
  // 종료 학생은 파일이 지워져 운영에서는 '맞지 않아요'와 같게 보인다 (SPEC 3.1)
  await expect(page.getByRole('alert')).toContainText('아이디 또는 비밀번호가 맞지 않아요')
})

test('기록 없는 학생 삭제 → 목록으로', async ({ page }) => {
  await admin(page)
  await tab(page, '학생')
  await page.getByRole('button', { name: '학생 추가' }).click()
  const sheet = page.getByRole('dialog', { name: '학생 추가' })
  await sheet.getByLabel('이름').fill('삭제용')
  await sheet.getByRole('button', { name: '학생 추가' }).click()
  await page.getByRole('dialog', { name: '비밀번호를 알려 주세요' }).getByRole('button', { name: '확인' }).click()
  await cards(page).filter({ hasText: '삭제용' }).click()
  await page.getByRole('button', { name: '삭제' }).click()
  await page.getByRole('dialog', { name: '삭제용 학생을 삭제할까요?' }).getByRole('button', { name: '삭제' }).click()
  await expect(page).toHaveURL(/#\/admin\/students$/)
  await expect(cards(page)).toHaveCount(3)
})

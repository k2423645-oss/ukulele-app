import { expect, test, type Locator, type Page } from '@playwright/test'
import { loginAt, noHorizontalScroll, shot, tab, toast } from './helpers'

// 회차 표기 직접 입력·회차 번호에서 제외·잔여 회차 차감 안 함 (SPEC 4.4·4.8), 375px
const WHEN = '2026-12-10T18:00:00+09:00'
const stat = (page: Page, label: string) => page.getByText(label, { exact: true }).locator('..')
const y = async (l: Locator) => (await l.boundingBox())!.y

/** 회차 표기 칸이 상태 버튼 바로 아래, 수업 내용 위 */
async function checkOrder(dialog: Locator) {
  const status = dialog.getByRole('radiogroup', { name: '수업 상태' })
  const label = dialog.getByLabel('회차 표기')
  const box = (await status.boundingBox())!
  expect(await y(label)).toBeGreaterThan(box.y + box.height)
  expect(await y(label)).toBeLessThan(box.y + box.height + 60) // 라벨 한 줄 정도만 사이에
  expect(await y(dialog.getByLabel('회차 번호에서 제외'))).toBeGreaterThan(await y(label))
  expect(await y(dialog.getByLabel(/^수업 내용/))).toBeGreaterThan(await y(dialog.getByLabel('잔여 회차 차감 안 함')))
}

test('체험 수업: 표기 "체험" + 제외 + 차감 안 함 → 다음 수업이 1회차, 관리자·학생 화면 모두', async ({ page }) => {
  await loginAt(page, WHEN, 'admin', '1234', /#\/admin$/)
  await tab(page, '학생')
  await page.getByRole('list', { name: '학생 목록' }).getByRole('listitem').filter({ hasText: /^이준호(?!2)/ }).first().click()
  await expect(stat(page, '잔여 회차')).toContainText('4회')

  // 1) 기록 추가: 체험
  await page.getByRole('button', { name: '+ 기록' }).click()
  const add = page.getByRole('dialog', { name: '기록 추가' })
  await checkOrder(add)
  await add.getByLabel('날짜').fill('2026-12-01')
  await add.getByLabel('회차 표기').fill('체험')
  await add.getByLabel('회차 번호에서 제외').check()
  await add.getByLabel('잔여 회차 차감 안 함').check()
  await add.getByLabel('수업 내용').fill('우쿨렐레 잡는 법')
  await noHorizontalScroll(page)
  await shot(page, 'label-1-log-add')
  await add.getByRole('button', { name: '저장' }).click()
  await toast(page, '저장했어요')

  const logs = page.getByRole('list', { name: '학습 현황' }).getByRole('listitem')
  await expect(logs.first()).toContainText('체험')
  await expect(logs.first()).toContainText('회차 제외')
  await expect(logs.first()).toContainText('차감 안 함')
  await expect(stat(page, '수업 횟수')).toContainText('0회')
  await expect(stat(page, '잔여 회차')).toContainText('4회')

  // 2) 다음 수업은 1회차 (체험을 건너뛰고 셈)
  await page.getByRole('button', { name: '+ 기록' }).click()
  const add2 = page.getByRole('dialog', { name: '기록 추가' })
  await add2.getByLabel('날짜').fill('2026-12-03')
  await add2.getByLabel('수업 내용').fill('C 코드')
  await add2.getByRole('button', { name: '저장' }).click()
  await toast(page, '저장했어요')
  await expect(logs).toHaveCount(2)
  await expect(logs.first()).toContainText('1회차')
  await expect(logs.nth(1)).toContainText('체험')
  await expect(stat(page, '수업 횟수')).toContainText('1회')
  await expect(stat(page, '잔여 회차')).toContainText('3회')
  await noHorizontalScroll(page)
  await shot(page, 'label-2-admin-detail')

  // 3) 기록 수정: 저장한 값이 그대로 열리고, 차감 안 함만 끄면 잔여가 줄어듦
  await logs.nth(1).click()
  const edit = page.getByRole('dialog', { name: '기록 수정' })
  await expect(edit.getByLabel('회차 표기')).toHaveValue('체험')
  await expect(edit.getByLabel('회차 번호에서 제외')).toBeChecked()
  await expect(edit.getByLabel('잔여 회차 차감 안 함')).toBeChecked()
  await edit.getByLabel('잔여 회차 차감 안 함').uncheck()
  await edit.getByRole('button', { name: '저장' }).click()
  await toast(page, '저장했어요')
  await expect(stat(page, '잔여 회차')).toContainText('2회')
  await expect(stat(page, '수업 횟수')).toContainText('1회')
  await expect(logs.nth(1)).not.toContainText('차감 안 함')
  await page.getByRole('button', { name: '로그아웃' }).click()

  // 4) 학생 화면: "체험" 표기, 다음 수업 1회차, 같은 계산
  await loginAt(page, WHEN, '이준호', '0002', /#\/student$/)
  await tab(page, '내 기록')
  const mine = page.getByRole('list', { name: '회차 기록' }).getByRole('listitem')
  await expect(mine).toHaveCount(2)
  await expect(mine.first()).toContainText('1회차')
  await expect(mine.nth(1)).toContainText('체험')
  await expect(mine.nth(1)).not.toContainText('회차 제외') // 관리자용 배지는 학생에게 안 보임
  await expect(stat(page, '수업 횟수')).toContainText('1')
  await expect(stat(page, '잔여 회차')).toContainText('2')
  await noHorizontalScroll(page)
  await shot(page, 'label-3-student-records')
})

test('수업 처리 시트: 상태 바로 아래 회차 표기·체크박스, 저장하면 기록에 표기', async ({ page }) => {
  await loginAt(page, WHEN, 'admin', '1234', /#\/admin$/)
  await tab(page, '일정')
  await page.getByRole('grid').getByRole('button', { name: /^12월 10일/ }).click()
  await page.getByRole('list', { name: '선택한 날 일정' }).getByRole('listitem').getByRole('button', { name: '수업 처리' }).click()
  const sheet = page.getByRole('dialog', { name: '수업 처리' })
  await checkOrder(sheet)
  await sheet.getByLabel('회차 표기').fill('특강')
  await sheet.getByLabel('잔여 회차 차감 안 함').check()
  await noHorizontalScroll(page)
  await shot(page, 'label-4-attendance')
  await sheet.getByRole('button', { name: '저장', exact: true }).click()
  await toast(page, '수업을 처리했어요')

  await tab(page, '학생')
  await page.getByRole('list', { name: '학생 목록' }).getByRole('listitem').filter({ hasText: '김하은' }).first().click()
  const first = page.getByRole('list', { name: '학습 현황' }).getByRole('listitem').first()
  await expect(first).toContainText('특강')
  await expect(first).toContainText('차감 안 함')
  await expect(first).not.toContainText('회차 제외')
})

test('단체 수업 처리: 학생별 회차 표기·체크박스 (이준호2만 체험)', async ({ page }) => {
  await loginAt(page, '2026-12-09T10:00:00+09:00', 'admin', '1234', /#\/admin$/)
  await tab(page, '일정')
  await page.getByRole('grid').getByRole('button', { name: /^12월 19일/ }).click()
  await page.getByRole('list', { name: '선택한 날 일정' }).getByRole('button', { name: '수업 처리' }).click()
  const sheet = page.getByRole('dialog', { name: '수업 처리' })
  await sheet.getByLabel('이준호 회차 표기').fill('체험')
  await sheet.getByLabel('이준호 회차 번호에서 제외').check()
  await sheet.getByLabel('이준호 잔여 회차 차감 안 함').check()
  await expect(sheet.getByLabel('김하은 회차 번호에서 제외')).not.toBeChecked()
  await noHorizontalScroll(page)
  await shot(page, 'label-5-group-attendance')
  await sheet.getByRole('button', { name: '저장', exact: true }).click()
  await toast(page, '수업을 처리했어요')
  await page.getByRole('button', { name: '로그아웃' }).click()

  // 이준호2(단체반 명단의 두 번째 "이준호"): 도입 전 3회·잔여 1 그대로
  await loginAt(page, '2026-12-09T10:00:00+09:00', '이준호2', '0003', /#\/student$/)
  await expect(stat(page, '수업 횟수')).toContainText('3회')
  await expect(stat(page, '잔여 회차')).toContainText('1회')
  await tab(page, '내 기록')
  await expect(page.getByRole('list', { name: '회차 기록' }).getByRole('listitem').first()).toContainText('체험')
})

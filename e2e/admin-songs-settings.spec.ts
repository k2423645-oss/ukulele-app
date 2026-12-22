import { expect, test, type Page } from '@playwright/test'
import { loginAt, noHorizontalScroll, shot, tab, toast } from './helpers'

// 체크리스트 4 — 관리자 신청곡(목업: 준비 중) · 설정 (SPEC 5.3·7.5, 완료 기준 7), 375px
// 신청곡 신청·관리 전체 흐름은 e2e-github (가짜 신청곡 서버)
const AM = '2026-12-09T10:00:00+09:00'
const admin = (page: Page) => loginAt(page, AM, 'admin', '1234', /#\/admin$/)
const logout = (page: Page) => page.getByRole('button', { name: '로그아웃' }).first().click()

test('신청곡: 주소가 없으면 관리자·학생 모두 "준비 중", 레슨곡 메뉴는 숨김 / 설정에서 관리자 키 만들기·저장', async ({ page }) => {
  await admin(page)
  const nav = page.getByRole('navigation', { name: '주요 메뉴' })
  await expect(nav.getByRole('link', { name: '레슨곡' })).toHaveCount(0)
  await tab(page, '신청곡')
  await expect(page.getByText('신청곡은 준비 중이에요')).toBeVisible()
  await page.goto('/#/admin/songs') // 예전 주소 → 홈으로
  await expect(page).toHaveURL(/#\/$|#\/admin$/)

  await tab(page, '설정')
  await expect(page.getByText('신청곡 주소(VITE_REQUESTS_URL)가 아직 없어서')).toBeVisible()
  await expect(page.getByLabel('신청곡 관리자 키 상태')).toHaveText('아직 없어요')
  const keyInput = page.getByLabel('신청곡 관리자 키', { exact: true })
  await keyInput.fill('짧은키')
  await page.getByRole('button', { name: '키 저장' }).click()
  await expect(page.getByRole('alert').filter({ hasText: '16자 이상' })).toBeVisible()
  await page.getByRole('button', { name: '새 키 만들기' }).click()
  const key = await keyInput.inputValue()
  expect(key).toMatch(/^[A-Za-z0-9]{32}$/)
  await expect(keyInput).toHaveAttribute('type', 'text') // 만든 키는 보여서 복사할 수 있음
  await page.getByRole('button', { name: '키 저장' }).click()
  await toast(page, '신청곡 관리자 키를 저장했어요')
  await expect(page.getByLabel('신청곡 관리자 키 상태')).toHaveText(`등록됨 (…${key.slice(-4)})`)
  await expect(keyInput).toHaveValue('')
  await noHorizontalScroll(page)
  await shot(page, 'admin-9-requests-settings')
  await logout(page)

  await loginAt(page, AM, '김하은', '0001', /#\/student$/)
  await tab(page, '신청곡')
  await expect(page.getByText('신청곡은 준비 중이에요')).toBeVisible()
  await noHorizontalScroll(page)
})

test('완료 기준 7: "당일 취소" 차감 OFF → 잔여 즉시 재계산 (관리자·학생 화면)', async ({ page }) => {
  await admin(page)
  await tab(page, '학생')
  const kim = page.getByRole('list', { name: '학생 목록' }).getByRole('listitem').filter({ hasText: '김하은' })
  await expect(kim).toContainText('잔여 11회')
  await tab(page, '설정')
  const sw = page.getByRole('switch', { name: '당일 취소 차감' })
  await expect(sw).toHaveAttribute('aria-checked', 'true')
  await sw.click()
  await toast(page, '당일 취소: 차감 안 함으로 바꿨어요')
  await expect(sw).toHaveAttribute('aria-checked', 'false')
  await noHorizontalScroll(page)
  await shot(page, 'admin-10-settings')
  await tab(page, '학생')
  await expect(kim).toContainText('잔여 12회')
  await logout(page)
  await loginAt(page, AM, '김하은', '0001', /#\/student$/)
  await expect(page.getByText('잔여 회차', { exact: true }).locator('..')).toContainText('12회')
})

test('앱 이름 변경 → 헤더에 반영, 샘플 데이터로 초기화', async ({ page }) => {
  await admin(page)
  await tab(page, '설정')
  await page.getByLabel('앱 이름').fill('하은쌤 우쿨렐레')
  await page.getByRole('button', { name: '저장', exact: true }).click()
  await toast(page, '저장했어요')
  await expect(page.getByRole('banner').getByRole('img', { name: '하은쌤 우쿨렐레' })).toBeVisible()

  // 데이터 하나 바꾸고 → 초기화 → 원래대로
  await tab(page, '학생')
  await page.getByRole('button', { name: '학생 추가' }).click()
  await page.getByRole('dialog', { name: '학생 추가' }).getByLabel('이름').fill('임시학생')
  await page.getByRole('dialog', { name: '학생 추가' }).getByRole('button', { name: '학생 추가' }).click()
  await page.getByRole('dialog', { name: '비밀번호를 알려 주세요' }).getByRole('button', { name: '확인' }).click()
  await expect(page.getByRole('list', { name: '학생 목록' }).getByRole('listitem')).toHaveCount(4)

  await tab(page, '설정')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '백업 내보내기 (JSON)' }).click()
  expect((await download).suggestedFilename()).toMatch(/^ukulele-backup-\d{4}-\d{2}-\d{2}\.json$/)

  await page.getByRole('button', { name: '샘플 데이터로 초기화' }).click()
  await page.getByRole('dialog', { name: '샘플 데이터로 초기화할까요?' }).getByRole('button', { name: '초기화' }).click()
  await toast(page, '샘플 데이터로 초기화했어요')
  await expect(page.getByRole('banner').getByRole('img', { name: 'KIMSISO Ukulele' })).toBeVisible()
  await expect(page.getByLabel('곡 메뉴 이름')).toHaveCount(0) // 레슨곡 숨김과 함께 뺌
  await tab(page, '학생')
  await expect(page.getByRole('list', { name: '학생 목록' }).getByRole('listitem')).toHaveCount(3)
  await page.reload()
  await expect(page.getByRole('list', { name: '학생 목록' }).getByRole('listitem')).toHaveCount(3)
})

test('완료 기준 9 일부: 1440px PC 폭에서도 모든 탭 가로 넘침 없음', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await admin(page)
  for (const name of ['홈', '일정', '학생', '신청곡', '자료실', '설정']) {
    await tab(page, name)
    await expect(page.getByRole('main')).toBeVisible()
    await noHorizontalScroll(page)
  }
  await shot(page, 'admin-11-pc-1440')
  await logout(page)
  await loginAt(page, AM, '김하은', '0001', /#\/student$/)
  for (const name of ['홈', '일정', '신청곡', '자료실', '내 기록']) {
    await tab(page, name)
    await noHorizontalScroll(page)
  }
})

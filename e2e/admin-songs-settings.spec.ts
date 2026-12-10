import { expect, test, type Page } from '@playwright/test'
import { loginAt, noHorizontalScroll, shot, tab, toast } from './helpers'

// 체크리스트 4 — 관리자 레슨곡 · 설정 (SPEC 5.3·6장, 완료 기준 7·8), 375px
const AM = '2026-12-09T10:00:00+09:00'
const admin = (page: Page) => loginAt(page, AM, 'admin', '1234', /#\/admin$/)
const logout = (page: Page) => page.getByRole('button', { name: '로그아웃' }).first().click()

test('완료 기준 8: 레슨곡 링크 입력 · https 검사 · 토요 합주반 대상 → 반 학생만, 새 탭 링크', async ({ page }) => {
  await admin(page)
  await tab(page, '레슨곡')
  await expect(page.getByRole('list', { name: '레슨곡 목록' }).getByRole('listitem')).toHaveCount(4)
  await page.getByRole('button', { name: '레슨곡 추가' }).click()
  const sheet = page.getByRole('dialog', { name: '레슨곡 추가' })
  await sheet.getByLabel('수업 날짜').fill('2026-12-19')
  await sheet.getByLabel('제목').fill('합주반 새 곡')
  await sheet.getByLabel('링크 1 주소').fill('http://drive.google.com/file/d/new/view')
  await expect(sheet.getByRole('alert')).toContainText('링크 주소를 확인해 주세요')
  await sheet.getByRole('button', { name: '공유 설정 도움말' }).click()
  await expect(sheet).toContainText('링크가 있는 모든 사용자')
  await sheet.getByRole('button', { name: '+ 링크 추가' }).click()
  await sheet.getByLabel('링크 2 주소').fill('https://drive.google.com/file/d/tab/view')
  await sheet.getByRole('radio', { name: '학생·단체반 선택' }).click()
  await sheet.getByRole('button', { name: '토요 합주반' }).click()
  await shot(page, 'admin-8-song-sheet')

  // https 가 아니면 저장 거부
  await sheet.getByRole('button', { name: '저장' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'https:// 로 시작해야 해요' }).last()).toBeVisible()
  await expect(sheet).toBeVisible()
  await sheet.getByLabel('링크 1 주소').fill('https://drive.google.com/file/d/new/view')
  await sheet.getByRole('button', { name: '저장' }).click()
  await toast(page, '저장했어요')
  const row = page.getByRole('list', { name: '레슨곡 목록' }).getByRole('listitem').filter({ hasText: '합주반 새 곡' })
  await expect(row).toContainText('12/19 수업용')
  await expect(row).toContainText('토요 합주반')
  await expect(row).toContainText('링크 2')
  await noHorizontalScroll(page)
  await shot(page, 'admin-9-songs')
  await logout(page)

  // 반 학생(이준호2): 다가오는 곡에 보이고 링크는 새 탭
  await loginAt(page, AM, '이준호2', '0003', /#\/student$/)
  await tab(page, '레슨곡')
  await page.getByRole('list', { name: '다가오는 곡' }).getByRole('link', { name: /합주반 새 곡/ }).click()
  await expect(page.getByRole('heading', { name: '합주반 새 곡' })).toBeVisible()
  await expect(page.getByRole('link', { name: '악보', exact: true })).toHaveAttribute('target', '_blank')
  await expect(page.getByRole('link', { name: 'Google Drive 링크' })).toHaveAttribute('href', 'https://drive.google.com/file/d/tab/view')
  await logout(page)

  // 반이 아닌 학생(이준호): 안 보임
  await loginAt(page, AM, '이준호', '0002', /#\/student$/)
  await tab(page, '레슨곡')
  await expect(page.getByText('합주반 새 곡')).toHaveCount(0)
})

test('레슨곡 수정 · 상단 고정 · 삭제', async ({ page }) => {
  await admin(page)
  await tab(page, '레슨곡')
  const rows = page.getByRole('list', { name: '레슨곡 목록' }).getByRole('listitem')
  await rows.filter({ hasText: '작은 별' }).click()
  const sheet = page.getByRole('dialog', { name: '레슨곡 수정' })
  await sheet.getByRole('switch', { name: '상단 고정' }).click()
  await sheet.getByRole('button', { name: '저장' }).click()
  await toast(page, '저장했어요')
  await expect(rows.first()).toContainText('고정')
  await expect(rows.first()).toContainText('작은 별')

  await rows.filter({ hasText: '개인 연습곡' }).click()
  await page.getByRole('dialog', { name: '레슨곡 수정' }).getByRole('button', { name: '삭제', exact: true }).click()
  await page.getByRole('dialog', { name: '곡을 삭제할까요?' }).getByRole('button', { name: '삭제' }).click()
  await toast(page, '삭제했어요')
  await expect(rows).toHaveCount(3)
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

test('앱 이름 · 메뉴 이름 변경 → 헤더·탭에 반영, 샘플 데이터로 초기화', async ({ page }) => {
  await admin(page)
  await tab(page, '설정')
  await page.getByLabel('앱 이름').fill('하은쌤 우쿨렐레')
  await page.getByLabel('곡 메뉴 이름').fill('연습곡')
  await page.getByRole('button', { name: '저장', exact: true }).click()
  await toast(page, '저장했어요')
  await expect(page.getByRole('banner').getByRole('img', { name: '하은쌤 우쿨렐레' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('link', { name: '연습곡' })).toBeVisible()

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
  await expect(page.getByLabel('곡 메뉴 이름')).toHaveValue('레슨곡')
  await tab(page, '학생')
  await expect(page.getByRole('list', { name: '학생 목록' }).getByRole('listitem')).toHaveCount(3)
  await page.reload()
  await expect(page.getByRole('list', { name: '학생 목록' }).getByRole('listitem')).toHaveCount(3)
})

test('완료 기준 9 일부: 1440px PC 폭에서도 모든 탭 가로 넘침 없음', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await admin(page)
  for (const name of ['홈', '일정', '학생', '레슨곡', '설정']) {
    await tab(page, name)
    await expect(page.getByRole('main')).toBeVisible()
    await noHorizontalScroll(page)
  }
  await shot(page, 'admin-11-pc-1440')
  await logout(page)
  await loginAt(page, AM, '김하은', '0001', /#\/student$/)
  for (const name of ['홈', '일정', '레슨곡', '내 기록']) {
    await tab(page, name)
    await noHorizontalScroll(page)
  }
})

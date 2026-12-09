import { expect, test } from '@playwright/test'

// SPEC 12장 1·2번 중 화면 분기 부분 (MockAdapter 기준. 네트워크 응답 검사·403은 Worker 단계에서)

async function login(page: import('@playwright/test').Page, id: string, pw: string) {
  await page.goto('/')
  await page.getByLabel('아이디').fill(id)
  await page.getByLabel('비밀번호').fill(pw)
  await page.getByRole('button', { name: '로그인' }).click()
}

test('로그인 전에는 로그인 화면으로 이동', async ({ page }) => {
  await page.goto('/#/admin')
  await expect(page).toHaveURL(/#\/login$/)
  await expect(page.getByText('아이디는 이름, 비밀번호는 전화번호 뒤 4자리예요.')).toBeVisible()
})

test('학생 김하은 / 5678 → 학생 홈, 관리자 경로 접근 불가', async ({ page }) => {
  await login(page, '김하은', '5678')
  await expect(page).toHaveURL(/#\/student$/)
  await expect(page.getByRole('heading', { name: '김하은님, 안녕하세요' })).toBeVisible()
  const nav = page.getByRole('navigation', { name: '주요 메뉴' })
  await expect(nav.getByRole('link')).toHaveText(['홈', '일정', '레슨곡', '내 기록'])
  await expect(page.getByRole('button', { name: '추가' })).toHaveCount(0)

  await page.goto('/#/admin/students')
  await expect(page).toHaveURL(/#\/student$/)

  // 새로고침해도 로그인 유지
  await page.reload()
  await expect(page.getByRole('heading', { name: '김하은님, 안녕하세요' })).toBeVisible()
})

test('관리자 admin / 1234 → 관리자 홈, 로그아웃', async ({ page }) => {
  await login(page, 'admin', '1234')
  await expect(page).toHaveURL(/#\/admin$/)
  const nav = page.getByRole('navigation', { name: '주요 메뉴' })
  await expect(nav.getByRole('link')).toHaveText(['홈', '일정', '학생', '레슨곡', '설정'])
  await expect(page.getByRole('button', { name: '추가' })).toBeVisible()

  await page.goto('/#/student')
  await expect(page).toHaveURL(/#\/admin$/)

  await page.getByRole('button', { name: '로그아웃' }).click()
  await expect(page).toHaveURL(/#\/login$/)
})

test('비밀번호 키패드: 학생은 숫자, 관리자 ID는 일반', async ({ page }) => {
  await page.goto('/#/login')
  const pw = page.getByLabel('비밀번호')
  await page.getByLabel('아이디').fill('김하은')
  await expect(pw).toHaveAttribute('inputmode', 'numeric')
  await page.getByLabel('아이디').fill('admin')
  await expect(pw).toHaveAttribute('inputmode', 'text')
})

test('5회 실패 → 잠금 안내', async ({ page }) => {
  for (let i = 1; i <= 4; i++) {
    await login(page, '이준호', '0000')
    await expect(page.getByRole('alert')).toHaveText(`!아이디 또는 비밀번호가 맞지 않아요 (${i}/5)`)
  }
  await login(page, '이준호', '0000')
  await expect(page.getByRole('alert')).toContainText('15분 뒤에 다시 시도해 주세요')
  // 잠금 중에는 맞는 비밀번호도 거부
  await login(page, '이준호', '3333')
  await expect(page.getByRole('alert')).toContainText('15분 뒤에 다시 시도해 주세요')
})

test('375px 에서 가로 스크롤 없음', async ({ page }) => {
  await page.goto('/#/login')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  expect(overflow).toBe(false)
  await login(page, 'admin', '1234')
  await expect(page).toHaveURL(/#\/admin$/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false)
  await page.screenshot({ path: 'test-results/admin-375.png' })
})

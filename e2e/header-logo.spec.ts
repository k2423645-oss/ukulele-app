import { expect, test, type Page } from '@playwright/test'
import { loginAt, shot, tab } from './helpers'

// 상단 헤더: 앱 이름 글자 없이 로고만 · 모바일 40px / PC 48px · 누르면 각자 홈 · alt 는 앱 이름
const AM = '2026-12-09T10:00:00+09:00'

async function checkHeader(page: Page, size: number, home: RegExp, otherTab: string, other: RegExp, name: string) {
  const banner = page.getByRole('banner')
  const logo = banner.getByRole('img', { name: 'KIMSISO Ukulele' })
  await expect(logo).toBeVisible()
  await expect(banner).not.toContainText('KIMSISO Ukulele') // 글자로는 안 보임
  const box = (await logo.boundingBox())!
  expect(Math.round(box.width)).toBe(size)
  expect(Math.round(box.height)).toBe(size)
  await shot(page, name)

  await tab(page, otherTab)
  await expect(page).toHaveURL(other)
  await banner.getByRole('link', { name: 'KIMSISO Ukulele' }).click()
  await expect(page).toHaveURL(home)
}

for (const [label, width, size] of [
  ['375px', 375, 40],
  ['PC 1440px', 1440, 48],
] as const) {
  test(`헤더 로고 (${label}): 관리자 → 관리자 홈`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await loginAt(page, AM, 'admin', '1234', /#\/admin$/)
    await checkHeader(page, size, /#\/admin$/, '학생', /#\/admin\/students$/, `header-admin-${width}`)
  })

  test(`헤더 로고 (${label}): 학생 → 학생 홈`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await loginAt(page, AM, '김하은', '0001', /#\/student$/)
    await checkHeader(page, size, /#\/student$/, '일정', /#\/student\/schedule$/, `header-student-${width}`)
  })
}

test('로그인 화면: 로고만, 앱 이름은 alt 로', async ({ page }) => {
  await page.goto('/#/login')
  await expect(page.getByRole('heading', { name: 'KIMSISO Ukulele' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'KIMSISO Ukulele' })).toBeVisible()
  await expect(page.locator('body')).not.toContainText('KIMSISO Ukulele')
  await shot(page, 'login-logo-only')
  await expect(page).toHaveTitle('KIMSISO Ukulele')
})

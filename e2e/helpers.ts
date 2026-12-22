import { expect, type Page } from '@playwright/test'

/** 서울 시각 고정 후 로그인 */
export async function loginAt(page: Page, when: string, id: string, pw: string, home: RegExp) {
  await page.clock.setFixedTime(new Date(when))
  await page.goto('/#/login')
  await page.getByLabel('아이디').fill(id)
  await page.getByLabel('비밀번호').fill(pw)
  await page.getByRole('button', { name: '로그인' }).click()
  await expect(page).toHaveURL(home)
}

/** 하단 탭 이동 — 관리자 "설정"은 헤더 오른쪽 톱니바퀴 */
export const tab = (page: Page, name: string) =>
  name === '설정'
    ? page.getByRole('banner').getByRole('link', { name: '설정' }).click()
    : page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('link', { name, exact: true }).click()

export async function noHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
}

export const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/screens/${name}.png`, fullPage: true })

/** 토스트 문구 확인 */
export const toast = (page: Page, text: string | RegExp) => expect(page.getByRole('status').filter({ hasText: text })).toBeVisible()

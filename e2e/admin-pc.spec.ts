import { expect, test, type Locator, type Page } from '@playwright/test'
import { loginAt, noHorizontalScroll, shot, tab } from './helpers'

// SPEC 5.0: PC(≥1024px)에서는 관리자 화면만 2단(목록 | 상세)
const AM = '2026-12-09T10:00:00+09:00'
const PC = { width: 1440, height: 900 }
const admin = (page: Page) => loginAt(page, AM, 'admin', '1234', /#\/admin$/)
const box = async (l: Locator) => (await l.boundingBox())!
/** a 가 b 의 왼쪽에 있음. sameRow 면 위아래로도 겹쳐야 함 (나란히) */
async function sideBySide(a: Locator, b: Locator, sameRow = true) {
  const [x, y] = [await box(a), await box(b)]
  expect(x.x + x.width).toBeLessThanOrEqual(y.x)
  if (!sameRow) return
  expect(x.y).toBeLessThan(y.y + y.height)
  expect(y.y).toBeLessThan(x.y + x.height)
}

test.describe('PC 1440px', () => {
  test.use({ viewport: PC })

  test('학생: 목록 | 상세, 고른 학생 표시, 목록은 그대로', async ({ page }) => {
    await admin(page)
    await tab(page, '학생')
    const list = page.getByRole('list', { name: '학생 목록' })
    await expect(page.getByText('왼쪽 목록에서 학생을 고르면')).toBeVisible()
    await list.getByRole('link', { name: /김하은/ }).click()
    await expect(page).toHaveURL(/#\/admin\/students\/s_001$/)
    const heading = page.getByRole('heading', { name: '김하은', level: 1 })
    await expect(heading).toBeVisible()
    await expect(list).toBeVisible()
    await sideBySide(list, heading, false) // 목록은 왼쪽 칸(전환·검색 아래), 제목은 오른쪽 칸 맨 위
    await expect(list.getByRole('link', { name: /김하은/ })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('link', { name: '‹ 학생' })).toBeHidden() // PC 에선 뒤로 링크 숨김
    // + 버튼이 오른쪽 상세를 가리지 않도록: PC 에선 목록 위 버튼만
    await expect(page.getByRole('button', { name: '학생 추가', exact: true })).toBeHidden()
    await expect(page.getByRole('button', { name: '+ 학생 추가' })).toBeVisible()
    await noHorizontalScroll(page)
    await shot(page, 'pc-1-students')

    await list.getByRole('link', { name: /^이준호 남성/ }).click()
    await expect(page.getByRole('heading', { name: '이준호', level: 1 })).toBeVisible()
    await expect(list.getByRole('link', { name: /김하은/ })).not.toHaveAttribute('aria-current', 'page')

    // 단체반 보기는 한 단으로 넓게, 두 칸 카드
    await page.getByRole('radio', { name: '단체반' }).click()
    await expect(page).toHaveURL(/#\/admin\/students\?view=groups$/)
    await expect(page.getByRole('list', { name: '단체반 목록' })).toBeVisible()
    await expect(list).toBeHidden()
  })

  test('일정: 달력 | 선택한 날 일정 · 홈: 집계 | 오늘의 레슨', async ({ page }) => {
    await admin(page)
    await tab(page, '일정')
    const calendar = page.getByRole('grid')
    await calendar.getByRole('button', { name: /^12월 15일/ }).click()
    await sideBySide(calendar, page.getByRole('list', { name: '선택한 날 일정' }))
    await noHorizontalScroll(page)
    await shot(page, 'pc-2-schedule')

    await tab(page, '홈')
    await sideBySide(page.getByRole('heading', { name: '12월 현황' }), page.getByRole('heading', { name: /오늘의 레슨/ }))
    await shot(page, 'pc-3-home')
  })

  test('시트는 화면 가운데 창으로', async ({ page }) => {
    await admin(page)
    await tab(page, '일정')
    await page.getByRole('button', { name: '일정 추가' }).click()
    const b = await box(page.getByRole('dialog', { name: '일정 추가' }))
    expect(b.y).toBeGreaterThan(20)
    expect(b.y + b.height).toBeLessThan(PC.height - 20) // 아래에 붙지 않음
    expect(Math.abs(b.x + b.width / 2 - PC.width / 2)).toBeLessThan(2) // 가로 가운데
    await shot(page, 'pc-4-sheet')
  })

  test('학생 화면은 PC에서도 480px 그대로 (관리자만 2단)', async ({ page }) => {
    await loginAt(page, AM, '김하은', '0001', /#\/student$/)
    expect((await box(page.getByRole('main'))).width).toBeLessThanOrEqual(480)
  })
})

test('휴대폰 375px: 학생 상세에서는 목록이 숨고 뒤로 링크가 보임', async ({ page }) => {
  await admin(page)
  await tab(page, '학생')
  await expect(page.getByText('왼쪽 목록에서 학생을 고르면')).toBeHidden()
  await page.getByRole('list', { name: '학생 목록' }).getByRole('link', { name: /김하은/ }).click()
  await expect(page.getByRole('heading', { name: '김하은', level: 1 })).toBeVisible()
  await expect(page.getByRole('list', { name: '학생 목록' })).toBeHidden()
  await expect(page.getByRole('button', { name: '학생 추가' })).toBeHidden()
  await page.getByRole('link', { name: '‹ 학생' }).click()
  await expect(page.getByRole('list', { name: '학생 목록' })).toBeVisible()
  // 일정은 위아래로 (달력 아래에 목록)
  await tab(page, '일정')
  const cal = await box(page.getByRole('grid'))
  const title = await box(page.getByRole('heading', { name: '12월 9일 (수)' }))
  expect(title.y).toBeGreaterThan(cal.y + cal.height)
})

import { expect, test, type Page } from '@playwright/test'
import { loginAt, noHorizontalScroll, shot, toast } from './helpers'

// 관리자 홈 월간 현황 카드 → 목록 (SPEC 5.3). 오늘 = 2026-12-09
const AM = '2026-12-09T10:00:00+09:00'
const admin = (page: Page) => loginAt(page, AM, 'admin', '1234', /#\/admin$/)
const card = (page: Page, label: string) => page.getByRole('group', { name: /현황$/ }).getByRole('button', { name: new RegExp(`^${label}`) })
const cardNumber = async (page: Page, label: string) => Number((await card(page, label).innerText()).replace(/\D/g, ''))

test.describe('휴대폰 375px: 아래 시트', () => {
  test('레슨 완료: 학생별 요약 + 날짜순 목록, 숫자 = 목록 건수, 이름 → 학생 상세', async ({ page }) => {
    await admin(page)
    await card(page, '레슨 완료').click()
    const sheet = page.getByRole('dialog', { name: '12월 레슨 완료 2건' })
    await expect(sheet.getByRole('list', { name: '학생별 완료 횟수' })).toHaveText([/김하은\s*2회/])
    const rows = sheet.getByRole('list', { name: '레슨 완료 목록' }).getByRole('listitem')
    await expect(rows).toHaveCount(await cardNumber(page, '레슨 완료'))
    await expect(rows.nth(0)).toContainText('12월 5일 (토)')
    await expect(rows.nth(0)).toContainText('합주: 작은 별')
    await expect(rows.nth(1)).toContainText('12월 8일 (화)')
    await expect(rows.nth(1)).toContainText('스트로크가 안정적이에요.')
    await expect(rows.nth(1)).not.toContainText('칼립소') // 코멘트는 첫 줄만
    await noHorizontalScroll(page)
    await shot(page, 'home-1-completed-sheet')
    await rows.nth(0).getByRole('link', { name: '김하은' }).click()
    await expect(page).toHaveURL(/#\/admin\/students\/s_001$/)
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('취소: 종류·차감 여부·보강 일정 여부 (결석 포함)', async ({ page }) => {
    await admin(page)
    await card(page, '취소').click()
    const sheet = page.getByRole('dialog', { name: '12월 취소 2건' })
    const rows = sheet.getByRole('list', { name: '취소 목록' }).getByRole('listitem')
    await expect(rows).toHaveCount(await cardNumber(page, '취소'))
    await expect(rows.nth(0)).toContainText('12월 1일 (화)')
    await expect(rows.nth(0)).toContainText('김하은')
    await expect(rows.nth(0)).toContainText('당일 취소')
    await expect(rows.nth(0)).toContainText('차감')
    await expect(rows.nth(0)).toContainText('보강 없음')
    await expect(rows.nth(1)).toContainText('이준호(이준호2)')
    await expect(rows.nth(1)).toContainText('결석')
    await shot(page, 'home-2-cancel-sheet')
  })

  test('사전 취소 + 보강 → 취소 목록에 "차감 안 함 · 보강 날짜"', async ({ page }) => {
    await admin(page)
    await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('link', { name: '일정', exact: true }).click()
    await page.getByRole('grid').getByRole('button', { name: /^12월 10일/ }).click()
    await page.getByRole('list', { name: '선택한 날 일정' }).getByRole('button', { name: '일정 취소' }).click()
    await page.getByRole('dialog', { name: '수업 처리' }).getByRole('button', { name: '저장하고 보강 일정 잡기' }).click()
    const mk = page.getByRole('dialog', { name: '보강 일정 추가' })
    await mk.getByLabel('날짜', { exact: true }).fill('2026-12-12')
    await mk.getByRole('button', { name: '일정 추가' }).click()
    await toast(page, '일정 1건을 추가했어요')
    await page.getByRole('navigation', { name: '주요 메뉴' }).getByRole('link', { name: '홈', exact: true }).click()
    await card(page, '취소').click()
    const row = page.getByRole('dialog', { name: '12월 취소 3건' }).getByRole('listitem').filter({ hasText: '12월 10일' })
    await expect(row).toContainText('사전 취소')
    await expect(row).toContainText('차감 안 함')
    await expect(row).toContainText('보강 12월 12일 (토)')
  })

  test('레슨 회원: 휴강 제외, 잔여 적은 순, 완료/예정 · 신규 등록 0건 빈 상태 · 월 이동', async ({ page }) => {
    await admin(page)
    await card(page, '레슨 회원').click()
    const rows = page.getByRole('dialog', { name: '12월 레슨 회원 2명' }).getByRole('list', { name: '레슨 회원 목록' }).getByRole('listitem')
    await expect(rows).toHaveCount(2)
    await expect(rows.nth(0)).toContainText('이준호')
    await expect(rows.nth(0)).toContainText('완료 0 / 예정 1')
    await expect(rows.nth(0)).toContainText('잔여 4회')
    await expect(rows.nth(1)).toContainText('김하은')
    await expect(rows.nth(1)).toContainText('완료 2 / 예정 7')
    await expect(rows.nth(1)).toContainText('잔여 11회')
    await page.getByRole('button', { name: '닫기' }).click()

    await card(page, '신규 등록').click()
    await expect(page.getByRole('dialog', { name: '12월 신규 등록 0명' })).toContainText('이번 달 신규 등록이 없어요')
    await page.getByRole('button', { name: '닫기' }).click()

    // 6월로: 이준호 신규 등록
    for (let i = 0; i < 6; i++) await page.getByRole('button', { name: '이전 달 현황' }).click()
    await expect(page.getByRole('heading', { name: '6월 현황' })).toBeVisible()
    expect(await cardNumber(page, '신규 등록')).toBe(1)
    await card(page, '신규 등록').click()
    const n = page.getByRole('dialog', { name: '6월 신규 등록 1명' }).getByRole('listitem')
    await expect(n).toHaveText([/이준호.*등록일 2026\. 6\. 3\..*잔여 4회/])
    await page.getByRole('button', { name: '닫기' }).click()
    // 11월: 이관 기록 제외 → 완료 1 (11/24), 빈 상태 문구는 "11월 …"
    for (let i = 0; i < 5; i++) await page.getByRole('button', { name: '다음 달 현황' }).click()
    await expect(page.getByRole('heading', { name: '11월 현황' })).toBeVisible()
    expect(await cardNumber(page, '레슨 완료')).toBe(1)
    await card(page, '취소').click()
    await expect(page.getByRole('dialog', { name: '11월 취소 0건' })).toContainText('11월 취소·결석이 없어요')
    await page.getByRole('button', { name: '닫기' }).click()
    // 연도가 바뀌면 연도 표시
    for (let i = 0; i < 2; i++) await page.getByRole('button', { name: '다음 달 현황' }).click()
    await expect(page.getByRole('heading', { name: '2027년 1월 현황' })).toBeVisible()
  })
})

test.describe('PC 1440px: 오른쪽 상세 칸', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('카드를 누르면 오늘의 레슨 자리에 목록, 시트 없음, 닫으면 돌아옴', async ({ page }) => {
    await admin(page)
    await expect(page.getByRole('heading', { name: /오늘의 레슨/ })).toBeVisible()
    await card(page, '레슨 완료').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const title = page.getByRole('heading', { name: '12월 레슨 완료 2건' })
    await expect(title).toBeVisible()
    await expect(card(page, '레슨 완료')).toHaveAttribute('aria-pressed', 'true')
    const [c, t] = [(await page.getByRole('heading', { name: '12월 현황' }).boundingBox())!, (await title.boundingBox())!]
    expect(c.x + c.width).toBeLessThan(t.x) // 오른쪽 칸
    await expect(page.getByRole('heading', { name: /오늘의 레슨/ })).toHaveCount(0)
    await shot(page, 'home-3-pc-detail')

    await card(page, '취소').click() // 다른 카드로 바로 전환
    await expect(page.getByRole('heading', { name: '12월 취소 2건' })).toBeVisible()
    await page.getByRole('button', { name: '이전 달 현황' }).click() // 열린 채로 월 이동
    await expect(page.getByRole('heading', { name: '11월 취소 0건' })).toBeVisible()
    await page.getByRole('button', { name: '목록 닫기' }).click()
    await expect(page.getByRole('heading', { name: /오늘의 레슨/ })).toBeVisible()
  })
})

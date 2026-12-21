import { expect, test, type Locator, type Page } from '@playwright/test'
import { loginAt, noHorizontalScroll, shot, tab, toast } from './helpers'

// 코멘트·비공개 메모 입력칸: 예전(2줄)의 약 2배 높이, 내용이 길면 자동으로 늘어나고,
// 키보드가 올라와도(보이는 영역이 줄어도) 저장 버튼과 입력칸이 가려지지 않는다 (375px)
const WHEN = '2026-12-10T18:00:00+09:00'
const KEYBOARD = 336 // 375px 폰의 대략적인 한글 키보드 높이

/** 실제 키보드 대신 visualViewport 를 흉내 낸다 (Playwright 는 소프트 키보드를 띄울 수 없음) */
async function fakeVisualViewport(page: Page) {
  await page.addInitScript(() => {
    const vv = new EventTarget() as EventTarget & { width: number; height: number; offsetTop: number; offsetLeft: number; scale: number }
    Object.assign(vv, { width: innerWidth, height: innerHeight, offsetTop: 0, offsetLeft: 0, scale: 1 })
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true })
    ;(window as unknown as { __keyboard: (h: number) => void }).__keyboard = (h: number) => {
      vv.height = innerHeight - h
      vv.dispatchEvent(new Event('resize'))
    }
  })
}
const keyboard = (page: Page, h: number) => page.evaluate((h) => (window as unknown as { __keyboard: (h: number) => void }).__keyboard(h), h)

const height = async (l: Locator) => (await l.boundingBox())!.height

/** 보이는 영역(0 ~ 812-키보드) 안에 완전히 들어오는지 */
async function inView(l: Locator, bottomLimit: number) {
  const b = (await l.boundingBox())!
  expect(b.y).toBeGreaterThanOrEqual(0)
  expect(b.y + b.height).toBeLessThanOrEqual(bottomLimit + 0.5)
}

async function checkSheet(page: Page, dialog: Locator, name: string) {
  const progress = dialog.getByLabel(/^수업 내용/)
  const comment = dialog.getByLabel('💬 선생님 코멘트')
  const note = dialog.getByLabel('🔒 비공개 · 학생에게 안 보여요')
  const save = dialog.getByRole('button', { name: '저장', exact: true })

  // 기본 높이: 4~5줄 (예전 2줄 ≈ 65px 의 약 2배), 수업 내용 칸은 그대로 8줄
  for (const f of [comment, note]) {
    await f.fill('')
    const h = await height(f)
    expect(h).toBeGreaterThanOrEqual(120)
    expect(h).toBeLessThanOrEqual(145)
  }
  await progress.fill('')
  expect(await progress.evaluate((e) => (e as HTMLTextAreaElement).rows)).toBe(8)

  // 내용이 길면 자동으로 늘어난다
  const base = await height(comment)
  await comment.fill(Array.from({ length: 9 }, (_, i) => `${i + 1}줄째 코멘트`).join('\n'))
  expect(await height(comment)).toBeGreaterThan(base + 60)
  await note.fill(Array.from({ length: 9 }, (_, i) => `${i + 1}줄째 메모`).join('\n'))
  expect(await height(note)).toBeGreaterThan(base + 60)

  // 키보드가 올라온 상태: 입력 중인 칸과 저장 버튼이 보이는 영역 안에
  const limit = 812 - KEYBOARD
  for (const f of [comment, note]) {
    await f.focus()
    await keyboard(page, KEYBOARD)
    await page.waitForTimeout(100)
    await inView(save, limit)
    // 입력칸 전체가 다 안 들어갈 만큼 길면 최소한 일부(커서 줄)는 보여야 한다
    const b = (await f.boundingBox())!
    expect(b.y).toBeLessThan(limit - 30)
    expect(b.y + b.height).toBeGreaterThan(30)
    // 기본 높이 칸은 통째로 보인다
    await f.fill('짧게')
    await f.evaluate((e) => e.scrollIntoView({ block: 'nearest' }))
    await inView(f, limit)
    await inView(save, limit)
    await keyboard(page, 0)
  }
  await comment.focus()
  await keyboard(page, KEYBOARD)
  await page.waitForTimeout(100)
  await noHorizontalScroll(page)
  await shot(page, name)
  await keyboard(page, 0)
}

test('코멘트·비공개 메모 입력칸: 2배 높이·자동 늘어남·키보드에 안 가림 (수업 처리·기록 수정)', async ({ page }) => {
  await fakeVisualViewport(page)
  await loginAt(page, WHEN, 'admin', '1234', /#\/admin$/)

  // 1) 수업 처리 시트
  await tab(page, '일정')
  await page.getByRole('grid').getByRole('button', { name: /^12월 10일/ }).click()
  await page.getByRole('list', { name: '선택한 날 일정' }).getByRole('listitem').getByRole('button', { name: '수업 처리' }).click()
  const sheet = page.getByRole('dialog', { name: '수업 처리' })
  await checkSheet(page, sheet, 'note-fields-1-attendance')
  await sheet.getByLabel(/^수업 내용/).fill('C 코드')
  await sheet.getByLabel('💬 선생님 코멘트').fill('첫 줄\n둘째 줄')
  await sheet.getByRole('button', { name: '저장', exact: true }).click()
  await toast(page, '수업을 처리했어요')

  // 2) 기록 수정 시트
  await tab(page, '학생')
  await page.getByRole('list', { name: '학생 목록' }).getByRole('listitem').filter({ hasText: '김하은' }).first().click()
  await page.getByRole('list', { name: '학습 현황' }).getByRole('listitem').filter({ hasText: '첫 줄' }).click()
  const edit = page.getByRole('dialog', { name: '기록 수정' })
  await expect(edit.getByLabel('💬 선생님 코멘트')).toHaveValue('첫 줄\n둘째 줄')
  await checkSheet(page, edit, 'note-fields-2-log-edit')
})

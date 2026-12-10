import { expect, test, type Page } from '@playwright/test'
import { loginAt, noHorizontalScroll, shot, tab, toast } from './helpers'

// 단체반 관리 (SPEC 5.3·4.2), 375px. 오늘 = 2026-12-09
const AM = '2026-12-09T10:00:00+09:00'
const admin = (page: Page) => loginAt(page, AM, 'admin', '1234', /#\/admin$/)
const groups = (page: Page) => page.getByRole('list', { name: '단체반 목록' }).getByRole('listitem')
const openGroups = async (page: Page) => {
  await tab(page, '학생')
  await page.getByRole('radio', { name: '단체반' }).click()
  await expect(page).toHaveURL(/view=groups/)
}
const day = (page: Page, label: RegExp) => page.getByRole('grid').getByRole('button', { name: label })
const dayList = (page: Page) => page.getByRole('list', { name: '선택한 날 일정' }).getByRole('listitem')

test('학생 탭 [학생 | 단체반] 전환 · 목록 · 새로고침 유지', async ({ page }) => {
  await admin(page)
  await tab(page, '학생')
  await expect(page.getByRole('radio', { name: '학생' })).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('list', { name: '학생 목록' })).toBeVisible()
  await page.getByRole('radio', { name: '단체반' }).click()
  await expect(groups(page)).toHaveCount(1)
  await expect(groups(page).first()).toContainText('토요 합주반')
  await expect(groups(page).first()).toContainText('2명')
  await expect(groups(page).first()).toContainText('김하은, 이준호(이준호2)')
  await expect(groups(page).first()).toContainText('예정 일정 4건')
  await page.reload()
  await expect(groups(page)).toHaveCount(1) // ?view=groups 유지
  await noHorizontalScroll(page)
  await shot(page, 'groups-1-list')
})

test('단체반 추가 → 일정 추가·레슨곡 대상에 나옴', async ({ page }) => {
  await admin(page)
  await openGroups(page)
  await page.getByRole('button', { name: '단체반 추가' }).click()
  const sheet = page.getByRole('dialog', { name: '단체반 추가' })
  await sheet.getByLabel('반 이름').fill('토요 합주반')
  await sheet.getByRole('button', { name: '김하은' }).click()
  await sheet.getByRole('button', { name: '단체반 추가' }).click()
  await expect(page.getByRole('alert').filter({ hasText: '이미 있는 반 이름' })).toBeVisible()
  await sheet.getByLabel('반 이름').fill('평일 저녁반')
  await sheet.getByRole('button', { name: '이준호', exact: true }).click()
  await shot(page, 'groups-2-add')
  await sheet.getByRole('button', { name: '단체반 추가' }).click()
  await toast(page, '단체반을 추가했어요')
  await expect(groups(page)).toHaveCount(2)
  await expect(groups(page).filter({ hasText: '평일 저녁반' })).toContainText('2명')

  await tab(page, '일정')
  await page.getByRole('button', { name: '일정 추가' }).click()
  const add = page.getByRole('dialog', { name: '일정 추가' })
  await add.getByRole('radio', { name: '단체반' }).click()
  await expect(add.getByLabel('단체반').locator('option')).toHaveText(['토요 합주반 (2명)', '평일 저녁반 (2명)'])
})

test('명단 변경 → "이후 일정에도 반영" 예: 오늘 이후 미처리 일정만 바뀜', async ({ page }) => {
  await admin(page)
  await openGroups(page)
  await groups(page).first().click()
  const sheet = page.getByRole('dialog', { name: '단체반 수정' })
  await sheet.getByRole('button', { name: '이준호', exact: true }).click() // 이준호(s_002) 추가
  await expect(sheet).toContainText('명단 (3명)')
  await sheet.getByRole('button', { name: '저장' }).click()
  const ask = page.getByRole('dialog', { name: '이후 일정에도 반영할까요?' })
  await expect(ask).toContainText('12월 9일 (수)')
  await expect(ask).toContainText('4건')
  await shot(page, 'groups-3-apply')
  await ask.getByRole('button', { name: '예, 반영할게요' }).click()
  await toast(page, '일정 4건에 반영했어요')
  await expect(groups(page).first()).toContainText('3명')

  // 미래 일정(12/19)은 3명, 지난 일정(12/5)은 2명 그대로
  await tab(page, '일정')
  await day(page, /^12월 19일/).click()
  await dayList(page).getByRole('button', { name: '수업 처리' }).click()
  await expect(page.getByRole('dialog', { name: '수업 처리' }).getByRole('list', { name: '학생별 상태' }).getByRole('listitem')).toHaveCount(3)
  await page.getByRole('button', { name: '닫기' }).click()
  await day(page, /^12월 5일/).click()
  await dayList(page).getByRole('button', { name: '처리 수정' }).click()
  await expect(page.getByRole('dialog', { name: '수업 처리 수정' }).getByRole('list', { name: '학생별 상태' }).getByRole('listitem')).toHaveCount(2)
  await page.getByRole('button', { name: '닫기' }).click()

  // 새로 들어간 이준호 학생 화면에 합주반 일정이 보임
  await page.getByRole('button', { name: '로그아웃' }).first().click()
  await loginAt(page, AM, '이준호', '0002', /#\/student$/)
  await tab(page, '일정')
  await expect(page.getByRole('list', { name: '다가오는 수업' })).toContainText('토요 합주반')
})

test('명단 변경 → 반영 안 함: 일정 명단은 그대로', async ({ page }) => {
  await admin(page)
  await openGroups(page)
  await groups(page).first().click()
  const sheet = page.getByRole('dialog', { name: '단체반 수정' })
  await sheet.getByRole('button', { name: '김하은' }).click() // 김하은 빼기
  await sheet.getByRole('button', { name: '저장' }).click()
  await page.getByRole('dialog', { name: '이후 일정에도 반영할까요?' }).getByRole('button', { name: '아니요, 반 명단만 바꿀게요' }).click()
  await toast(page, '저장했어요')
  await expect(groups(page).first()).toContainText('1명')
  await tab(page, '일정')
  await day(page, /^12월 19일/).click()
  await dayList(page).getByRole('button', { name: '수업 처리' }).click()
  await expect(page.getByRole('dialog', { name: '수업 처리' }).getByRole('list', { name: '학생별 상태' }).getByRole('listitem')).toHaveCount(2)
})

test('기록 있는 반은 "사용 안 함" → 일정 추가·레슨곡 대상에서 빠지고 다시 사용 가능', async ({ page }) => {
  await admin(page)
  await openGroups(page)
  await groups(page).first().click()
  const sheet = page.getByRole('dialog', { name: '단체반 수정' })
  await expect(sheet.getByRole('button', { name: '삭제', exact: true })).toHaveCount(0) // 기록 있음 → 삭제 버튼 없음
  await sheet.getByRole('button', { name: '사용 안 함' }).click()
  const confirm = page.getByRole('dialog', { name: '사용 안 함으로 바꿀까요?' })
  await expect(confirm).toContainText('예정 일정 4건은 그대로 남아요')
  await confirm.getByRole('button', { name: '사용 안 함' }).click()
  await toast(page, '사용 안 함으로 바꿨어요')
  await expect(groups(page).first()).toContainText('사용 안 함')

  await tab(page, '일정')
  await page.getByRole('button', { name: '일정 추가' }).click()
  const add = page.getByRole('dialog', { name: '일정 추가' })
  await add.getByRole('radio', { name: '단체반' }).click()
  await expect(add).toContainText('사용 중인 단체반이 없어요')
  await page.getByRole('button', { name: '닫기' }).click()
  await day(page, /^12월 5일/).click()
  await expect(dayList(page)).toContainText('토요 합주반') // 지난 기록엔 이름 유지

  await tab(page, '레슨곡')
  await page.getByRole('button', { name: '레슨곡 추가' }).click()
  await page.getByRole('radio', { name: '학생·단체반 선택' }).click()
  await expect(page.getByRole('group', { name: '공개할 학생·단체반' }).getByRole('button', { name: '토요 합주반' })).toHaveCount(0)
  await page.getByRole('button', { name: '닫기' }).click()

  await openGroups(page)
  await groups(page).first().click()
  await page.getByRole('dialog', { name: '단체반 수정' }).getByRole('button', { name: '다시 사용' }).click()
  await toast(page, '다시 사용해요')
  await expect(groups(page).first()).not.toContainText('사용 안 함')
})

test('기록 없는 반은 삭제 (그 반 일정도 함께)', async ({ page }) => {
  await admin(page)
  await openGroups(page)
  await page.getByRole('button', { name: '단체반 추가' }).click()
  const sheet = page.getByRole('dialog', { name: '단체반 추가' })
  await sheet.getByLabel('반 이름').fill('삭제할 반')
  await sheet.getByRole('button', { name: '김하은' }).click()
  await sheet.getByRole('button', { name: '단체반 추가' }).click()
  await toast(page, '단체반을 추가했어요')

  await tab(page, '일정')
  await page.getByRole('button', { name: '일정 추가' }).click()
  const add = page.getByRole('dialog', { name: '일정 추가' })
  await add.getByRole('radio', { name: '단체반' }).click()
  await add.getByLabel('단체반').selectOption({ label: '삭제할 반 (1명)' })
  await add.getByLabel('날짜', { exact: true }).fill('2026-12-11')
  await add.getByRole('button', { name: '일정 추가' }).click()
  await toast(page, '일정 1건을 추가했어요')

  await openGroups(page)
  await groups(page).filter({ hasText: '삭제할 반' }).click()
  await page.getByRole('dialog', { name: '단체반 수정' }).getByRole('button', { name: '삭제', exact: true }).click()
  const confirm = page.getByRole('dialog', { name: '삭제할 반 반을 삭제할까요?' })
  await expect(confirm).toContainText('일정 1건도 함께 삭제돼요')
  await confirm.getByRole('button', { name: '삭제' }).click()
  await toast(page, '삭제했어요')
  await expect(groups(page)).toHaveCount(1)
  await tab(page, '일정')
  await day(page, /^12월 11일/).click()
  await expect(page.getByText('이 날은 일정이 없어요.')).toBeVisible()
})

test('이전 버전(v1) 저장 데이터는 지우지 않고 v2로 올림', async ({ page }) => {
  await admin(page)
  // 설정을 하나 바꿔 저장본을 만든 뒤, v1 형식(schemaVersion 1, groups.status 없음)으로 되돌림
  await tab(page, '설정')
  await page.getByLabel('앱 이름').fill('v1 저장본')
  await page.getByRole('button', { name: '저장', exact: true }).click()
  await toast(page, '저장했어요')
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('mock:db')!)
    db.settings.schemaVersion = 1
    for (const g of db.groups) delete g.status
    localStorage.setItem('mock:db', JSON.stringify(db))
  })
  await page.reload()
  await expect(page.getByRole('banner').getByRole('img', { name: 'v1 저장본' })).toBeVisible() // 사용자 변경 유지
  await openGroups(page)
  await expect(groups(page).first()).not.toContainText('사용 안 함') // status = active
})

import { expect, test, type Page } from '@playwright/test'
import { loginAt, noHorizontalScroll, shot, tab, toast } from './helpers'

// 자료실 (SPEC 4.6·5.2·5.3) — 목업 (PDF 올리기는 e2e-github 의 가짜 Apps Script 로), 375px
const AM = '2026-12-09T10:00:00+09:00'
const admin = (page: Page) => loginAt(page, AM, 'admin', '1234', /#\/admin$/)
const items = (page: Page) => page.getByRole('list', { name: '자료 목록' }).getByRole('listitem')

test('관리자: 하단 탭 5개(자료실은 신청곡 오른쪽), 설정은 헤더 톱니바퀴', async ({ page }) => {
  await admin(page)
  const nav = page.getByRole('navigation', { name: '주요 메뉴' })
  await expect(nav.getByRole('link')).toHaveText(['홈', '일정', '학생', '신청곡', '자료실'])
  const gear = page.getByRole('banner').getByRole('link', { name: '설정' })
  await gear.click()
  await expect(page).toHaveURL(/#\/admin\/settings$/)
  await expect(page.getByLabel('앱 이름')).toBeVisible()
  // 톱니바퀴·로그아웃 모두 44px 이상 누르기 쉬운 크기
  const box = (await gear.boundingBox())!
  expect(box.width).toBeGreaterThanOrEqual(44)
  expect(box.height).toBeGreaterThanOrEqual(44)
  await noHorizontalScroll(page)
  await shot(page, 'library-0-admin-header')
})

test('학생: 자료실 탭 — 공개 대상만, 분류 필터·검색, 누르면 PDF·링크를 새 탭으로 (옛 레슨곡은 악보로 옮겨짐)', async ({ page }) => {
  await loginAt(page, AM, '이준호', '0002', /#\/student$/)
  const nav = page.getByRole('navigation', { name: '주요 메뉴' })
  await expect(nav.getByRole('link')).toHaveText(['홈', '일정', '신청곡', '자료실', '내 기록'])
  await tab(page, '자료실')
  // 이준호: 전체 공개 + 본인 지정. 토요 합주반·김하은 지정 자료는 안 보임
  await expect(items(page)).toHaveCount(4)
  await expect(page.getByText('소문의 낙원')).toHaveCount(0)
  await expect(page.getByText('공연 안내')).toHaveCount(0)
  await expect(page.getByText('개인 연습곡 (지정 학생 전용)')).toBeVisible()

  // PDF 자료: 누르면 드라이브 PDF 를 새 탭으로, 링크도 있으면 "링크 열기"
  const strum = items(page).filter({ hasText: '스트로크 패턴 모음' })
  await expect(strum.getByRole('link', { name: '스트로크 패턴 모음 PDF 열기' })).toHaveAttribute('href', 'https://drive.google.com/file/d/fakeDriveFile0002/view')
  await expect(strum.getByRole('link', { name: '스트로크 패턴 모음 PDF 열기' })).toHaveAttribute('target', '_blank')
  await expect(strum.getByRole('link', { name: '링크 열기 ↗' })).toHaveAttribute('href', 'https://youtu.be/example-strum')
  await expect(strum).toContainText('PDF 1.5MB')
  // 옛 레슨곡 → 악보 분류, 첫 악보 링크가 링크 칸
  const rainbow = items(page).filter({ hasText: '오버 더 레인보우' })
  await expect(rainbow).toContainText('악보')
  await expect(rainbow.getByRole('link', { name: '오버 더 레인보우 링크 열기' })).toHaveAttribute('href', 'https://drive.google.com/file/d/example1/view')
  await noHorizontalScroll(page)
  await shot(page, 'library-1-student')
  // 빨간 강조 문구 (학생 화면만)
  const notice = page.getByText('무단 배포 및 복제는 삼가 부탁드립니다.')
  await expect(notice).toBeVisible()
  expect(await notice.evaluate((el) => getComputedStyle(el).color)).toMatch(/^rgb\(2\d\d, \d{1,2}, \d{1,2}\)$/)

  // 새 탭으로 열림
  const [popup] = await Promise.all([page.waitForEvent('popup'), strum.getByRole('link', { name: '스트로크 패턴 모음 PDF 열기' }).click()])
  expect(popup.url()).toContain('fakeDriveFile0002')
  await popup.close()

  // 분류 필터: 전체 / 악보 / 기타자료 (예전 코드표·연습자료·기타는 기타자료로, schemaVersion 6)
  const cats = page.getByRole('group', { name: '분류' }).getByRole('button')
  await expect(cats).toHaveText(['전체', '악보', '기타자료'])
  await cats.filter({ hasText: '기타자료' }).click()
  await expect(items(page).filter({ hasText: 'C·G·Am·F 코드표' })).toContainText('기타자료')
  await expect(items(page).filter({ hasText: '스트로크 패턴 모음' })).toContainText('기타자료')
  for (const t of await items(page).allTextContents()) expect(t).toContain('기타자료')
  await cats.filter({ hasText: '악보' }).click()
  for (const t of await items(page).allTextContents()) expect(t).toContain('악보')
  await expect(items(page).filter({ hasText: '오버 더 레인보우' })).toHaveCount(1)
  await cats.filter({ hasText: '전체' }).click()
  await expect(items(page)).toHaveCount(4)
  // 검색 (설명·파일 이름도)
  await page.getByLabel('자료 검색').fill('4코드')
  await expect(items(page)).toHaveText([/C·G·Am·F 코드표/])
  await page.getByLabel('자료 검색').fill('없는 자료')
  await expect(page.getByText('조건에 맞는 자료가 없어요.')).toBeVisible()
  await expect(page.getByText('무단 배포 및 복제는 삼가 부탁드립니다.')).toBeVisible() // 목록이 비어도
})

test('관리자: 자료 추가(링크·공개 대상) → 수정 → 학생 화면 반영 → 삭제, https 검사, 목업은 PDF 올리기 안내', async ({ page }) => {
  await admin(page)
  await tab(page, '자료실')
  await expect(items(page)).toHaveCount(7)
  await expect(page.getByText('무단 배포 및 복제는 삼가 부탁드립니다.')).toHaveCount(0) // 관리자 화면은 그대로
  await expect(items(page).filter({ hasText: '공연 안내' })).toContainText('토요 합주반')
  await page.getByRole('button', { name: '자료 추가' }).click()
  const sheet = page.getByRole('dialog', { name: '자료 추가' })
  await expect(sheet.getByText('PDF 올리기는 구글 Apps Script(신청곡 주소)를 연결하면 쓸 수 있어요')).toBeVisible()
  await expect(sheet.getByRole('radiogroup', { name: '분류' }).getByRole('radio')).toHaveText(['악보', '기타자료'])
  await sheet.getByLabel('제목').fill('셔플 리듬')
  await sheet.getByRole('radiogroup', { name: '분류' }).getByRole('radio', { name: '기타자료' }).click()
  await sheet.getByLabel('설명 (선택)').fill('천천히 4번씩')
  await sheet.getByLabel('링크 (선택)').fill('http://youtu.be/x')
  await expect(sheet.getByRole('alert')).toHaveText('링크 주소를 확인해 주세요. https:// 로 시작해야 해요.')
  await expect(sheet.getByRole('button', { name: '저장' })).toBeDisabled()
  await sheet.getByLabel('링크 (선택)').fill('https://youtu.be/calypso')
  await sheet.getByRole('radiogroup', { name: '공개 대상' }).getByRole('radio', { name: '학생·단체반 선택' }).click()
  await sheet.getByRole('group', { name: '공개할 학생·단체반' }).getByRole('button', { name: '김하은' }).click()
  await noHorizontalScroll(page)
  await shot(page, 'library-2-admin-form')
  await sheet.getByRole('button', { name: '저장' }).click()
  await toast(page, '저장했어요')
  const added = items(page).filter({ hasText: '셔플 리듬' })
  await expect(added).toContainText('기타자료')
  await expect(added).toContainText('김하은')
  await expect(items(page).nth(1)).toContainText('셔플 리듬') // 등록일 최신순: 12/14 소문의 낙원 다음, 오늘(12/9)
  await noHorizontalScroll(page)
  await shot(page, 'library-3-admin-list')

  await added.click()
  const edit = page.getByRole('dialog', { name: '자료 수정' })
  await expect(edit.getByLabel('제목')).toHaveValue('셔플 리듬')
  await edit.getByLabel('제목').fill('셔플 리듬 연습')
  await edit.getByRole('button', { name: '저장' }).click()
  await toast(page, '저장했어요')
  await page.getByRole('button', { name: '로그아웃' }).click()

  await loginAt(page, AM, '김하은', '0001', /#\/student$/)
  await tab(page, '자료실')
  await expect(items(page).filter({ hasText: '셔플 리듬 연습' })).toBeVisible()
  await page.getByRole('button', { name: '로그아웃' }).click()

  await loginAt(page, AM, '이준호', '0002', /#\/student$/)
  await tab(page, '자료실')
  await expect(page.getByText('셔플 리듬 연습')).toHaveCount(0) // 김하은 지정
  await page.getByRole('button', { name: '로그아웃' }).click()

  await admin(page)
  await tab(page, '자료실')
  await items(page).filter({ hasText: '셔플 리듬 연습' }).click()
  await page.getByRole('dialog', { name: '자료 수정' }).getByRole('button', { name: '삭제' }).click()
  await page.getByRole('dialog', { name: '자료를 삭제할까요?' }).getByRole('button', { name: '삭제' }).click()
  await toast(page, '삭제했어요')
  await expect(items(page)).toHaveCount(7)
})

test('학생 홈 "최근 코멘트"에 회차 표기 ("16회차 · 날짜", 직접 입력한 표기 포함)', async ({ page }) => {
  await loginAt(page, AM, '김하은', '0001', /#\/student$/)
  await expect(page.getByText(/^\d+회차 · /)).toBeVisible()
  await shot(page, 'library-4-student-home')
  await page.getByRole('button', { name: '로그아웃' }).click()

  // 직접 입력한 표기
  await admin(page)
  await tab(page, '학생')
  await page.getByRole('list', { name: '학생 목록' }).getByRole('listitem').filter({ hasText: '김하은' }).first().click()
  await page.getByRole('list', { name: '학습 현황' }).getByRole('listitem').filter({ hasText: '스트로크가 안정적이에요' }).click()
  const edit = page.getByRole('dialog', { name: '기록 수정' })
  await edit.getByLabel('회차 표기').fill('특강')
  await edit.getByRole('button', { name: '저장' }).click()
  await toast(page, '저장했어요')
  await page.getByRole('button', { name: '로그아웃' }).click()
  await loginAt(page, AM, '김하은', '0001', /#\/student$/)
  await expect(page.getByText(/^특강 · \d+월 \d+일/)).toBeVisible()
})

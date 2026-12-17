// tools/apps-script/Code.gs 단위 테스트 — 실제 배포할 코드를 Apps Script 흉내(gas-shim) 위에서 그대로 실행 (SPEC 7.5)
import { describe, expect, it } from 'vitest'
import { loadCodeGs } from './gas-shim.mjs'

const KEY = 'k'.repeat(32)
const add = (gs, over = {}) => gs.post({ action: 'add', student: '김하은', title: '소문의 낙원', artist: 'AKMU', link: 'https://youtu.be/abc', ...over })

describe('Code.gs 신청곡', () => {
  it('학생: 추가 → 시트 열 순서대로 저장, 내 목록은 내 것만 (최근 것이 위)', () => {
    const gs = loadCodeGs({ adminKey: KEY })
    const r = add(gs)
    expect(r.ok).toBe(true)
    expect(r.data).toMatchObject({ student: '김하은', title: '소문의 낙원', artist: 'AKMU', link: 'https://youtu.be/abc', status: '신청됨', comment: '' })
    expect(r.data.id).toMatch(/^r[0-9a-f]{11}$/)
    expect(r.data.date).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
    add(gs, { title: '두 번째' })
    add(gs, { student: '이준호', title: '남의 곡' })
    expect(gs.rows()[0]).toEqual(['id', '신청일', '학생', '곡', '아티스트', '참고링크', '상태', '선생님 한마디'])
    expect(gs.rows()).toHaveLength(4)
    const mine = gs.post({ action: 'mine', student: '김하은' })
    expect(mine.data.map((x) => x.title)).toEqual(['두 번째', '소문의 낙원'])
  })

  it('필수값·글자 수·https 검사', () => {
    const gs = loadCodeGs({ adminKey: KEY })
    expect(add(gs, { title: '  ' })).toMatchObject({ ok: false, code: 'REQUIRED', error: '곡을(를) 입력해 주세요.' })
    expect(add(gs, { student: '' })).toMatchObject({ ok: false, code: 'REQUIRED' })
    expect(add(gs, { title: '가'.repeat(51) })).toMatchObject({ ok: false, code: 'TOO_LONG', error: '곡은(는) 50자까지 쓸 수 있어요.' })
    expect(add(gs, { artist: 'a'.repeat(51) })).toMatchObject({ ok: false, code: 'TOO_LONG' })
    expect(add(gs, { link: 'https://a.com/' + 'x'.repeat(290) })).toMatchObject({ ok: false, code: 'TOO_LONG' })
    for (const link of ['http://youtu.be/abc', 'javascript:alert(1)', 'https://', 'youtu.be/abc'])
      expect(add(gs, { link })).toMatchObject({ ok: false, code: 'INVALID' })
    expect(add(gs, { title: '가'.repeat(50), artist: '', link: '' }).ok).toBe(true) // 아티스트·링크는 비워도 됨
    expect(gs.post('이건 JSON 이 아님')).toMatchObject({ ok: false, code: 'BAD_REQUEST' })
    expect(gs.post({ action: 'drop' })).toMatchObject({ ok: false, code: 'BAD_REQUEST' })
  })

  it('시트에 수식·날짜로 바뀌지 않게 글자로 저장', () => {
    const gs = loadCodeGs({ adminKey: KEY })
    const r = add(gs, { title: '=IMPORTXML("https://x")', artist: '3/4' })
    expect(r.ok).toBe(true)
    expect(gs.post({ action: 'mine', student: '김하은' }).data[0]).toMatchObject({ title: '=IMPORTXML("https://x")', artist: '3/4' })
  })

  it('같은 학생 하루 10건까지, 다음 날은 다시 가능', () => {
    let now = new Date('2026-12-17T10:00:00+09:00')
    const gs = loadCodeGs({ adminKey: KEY, now: () => now })
    for (let i = 0; i < 10; i++) expect(add(gs, { title: `곡 ${i}` }).ok).toBe(true)
    expect(add(gs, { title: '11번째' })).toMatchObject({ ok: false, code: 'LIMIT' })
    expect(add(gs, { student: '이준호' }).ok).toBe(true) // 다른 학생은 따로
    now = new Date('2026-12-18T00:01:00+09:00') // 서울 기준 다음 날
    expect(add(gs, { title: '다음 날' }).ok).toBe(true)
  })

  it('관리자: 키가 맞을 때만 전체 목록·수정·삭제, 키가 시트에 없으면 거부', () => {
    const gs = loadCodeGs({ adminKey: KEY })
    const id = add(gs).data.id
    add(gs, { student: '이준호', title: '다른 곡' })
    for (const body of [{ action: 'list' }, { action: 'update', id, status: '완료' }, { action: 'delete', id }]) {
      expect(gs.post({ ...body, adminKey: 'x'.repeat(32) })).toMatchObject({ ok: false, code: 'FORBIDDEN' })
      expect(gs.post(body)).toMatchObject({ ok: false, code: 'FORBIDDEN' })
    }
    expect(gs.post({ action: 'list', adminKey: KEY }).data).toHaveLength(2)

    const up = gs.post({ action: 'update', adminKey: KEY, id, status: '연습 중', comment: '좋아요!\n다음 주에 같이 해요' })
    expect(up).toMatchObject({ ok: true, data: { id, status: '연습 중', comment: '좋아요!\n다음 주에 같이 해요' } })
    expect(gs.post({ action: 'mine', student: '김하은' }).data[0]).toMatchObject({ status: '연습 중', comment: '좋아요!\n다음 주에 같이 해요' })
    expect(gs.post({ action: 'update', adminKey: KEY, id, status: '끝' })).toMatchObject({ ok: false, code: 'INVALID' })
    expect(gs.post({ action: 'update', adminKey: KEY, id, comment: '가'.repeat(201) })).toMatchObject({ ok: false, code: 'TOO_LONG' })

    expect(gs.post({ action: 'delete', adminKey: KEY, id })).toMatchObject({ ok: true })
    expect(gs.post({ action: 'list', adminKey: KEY }).data.map((r) => r.title)).toEqual(['다른 곡'])
    expect(gs.post({ action: 'delete', adminKey: KEY, id })).toMatchObject({ ok: false, code: 'NOT_FOUND' })

    const unset = loadCodeGs({ adminKey: null })
    expect(unset.post({ action: 'list', adminKey: '' })).toMatchObject({ ok: false, code: 'NOT_CONFIGURED' })
    unset.setAdminKey('short')
    expect(unset.post({ action: 'list', adminKey: 'short' })).toMatchObject({ ok: false, code: 'NOT_CONFIGURED' }) // 16자 미만 키는 쓰지 않음
  })

  it('학생 요청으로는 상태를 바꾸거나 지울 수 없음 (add 는 항상 "신청됨")', () => {
    const gs = loadCodeGs({ adminKey: KEY })
    const r = gs.post({ action: 'add', student: '김하은', title: '곡', status: '완료', comment: '셀프 칭찬', id: 'r0' })
    expect(r.data).toMatchObject({ status: '신청됨', comment: '' })
    expect(r.data.id).not.toBe('r0')
  })
})

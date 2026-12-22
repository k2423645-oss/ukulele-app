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

describe('Code.gs 목록 캐시 (CacheService 30초)', () => {
  const list = (gs) => gs.post({ action: 'list', adminKey: KEY }).data
  const mine = (gs, student = '김하은') => gs.post({ action: 'mine', student }).data

  it('연속 조회는 시트를 다시 읽지 않음, 30초가 지나면 다시 읽음', () => {
    let now = new Date('2026-12-21T10:00:00+09:00')
    const gs = loadCodeGs({ adminKey: KEY, now: () => now })
    add(gs)
    const r0 = gs.sheetReads()
    expect(list(gs)).toHaveLength(1)
    expect(gs.sheetReads()).toBe(r0 + 1)
    list(gs)
    mine(gs)
    mine(gs, '이준호')
    expect(gs.sheetReads()).toBe(r0 + 1) // 관리자 목록·학생 목록 모두 같은 캐시
    now = new Date(now.getTime() + 31_000)
    list(gs)
    expect(gs.sheetReads()).toBe(r0 + 2)
  })

  it('신청·수정·삭제 직후에는 캐시를 비워서 바로 최신 목록', () => {
    const gs = loadCodeGs({ adminKey: KEY })
    expect(list(gs)).toEqual([])
    expect(mine(gs)).toEqual([]) // 빈 목록도 캐시됨
    const id = add(gs).data.id
    expect(mine(gs).map((r) => r.title)).toEqual(['소문의 낙원'])
    expect(list(gs)).toHaveLength(1)

    gs.post({ action: 'update', adminKey: KEY, id, status: '완료', comment: '잘했어요' })
    expect(mine(gs)[0]).toMatchObject({ status: '완료', comment: '잘했어요' })
    expect(list(gs)[0]).toMatchObject({ status: '완료' })

    gs.post({ action: 'delete', adminKey: KEY, id })
    expect(mine(gs)).toEqual([])
    expect(list(gs)).toEqual([])
  })

  it('하루 신청 건수는 캐시가 아니라 시트로 셈', () => {
    const gs = loadCodeGs({ adminKey: KEY })
    for (let i = 0; i < 10; i++) {
      list(gs) // 매번 캐시를 채워 둬도
      expect(add(gs, { title: `곡 ${i}` }).ok).toBe(true)
    }
    expect(add(gs, { title: '11번째' })).toMatchObject({ ok: false, code: 'LIMIT' })
  })

  it('시트를 직접 고친 내용은 30초 안에는 캐시, 그 뒤에 보임', () => {
    let now = new Date('2026-12-21T10:00:00+09:00')
    const gs = loadCodeGs({ adminKey: KEY, now: () => now })
    add(gs)
    expect(list(gs)[0].status).toBe('신청됨')
    gs.editCell(2, 7, '수업 예정')
    expect(list(gs)[0].status).toBe('신청됨')
    now = new Date(now.getTime() + 30_000)
    expect(list(gs)[0].status).toBe('수업 예정')
  })

  it('CacheService 를 못 써도(없음·한도 초과) 시트에서 그대로 동작', () => {
    const gs = loadCodeGs({ adminKey: KEY, cache: false })
    add(gs)
    expect(list(gs)).toHaveLength(1)
    expect(mine(gs)).toHaveLength(1)

    let now = new Date('2026-12-20T10:00:00+09:00')
    const big = loadCodeGs({ adminKey: KEY, now: () => now })
    for (let i = 0; i < 260; i++) {
      if (i === 150) now = new Date('2026-12-21T10:00:00+09:00') // 하루 200건 제한을 넘지 않게 이틀에 나눠서
      expect(add(big, { student: `학생${i}`, title: '가'.repeat(50), link: 'https://a.com/' + 'x'.repeat(280) }).ok).toBe(true)
    }
    const reads = big.sheetReads()
    expect(list(big)).toHaveLength(260) // 100KB 넘음 → 캐시에 못 넣어도 목록은 정상
    list(big)
    expect(big.sheetReads()).toBe(reads + 2)
  })
})

describe('Code.gs 자료실 (구글 드라이브, SPEC 7.6)', () => {
  const pdf = (size = 100) => {
    const b = Buffer.alloc(size, 0x20)
    b.write('%PDF-1.4\n')
    return b.toString('base64')
  }
  const up = (gs, over = {}) => gs.post({ action: 'upload', adminKey: KEY, name: '소문의 낙원 악보.pdf', data: pdf(), ...over })
  /** 편집기에서 setupLibrary 까지 실행한 상태 */
  const ready = (opts = {}) => {
    const gs = loadCodeGs({ adminKey: KEY, ...opts })
    gs.run('setupLibrary')
    return gs
  }

  it('관리자 키가 맞을 때만, 자료실 폴더(ID)에 PDF 저장 → 링크가 있는 모든 사용자 보기로 공유', () => {
    const gs = ready()
    expect(up(gs, { adminKey: 'x'.repeat(32) })).toMatchObject({ ok: false, code: 'FORBIDDEN' })
    expect(up(gs, { adminKey: undefined })).toMatchObject({ ok: false, code: 'FORBIDDEN' })
    expect(gs.drive().files).toHaveLength(0)

    const r = up(gs)
    expect(r.ok).toBe(true)
    expect(r.data).toMatchObject({ name: '소문의 낙원 악보.pdf', size: 100 })
    expect(r.data.url).toBe(`https://drive.google.com/file/d/${r.data.id}/view`)
    const d = gs.drive()
    expect(d.folders.map((f) => f.name)).toEqual(['KIMSISO 자료실'])
    expect(d.folderProp).toBe(d.folders[0].id)
    expect(d.files[0]).toMatchObject({ id: r.data.id, parentName: 'KIMSISO 자료실', mime: 'application/pdf', sharing: 'ANYONE_WITH_LINK:VIEW', trashed: false })

    up(gs, { name: '두 번째.pdf' })
    expect(gs.drive().folders).toHaveLength(1) // 폴더는 한 번만
    expect(gs.drive().files).toHaveLength(2)
  })

  it('관리자 키가 시트에 없으면 NOT_CONFIGURED', () => {
    expect(up(loadCodeGs({ adminKey: null }))).toMatchObject({ ok: false, code: 'NOT_CONFIGURED' })
  })

  it('PDF 만 (이름·파일 머리 모두), 10MB 제한, 빈 파일·잘못된 base64 거부', () => {
    const gs = ready()
    expect(up(gs, { name: '악보.png' })).toMatchObject({ ok: false, code: 'NOT_PDF', error: 'PDF 파일만 올릴 수 있어요.' })
    expect(up(gs, { data: Buffer.from('PNG 그림이에요').toString('base64') })).toMatchObject({ ok: false, code: 'NOT_PDF' })
    expect(up(gs, { data: '' })).toMatchObject({ ok: false, code: 'REQUIRED' })
    expect(up(gs, { data: '%%%' })).toMatchObject({ ok: false, code: 'BAD_REQUEST' })
    expect(up(gs, { data: pdf(10 * 1024 * 1024 + 1) })).toMatchObject({ ok: false, code: 'TOO_LARGE', error: '파일은 10MB 까지 올릴 수 있어요.' })
    expect(up(gs, { data: pdf(10 * 1024 * 1024) }).ok).toBe(true) // 딱 10MB 는 됨
    expect(gs.drive().files).toHaveLength(1)
  })

  it('파일 이름의 / \\ 등은 _ 로, 너무 길면 줄임 (.pdf 유지)', () => {
    const gs = ready()
    expect(up(gs, { name: 'a/b\\c:d.pdf' }).data.name).toBe('a_b_c_d.pdf')
    const long = up(gs, { name: '가'.repeat(150) + '.pdf' }).data.name
    expect(long).toHaveLength(100)
    expect(long.endsWith('.pdf')).toBe(true)
  })

  it('삭제: 자료실 폴더 안 파일만 휴지통으로, 폴더 밖·없는 파일은 거부', () => {
    const gs = ready()
    const id = up(gs).data.id
    expect(gs.post({ action: 'deleteFile', adminKey: 'x'.repeat(32), id })).toMatchObject({ ok: false, code: 'FORBIDDEN' })
    expect(gs.post({ action: 'deleteFile', adminKey: KEY, id })).toEqual({ ok: true, data: { id } })
    expect(gs.drive().files.find((f) => f.id === id).trashed).toBe(true)
    const outside = gs.addOutsideFile('내 다른 파일.pdf')
    expect(gs.post({ action: 'deleteFile', adminKey: KEY, id: outside })).toMatchObject({ ok: false, code: 'FORBIDDEN_FILE' })
    expect(gs.drive().files.find((f) => f.id === outside).trashed).toBe(false)
    expect(gs.post({ action: 'deleteFile', adminKey: KEY, id: 'nope123' })).toMatchObject({ ok: false, code: 'NOT_FOUND' })
    expect(gs.post({ action: 'deleteFile', adminKey: KEY, id: '../x' })).toMatchObject({ ok: false, code: 'INVALID' })
  })

  it('드라이브 권한이 없으면 안내 (신청곡은 그대로 동작)', () => {
    const gs = loadCodeGs({ adminKey: KEY, driveFails: true })
    gs.prop('LIBRARY_FOLDER_ID', 'd0001abc')
    expect(up(gs)).toMatchObject({ ok: false, code: 'LIBRARY_MISSING', error: expect.stringContaining('드라이브 권한') })
    expect(add(gs).ok).toBe(true)
    expect(gs.post({ action: 'list', adminKey: KEY }).data).toHaveLength(1)
  })

  describe('자료실 폴더는 ID(LIBRARY_FOLDER_ID)로만', () => {
    const FOLDER = 'LIBRARY_FOLDER_ID'

    it('setupLibrary 를 안 했으면 업로드·삭제 거부, 폴더를 만들지 않음', () => {
      const gs = loadCodeGs({ adminKey: KEY })
      expect(up(gs)).toMatchObject({ ok: false, code: 'LIBRARY_NOT_READY', error: expect.stringContaining('setupLibrary') })
      expect(gs.post({ action: 'deleteFile', adminKey: KEY, id: gs.addOutsideFile('a.pdf') })).toMatchObject({ ok: false, code: 'LIBRARY_NOT_READY' })
      expect(gs.drive().folders).toEqual([])
    })

    it('setupLibrary: 처음엔 폴더를 만들어 ID 저장, 다시 실행하면 새로 만들지 않고 그대로', () => {
      const gs = loadCodeGs({ adminKey: KEY })
      const id = gs.run('setupLibrary')
      expect(gs.prop(FOLDER)).toBe(id)
      expect(gs.logs().at(-1)).toContain('새 폴더를 만들어 연결했어요')
      expect(gs.run('setupLibrary')).toBe(id)
      expect(gs.run('setupLibrary')).toBe(id)
      expect(gs.drive().folders).toHaveLength(1)
      expect(gs.logs().at(-1)).toContain('이미 연결된 자료실 폴더를 그대로 써요')
    })

    it('속성이 없고 이미 "KIMSISO 자료실"(내 소유)이 있으면 그 폴더 ID 를 저장 (공유받은 남의 같은 이름 폴더는 무시)', () => {
      const gs = loadCodeGs({ adminKey: KEY })
      gs.addFolder('KIMSISO 자료실', { owner: 'someone@example.com' })
      const mine = gs.addFolder('KIMSISO 자료실')
      expect(gs.run('setupLibrary')).toBe(mine)
      expect(gs.prop(FOLDER)).toBe(mine)
      expect(gs.logs().at(-1)).toContain('있던 폴더를 연결했어요')
      expect(gs.drive().folders).toHaveLength(2) // 새로 만들지 않음
    })

    it('같은 이름 내 폴더가 여러 개면 멈추고 ID 를 직접 넣게 안내 → 넣은 ID 를 그대로 씀', () => {
      const gs = loadCodeGs({ adminKey: KEY })
      const a = gs.addFolder('KIMSISO 자료실')
      gs.addFolder('KIMSISO 자료실')
      expect(() => gs.run('setupLibrary')).toThrow('폴더가 2개 있어요')
      expect(gs.prop(FOLDER)).toBeNull()
      gs.prop(FOLDER, a)
      expect(gs.run('setupLibrary')).toBe(a)
      expect(up(gs).ok).toBe(true)
      expect(gs.drive().files[0].parent).toBe(a)
    })

    it('다른 폴더 안으로 옮기고 이름을 바꿔도 같은 폴더에 올리고 지움, setupLibrary 를 다시 해도 새로 만들지 않음', () => {
      const gs = ready()
      const id = gs.prop(FOLDER)
      const first = up(gs).data.id
      gs.moveFolder(id, '레슨 자료')
      gs.renameFolder(id, '우쿨렐레 PDF')
      expect(gs.run('setupLibrary')).toBe(id)
      expect(gs.drive().folders).toHaveLength(1)
      const second = up(gs, { name: '두 번째.pdf' }).data.id
      expect(gs.drive().files.map((f) => f.parent)).toEqual([id, id])
      expect(gs.post({ action: 'deleteFile', adminKey: KEY, id: first }).ok).toBe(true)
      expect(gs.post({ action: 'deleteFile', adminKey: KEY, id: second }).ok).toBe(true)
    })

    it('삭제 안전장치도 ID 기준: 이름이 "KIMSISO 자료실"인 다른 폴더의 파일은 못 지움', () => {
      const gs = ready()
      gs.renameFolder(gs.prop(FOLDER), '이름 바꾼 자료실')
      const lookalike = gs.addFolder('KIMSISO 자료실')
      const other = gs.addOutsideFile('다른 폴더 파일.pdf', lookalike)
      expect(gs.post({ action: 'deleteFile', adminKey: KEY, id: other })).toMatchObject({ ok: false, code: 'FORBIDDEN_FILE' })
      expect(gs.drive().files.find((f) => f.id === other).trashed).toBe(false)
    })

    it('연결한 폴더가 휴지통에 있으면 새로 만들거나 다른 폴더로 바꾸지 않고 안내, 복원하면 다시 동작', () => {
      const gs = ready()
      const id = gs.prop(FOLDER)
      gs.addFolder('KIMSISO 자료실') // 같은 이름 폴더가 있어도 쓰지 않음
      gs.trashFolder(id)
      expect(up(gs)).toMatchObject({ ok: false, code: 'LIBRARY_TRASHED', error: '자료실 폴더가 드라이브 휴지통에 있어요. 휴지통에서 복원해 주세요.' })
      expect(() => gs.run('setupLibrary')).toThrow('휴지통에 있어요')
      expect(gs.prop(FOLDER)).toBe(id)
      expect(gs.drive().folders).toHaveLength(2)
      gs.trashFolder(id, false)
      expect(up(gs).ok).toBe(true)
      expect(gs.drive().files[0].parent).toBe(id)
    })

    it('연결한 폴더가 완전히 지워졌으면 안내만, setupLibrary 도 멈춤 (속성을 지우면 다시 연결)', () => {
      const gs = ready()
      const id = gs.prop(FOLDER)
      gs.deleteFolder(id)
      expect(up(gs)).toMatchObject({ ok: false, code: 'LIBRARY_MISSING' })
      expect(() => gs.run('setupLibrary')).toThrow('폴더를 열 수 없어요')
      expect(gs.drive().folders).toEqual([])
      gs.prop(FOLDER, null)
      const again = gs.run('setupLibrary')
      expect(again).not.toBe(id)
      expect(up(gs).ok).toBe(true)
    })
  })
})

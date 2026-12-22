// Code.gs 를 Node 에서 그대로 돌리기 위한 Apps Script 흉내 (테스트·가짜 서버 전용, 운영과 무관)
// 시트는 메모리의 2차원 배열. 구글 시트처럼 앞에 ' 를 붙인 값은 글자로 저장한다(' 는 빠짐).
// 드라이브는 메모리의 폴더·파일 목록 (자료실 PDF, SPEC 7.6).
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import vm from 'node:vm'

const CODE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'Code.gs'), 'utf8')

const stored = (v) => (typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v)

function formatDate(date, tz, fmt) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(date)
      .map((x) => [x.type, x.value]),
  )
  return fmt.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute)
}

/**
 * @param {{ adminKey?: string, now?: () => Date, cache?: boolean, driveFails?: boolean }} opts  cache: false 면 CacheService 가 없는 것처럼 · driveFails: 드라이브 권한이 없는 것처럼
 * @returns {{ post: (body: unknown) => any, get: () => any, rows: () => string[][], setAdminKey: (k: string) => void, sheetReads: () => number, editCell: (row: number, col: number, v: string) => void, drive: () => any, addOutsideFile: (name: string) => string, run: (fn: string) => unknown }}
 */
export function loadCodeGs(opts = {}) {
  let adminKey = opts.adminKey ?? null
  const props = new Map()
  // ── 가짜 드라이브 ──
  const ME = 'admin@example.com' // 스크립트를 실행하는 계정 (가짜)
  const folders = new Map() // id → { id, name, trashed, owner, parentName }
  const logs = []
  const files = new Map() // id → { id, name, mime, size, bytes, parent, trashed, sharing }
  let seq = 0
  const newId = (p) => `${p}${(++seq).toString().padStart(4, '0')}${randomUUID().replace(/-/g, '').slice(0, 16)}`
  const iter = (xs) => {
    let i = 0
    return { hasNext: () => i < xs.length, next: () => xs[i++] }
  }
  const driveGuard = () => {
    if (opts.driveFails) throw new Error('Exception: You do not have permission to call DriveApp')
  }
  const folderObj = (f) => ({
    getId: () => f.id,
    getName: () => f.name,
    getOwner: () => ({ getEmail: () => f.owner }),
    getUrl: () => `https://drive.google.com/drive/folders/${f.id}`,
    isTrashed: () => f.trashed,
    createFile: (blob) => {
      driveGuard()
      const file = { id: newId('f'), name: blob.name, mime: blob.mime, size: blob.bytes.length, bytes: blob.bytes, parent: f.id, trashed: false, sharing: null }
      files.set(file.id, file)
      return fileObj(file)
    },
  })
  const fileObj = (file) => ({
    getId: () => file.id,
    getParents: () => iter(file.parent ? [folderObj(folders.get(file.parent))] : []),
    setSharing: (access, permission) => void (file.sharing = `${access}:${permission}`),
    setTrashed: (v) => void (file.trashed = !!v),
  })
  const DriveApp = {
    Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' },
    Permission: { VIEW: 'VIEW' },
    getFolderById: (id) => {
      driveGuard()
      const f = folders.get(id)
      if (!f) throw new Error('No item with the given ID could be found')
      return folderObj(f)
    },
    getFoldersByName: (name) => (driveGuard(), iter([...folders.values()].filter((f) => f.name === name).map(folderObj))),
    createFolder: (name) => {
      driveGuard()
      const f = { id: newId('d'), name, trashed: false, owner: ME, parentName: null }
      folders.set(f.id, f)
      return folderObj(f)
    },
    getFileById: (id) => {
      driveGuard()
      const f = files.get(id)
      if (!f) throw new Error('No item with the given ID could be found')
      return fileObj(f)
    },
  }
  const sheets = new Map()
  let reads = 0
  const clock = () => (opts.now ? opts.now() : new Date()).getTime()
  // CacheService 흉내: 문자열만, 만료 시간(초), 100KB 넘으면 오류
  const store = new Map()
  const scriptCache = {
    get: (k) => {
      const e = store.get(k)
      if (!e) return null
      if (e.until <= clock()) return void store.delete(k), null
      return e.v
    },
    put: (k, v, sec = 600) => {
      if (String(v).length > 100_000) throw new Error('Argument too large')
      store.set(k, { v: String(v), until: clock() + sec * 1000 })
    },
    remove: (k) => void store.delete(k),
  }
  const makeSheet = () => {
    const data = []
    return {
      data,
      getLastRow: () => data.length,
      appendRow: (row) => void data.push(row.map(stored)),
      setFrozenRows: () => {},
      getDataRange: () => ({ getValues: () => (reads++, data.map((r) => [...r])) }),
      getRange: (row, col) => ({ setValue: (v) => void (data[row - 1][col - 1] = stored(v)) }),
      deleteRow: (row) => void data.splice(row - 1, 1),
    }
  }
  const RealDate = Date
  const now = opts.now
  class FakeDate extends RealDate {
    constructor(...a) {
      if (a.length === 0 && now) super(now().getTime())
      else super(...a)
    }
  }
  const context = vm.createContext({
    Date: now ? FakeDate : RealDate,
    JSON,
    String,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (n) => sheets.get(n) ?? null,
        insertSheet: (n) => {
          const s = makeSheet()
          sheets.set(n, s)
          return s
        },
      }),
    },
    Math,
    DriveApp,
    Logger: { log: (m) => void logs.push(String(m)) },
    Session: { getEffectiveUser: () => ({ getEmail: () => ME }) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k === 'ADMIN_KEY' ? adminKey : (props.get(k) ?? null)),
        setProperty: (k, v) => void props.set(k, String(v)),
        deleteProperty: (k) => void props.delete(k),
      }),
    },
    CacheService: opts.cache === false ? undefined : { getScriptCache: () => scriptCache },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({ text, setMimeType() { return this } }),
    },
    Utilities: {
      getUuid: () => randomUUID(),
      formatDate,
      // 진짜처럼 바이트는 -128~127 배열
      base64Decode: (b64) => {
        if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64) || b64.length % 4 === 1) throw new Error('Could not decode string.')
        return Array.from(Buffer.from(b64, 'base64'), (b) => (b > 127 ? b - 256 : b))
      },
      newBlob: (bytes, mime, name) => ({ bytes, mime, name }),
    },
  })
  vm.runInContext(CODE, context, { filename: 'Code.gs' })
  return {
    post: (body) => JSON.parse(context.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body), type: 'text/plain' } }).text),
    get: () => JSON.parse(context.doGet({}).text),
    rows: () => sheets.get('신청곡')?.data.map((r) => [...r]) ?? [],
    setAdminKey: (k) => void (adminKey = k),
    sheetReads: () => reads,
    /** 시트를 직접 고친 것처럼 (캐시를 거치지 않음). row·col 은 1부터 */
    editCell: (row, col, v) => void (sheets.get('신청곡').data[row - 1][col - 1] = v),
    /** 드라이브 상태 (테스트 확인용, 파일 내용 제외) */
    drive: () => ({
      folders: [...folders.values()].map((f) => ({ ...f })),
      files: [...files.values()].map(({ bytes: _b, ...f }) => ({ ...f, parentName: folders.get(f.parent)?.name ?? null })),
      folderProp: props.get('LIBRARY_FOLDER_ID') ?? null,
    }),
    /** 자료실 폴더 밖 파일 (지우기 거부 확인용). folderId 를 주면 그 폴더 안에 */
    addOutsideFile: (name, folderId = null) => {
      const f = { id: newId('f'), name, mime: 'application/pdf', size: 1, bytes: [], parent: folderId, trashed: false, sharing: null }
      files.set(f.id, f)
      return f.id
    },
    /** 편집기에서 함수 실행하듯 (오류는 그대로 던짐) */
    run: (fn) => context[fn](),
    /** 편집기 실행 로그 (Logger.log) */
    logs: () => [...logs],
    /** 스크립트 속성 직접 보기·바꾸기 (null 이면 지우기) */
    prop: (k, v) => {
      if (v === undefined) return props.get(k) ?? null
      if (v === null) props.delete(k)
      else props.set(k, String(v))
    },
    /** 드라이브에 폴더를 직접 만든 것처럼 (owner: 공유받은 남의 폴더 흉내) */
    addFolder: (name, opts = {}) => {
      const f = { id: newId('d'), name, trashed: false, owner: opts.owner ?? ME, parentName: null }
      folders.set(f.id, f)
      return f.id
    },
    /** 드라이브에서 폴더를 옮기기·이름 바꾸기·휴지통·완전 삭제한 것처럼 (ID 는 그대로) */
    moveFolder: (id, parentName) => void (folders.get(id).parentName = parentName),
    renameFolder: (id, name) => void (folders.get(id).name = name),
    trashFolder: (id, v = true) => void (folders.get(id).trashed = v),
    deleteFolder: (id) => void folders.delete(id),
  }
}

// Code.gs 를 Node 에서 그대로 돌리기 위한 Apps Script 흉내 (테스트·가짜 서버 전용, 운영과 무관)
// 시트는 메모리의 2차원 배열. 구글 시트처럼 앞에 ' 를 붙인 값은 글자로 저장한다(' 는 빠짐).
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
 * @param {{ adminKey?: string, now?: () => Date, cache?: boolean }} opts  cache: false 면 CacheService 가 없는 것처럼
 * @returns {{ post: (body: unknown) => any, get: () => any, rows: () => string[][], setAdminKey: (k: string) => void, sheetReads: () => number, editCell: (row: number, col: number, v: string) => void }}
 */
export function loadCodeGs(opts = {}) {
  let adminKey = opts.adminKey ?? null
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
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k === 'ADMIN_KEY' ? adminKey : null) }) },
    CacheService: opts.cache === false ? undefined : { getScriptCache: () => scriptCache },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({ text, setMimeType() { return this } }),
    },
    Utilities: { getUuid: () => randomUUID(), formatDate },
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
  }
}

#!/usr/bin/env node
// 로컬 확인·E2E 용 가짜 GitHub (npm run fake-github) — 운영과 무관, 진짜 토큰 불필요.
// GitHub 전용 모드(SPEC 7장)가 쓰는 것만 흉내 낸다:
//   공개(토큰 없이): GET /repos/:o/:r/commits/:ref (Accept: sha) · GET /raw/:o/:r/:ref/:path (raw.githubusercontent.com 대신)
//   토큰 필요:      GET /repos/:o/:r (permissions) · git/ref · git/commits · POST git/trees · POST git/commits · PATCH git/refs (fast-forward 만)
// 처음에는 빈 저장소(README 만). 데이터는 메모리에만.
// 테스트 도우미: POST /__test/reset · POST /__test/conflict {n} · POST /__test/latency {ms} · POST /__test/fail {n}(다음 쓰기 n번 500) · GET /__test/log · GET /__test/files · GET /__test/last-change · GET /__test/all-blobs
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'

const PORT = Number(process.env.FAKE_GITHUB_PORT ?? 8788)
const TOKEN = process.env.FAKE_GITHUB_TOKEN ?? 'fake-dev-token-0123456789'
const sha = () => randomBytes(20).toString('hex')
// 측정용 지연 (ms): 요청마다 FAKE_GITHUB_LATENCY_MS, 올리는 본문 1KB 마다 FAKE_GITHUB_MS_PER_KB 추가. 기본 0
const BASE_LATENCY = Number(process.env.FAKE_GITHUB_LATENCY_MS ?? 0)
let LATENCY = BASE_LATENCY
const MS_PER_KB = Number(process.env.FAKE_GITHUB_MS_PER_KB ?? 0)

let trees, commits, ref, log, conflictsLeft, requests, failWrites
function reset() {
  failWrites = 0
  LATENCY = BASE_LATENCY
  const tree = sha()
  const commit = sha()
  trees = new Map([[tree, { 'README.md': '# ukulele-data\n' }]])
  commits = new Map([[commit, { tree, parents: [], message: 'Initial commit' }]])
  ref = commit
  log = []
  conflictsLeft = 0
  requests = []
}
reset()

function foreignCommit() {
  const c = sha()
  commits.set(c, { tree: commits.get(ref).tree, parents: [ref], message: 'update data' })
  ref = c
  log.push('(다른 곳에서 저장)')
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, If-None-Match, X-GitHub-Api-Version',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Expose-Headers': 'ETag',
}
const send = (res, status, body, type = 'application/json; charset=utf-8', extra = {}) => {
  res.writeHead(status, { 'Content-Type': type, ...CORS, ...extra })
  res.end(typeof body === 'string' ? body : JSON.stringify(body))
}
const filesAt = (commitSha) => trees.get(commits.get(commitSha)?.tree) ?? null
const resolveRef = (r) => (r === 'main' ? ref : commits.has(r) ? r : null)

createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, '')
  const url = new URL(req.url, `http://${req.headers.host}`)
  const chunks = []
  for await (const c of req) chunks.push(c)
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null
  const p = decodeURIComponent(url.pathname)
  if (!p.startsWith('/__test/')) requests.push(`${req.method} ${p}`)
  if (!p.startsWith('/__test/') && (LATENCY || MS_PER_KB)) {
    const kb = chunks.reduce((n, c) => n + c.length, 0) / 1024
    await new Promise((r) => setTimeout(r, LATENCY + kb * MS_PER_KB))
  }

  // ── 테스트 도우미
  if (p === '/__test/reset' && req.method === 'POST') return reset(), send(res, 200, { ok: true })
  if (p === '/__test/conflict' && req.method === 'POST') return (conflictsLeft = body?.n ?? 1), send(res, 200, { ok: true })
  if (p === '/__test/latency' && req.method === 'POST') return (LATENCY = body?.ms ?? 0), send(res, 200, { ok: true })
  if (p === '/__test/fail' && req.method === 'POST') return (failWrites = body?.n ?? 1), send(res, 200, { ok: true })
  if (p === '/__test/log') return send(res, 200, log)
  if (p === '/__test/requests') return send(res, 200, requests)
  if (p === '/__test/files') return send(res, 200, Object.keys(filesAt(ref)).sort())
  if (p === '/__test/last-change') {
    const c = commits.get(ref)
    const before = filesAt(c.parents[0]) ?? {}
    const after = filesAt(ref)
    const paths = new Set([...Object.keys(before), ...Object.keys(after)])
    return send(res, 200, {
      changed: [...paths].filter((k) => k in before && k in after && before[k] !== after[k]).sort(),
      added: [...paths].filter((k) => !(k in before)).sort(),
      removed: [...paths].filter((k) => !(k in after)).sort(),
    })
  }
  if (p === '/__test/all-blobs') {
    // 공개 저장소에서 누구나 받을 수 있는 것 전부: 모든 커밋의 모든 파일 + 커밋 메시지
    const blobs = []
    for (const [c, info] of commits) for (const [path, content] of Object.entries(trees.get(info.tree))) blobs.push({ commit: c, path, content })
    return send(res, 200, { blobs, messages: [...commits.values()].map((c) => c.message) })
  }

  // ── 공개 읽기 (raw.githubusercontent.com 대신)
  let x
  if (req.method === 'GET' && (x = /^\/raw\/[^/]+\/[^/]+\/([^/]+)\/(.+)$/.exec(p))) {
    const at = resolveRef(x[1])
    const content = at && filesAt(at)[x[2]]
    return content == null ? send(res, 404, '404: Not Found', 'text/plain') : send(res, 200, content, 'text/plain; charset=utf-8')
  }

  const m = /^\/repos\/[^/]+\/[^/]+(\/.*)?$/.exec(p)
  if (!m) return send(res, 404, { message: 'Not Found' })
  const r = m[1] ?? ''
  if (req.method === 'GET' && (x = /^\/commits\/([^/]+)$/.exec(r))) {
    const at = resolveRef(x[1])
    if (!at) return send(res, 404, { message: 'No commit found' })
    return (req.headers.accept ?? '').includes('vnd.github.sha') ? send(res, 200, at, 'application/vnd.github.sha', { ETag: `"${at}"` }) : send(res, 200, { sha: at })
  }

  // ── 토큰 필요
  if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(res, 401, { message: 'Bad credentials' })
  if (req.method !== 'GET' && failWrites > 0) return failWrites--, send(res, 500, { message: 'Server Error' })
  if (req.method === 'GET' && r === '') return send(res, 200, { full_name: 'dev/ukulele-data', private: false, permissions: { push: true } })
  // 진짜 GitHub 처럼 브라우저가 60초 캐시해도 되는 응답 (저장 직후 이어서 저장할 때 옛 ref 를 받는 문제 재현용)
  if (req.method === 'GET' && /^\/git\/ref\/heads\/(.+)$/.test(r))
    return send(res, 200, { object: { sha: ref, type: 'commit' } }, undefined, { 'Cache-Control': 'private, max-age=60, s-maxage=60' })
  if (req.method === 'GET' && (x = /^\/git\/commits\/(\w+)$/.exec(r))) {
    const c = commits.get(x[1])
    return c ? send(res, 200, { sha: x[1], tree: { sha: c.tree } }) : send(res, 404, { message: 'Not Found' })
  }
  if (req.method === 'POST' && r === '/git/trees') {
    const files = { ...trees.get(body.base_tree) }
    for (const e of body.tree) {
      if (e.sha === null) delete files[e.path]
      else files[e.path] = e.content
    }
    const t = sha()
    trees.set(t, files)
    return send(res, 201, { sha: t })
  }
  if (req.method === 'POST' && r === '/git/commits') {
    const c = sha()
    commits.set(c, { tree: body.tree, parents: body.parents, message: body.message })
    return send(res, 201, { sha: c })
  }
  if (req.method === 'PATCH' && /^\/git\/refs\/heads\/(.+)$/.test(r)) {
    if (conflictsLeft > 0) {
      conflictsLeft--
      foreignCommit()
    }
    const c = commits.get(body.sha)
    if (!c) return send(res, 422, { message: 'Object does not exist' })
    if (!body.force && !c.parents.includes(ref)) return send(res, 422, { message: 'Update is not a fast forward' })
    ref = body.sha
    log.push(c.message)
    return send(res, 200, { object: { sha: ref } })
  }
  return send(res, 404, { message: 'Not Found' })
}).listen(PORT, '127.0.0.1', () => console.log(`가짜 GitHub: http://127.0.0.1:${PORT} (빈 저장소, 토큰 "${TOKEN}")`))

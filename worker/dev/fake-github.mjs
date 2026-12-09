#!/usr/bin/env node
// 로컬 확인용 가짜 GitHub API (npm run worker:fake-github) — 운영과 무관, 진짜 토큰 불필요.
// Worker 가 쓰는 엔드포인트만 흉내 낸다: ref 조회, 커밋 조회, contents(raw) 읽기, tree/commit 만들기, ref 업데이트(fast-forward 만).
// 데이터는 seed/*.json (가짜 샘플) 로 시작하고 메모리에만 둔다.
// 테스트 도우미: POST /__test/reset, POST /__test/conflict {n} (다음 n번 ref 업데이트 직전에 "다른 곳의 커밋"을 끼워 넣음), GET /__test/log
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'

const PORT = Number(process.env.FAKE_GITHUB_PORT ?? 8788)
const TOKEN = process.env.FAKE_GITHUB_TOKEN ?? 'fake-dev-token'
const FILES = ['students', 'groups', 'sessions', 'lessonLogs', 'credits', 'songs', 'settings']
const sha = () => randomBytes(20).toString('hex')

let trees, commits, ref, log, conflictsLeft
function reset() {
  const files = {}
  for (const f of FILES) files[`data/${f}.json`] = readFileSync(new URL(`../../seed/${f}.json`, import.meta.url), 'utf8')
  const tree = sha()
  const commit = sha()
  trees = new Map([[tree, files]])
  commits = new Map([[commit, { tree, parents: [], message: 'seed' }]])
  ref = commit
  log = []
  conflictsLeft = 0
}
reset()

/** 다른 기기에서 먼저 저장한 것처럼: 같은 트리로 새 커밋을 만들어 ref 를 앞으로 */
function foreignCommit() {
  const c = sha()
  commits.set(c, { tree: commits.get(ref).tree, parents: [ref], message: '(다른 곳에서 저장)' })
  ref = c
  log.push('(다른 곳에서 저장)')
}

const send = (res, status, body, type = 'application/json') => {
  res.writeHead(status, { 'Content-Type': type })
  res.end(typeof body === 'string' ? body : JSON.stringify(body))
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)
  const chunks = []
  for await (const c of req) chunks.push(c)
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null
  const p = url.pathname

  // 테스트 도우미
  if (p === '/__test/reset' && req.method === 'POST') return reset(), send(res, 200, { ok: true })
  if (p === '/__test/conflict' && req.method === 'POST') return (conflictsLeft = body?.n ?? 1), send(res, 200, { ok: true })
  if (p === '/__test/log') return send(res, 200, log)
  if (p === '/__test/file') return send(res, 200, trees.get(commits.get(ref).tree)[url.searchParams.get('path')] ?? 'null')

  if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(res, 401, { message: 'Bad credentials' })
  const m = /^\/repos\/[^/]+\/[^/]+(\/.*)$/.exec(p)
  if (!m) return send(res, 404, { message: 'Not Found' })
  const r = m[1]
  let x
  if (req.method === 'GET' && (x = /^\/git\/ref\/heads\/(.+)$/.exec(r))) return send(res, 200, { object: { sha: ref, type: 'commit' } })
  if (req.method === 'GET' && (x = /^\/git\/commits\/(\w+)$/.exec(r))) {
    const c = commits.get(x[1])
    return c ? send(res, 200, { sha: x[1], tree: { sha: c.tree } }) : send(res, 404, { message: 'Not Found' })
  }
  if (req.method === 'GET' && (x = /^\/contents\/(.+)$/.exec(r))) {
    const c = commits.get(url.searchParams.get('ref') ?? ref)
    const content = c && trees.get(c.tree)[decodeURIComponent(x[1])]
    if (content == null) return send(res, 404, { message: 'Not Found' })
    return send(res, 200, content, 'application/vnd.github.raw+json')
  }
  if (req.method === 'POST' && r === '/git/trees') {
    const files = { ...trees.get(body.base_tree) }
    for (const e of body.tree) files[e.path] = e.content
    const t = sha()
    trees.set(t, files)
    return send(res, 201, { sha: t })
  }
  if (req.method === 'POST' && r === '/git/commits') {
    const c = sha()
    commits.set(c, { tree: body.tree, parents: body.parents, message: body.message })
    return send(res, 201, { sha: c })
  }
  if (req.method === 'PATCH' && (x = /^\/git\/refs\/heads\/(.+)$/.exec(r))) {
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
}).listen(PORT, '127.0.0.1', () => console.log(`가짜 GitHub API: http://127.0.0.1:${PORT} (seed 가짜 데이터)`))

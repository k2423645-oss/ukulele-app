#!/usr/bin/env node
// 로컬 확인·E2E 용 가짜 신청곡 서버 (npm run fake-requests) — tools/apps-script/Code.gs 를 그대로 실행한다. 운영과 무관.
// POST /exec (text/plain JSON) → doPost · GET /exec → doGet. 시트는 메모리에만.
// 테스트 도우미: POST /__test/reset {adminKey?} · GET /__test/rows · GET /__test/drive (자료실 폴더·파일) · POST /__test/latency {ms} · GET /__test/calls (받은 action 순서)
import { createServer } from 'node:http'
import { loadCodeGs } from './apps-script/gas-shim.mjs'

const PORT = Number(process.env.FAKE_REQUESTS_PORT ?? 8789)
const ADMIN_KEY = process.env.FAKE_REQUESTS_ADMIN_KEY ?? 'fake-requests-admin-key-0123456789'
/** Code.gs 새로 불러오기 + 편집기에서 setupLibrary 를 실행한 것처럼 (자료실 폴더 연결) */
const fresh = (adminKey) => {
  const g = loadCodeGs({ adminKey })
  g.run('setupLibrary')
  return g
}
let gs = fresh(ADMIN_KEY)
let latency = 0
let calls = []

// 진짜 Apps Script 웹 앱도 응답에 Access-Control-Allow-Origin: * 를 붙인다 (text/plain POST 는 사전 요청 없음)
const send = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' })
  res.end(JSON.stringify(body))
}

createServer(async (req, res) => {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const text = Buffer.concat(chunks).toString('utf8')
  const p = new URL(req.url, `http://${req.headers.host}`).pathname

  if (p === '/__test/reset' && req.method === 'POST') {
    const body = text ? JSON.parse(text) : {}
    gs = fresh(body.adminKey === undefined ? ADMIN_KEY : body.adminKey)
    latency = 0
    calls = []
    return send(res, 200, { ok: true })
  }
  if (p === '/__test/rows') return send(res, 200, gs.rows())
  if (p === '/__test/drive') return send(res, 200, gs.drive())
  if (p === '/__test/calls') return send(res, 200, calls)
  if (p === '/__test/latency' && req.method === 'POST') return (latency = JSON.parse(text).ms ?? 0), send(res, 200, { ok: true })
  if (req.method === 'OPTIONS') {
    // 진짜 Apps Script 는 사전 요청(OPTIONS)을 받지 않는다 → 앱이 text/plain 이 아닌 형식으로 보내면 여기서 실패하게
    res.writeHead(405)
    return res.end()
  }
  if (p !== '/exec') return send(res, 404, { ok: false })
  if (latency) await new Promise((r) => setTimeout(r, latency))
  if (req.method === 'GET') return send(res, 200, gs.get())
  if (req.method === 'POST') {
    if (!(req.headers['content-type'] ?? '').startsWith('text/plain')) return send(res, 415, { ok: false })
    try {
      calls.push(String(JSON.parse(text).action))
    } catch {
      calls.push('?')
    }
    return send(res, 200, gs.post(text))
  }
  return send(res, 405, { ok: false })
}).listen(PORT, '127.0.0.1', () => console.log(`가짜 신청곡 서버: http://127.0.0.1:${PORT}/exec (관리자 키 "${ADMIN_KEY}")`))

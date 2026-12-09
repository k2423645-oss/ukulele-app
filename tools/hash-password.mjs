#!/usr/bin/env node
// 관리자 비밀번호 해시 만들기 — npm run hash-password
// 비밀번호는 터미널에서 직접 입력(화면에 보이지 않음)하고, 원문은 어디에도 저장하지 않는다.
// 결과 "pbkdf2-sha256:100000:salt:hash" 를 Worker Secret ADMIN_PASSWORD_HASH 로 넣는다.
// (구분자로 $ 를 쓰지 않음 — PowerShell·.env 에서 $ 가 변수로 해석되는 것 방지)
// (학생 PIN·tools/xlsx_to_json.py 와 같은 PBKDF2-SHA256, 100,000회, salt 16바이트, 해시 32바이트)
import { pbkdf2Sync, randomBytes } from 'node:crypto'
import { stdin, stdout, stderr, exit } from 'node:process'

const ITER = 100_000
const MIN_LEN = 8

/** 화면에 보이지 않게 한 줄 입력 (TTY 가 아니면 표준 입력의 다음 줄) */
function ask(prompt) {
  return new Promise((resolve) => {
    stderr.write(prompt)
    if (!stdin.isTTY) {
      // 파이프 입력: 줄 단위로 하나씩
      ask.buf ??= ''
      ask.lines ??= []
      const take = () => {
        if (ask.lines.length) {
          stderr.write('\n')
          return resolve(ask.lines.shift())
        }
        if (ask.ended) return resolve(null)
        return false
      }
      if (take() !== false) return
      const onData = (d) => {
        ask.buf += d
        const parts = ask.buf.split(/\r?\n/)
        ask.buf = parts.pop()
        ask.lines.push(...parts)
        if (ask.lines.length) {
          stdin.off('data', onData)
          stdin.off('end', onEnd)
          stdin.pause()
          stderr.write('\n')
          resolve(ask.lines.shift())
        }
      }
      const onEnd = () => {
        ask.ended = true
        if (ask.buf) ask.lines.push(ask.buf)
        ask.buf = ''
        stderr.write('\n')
        resolve(ask.lines.length ? ask.lines.shift() : null)
      }
      stdin.setEncoding('utf8')
      stdin.on('data', onData)
      stdin.on('end', onEnd)
      stdin.resume()
      return
    }
    let value = ''
    stdin.setRawMode(true)
    stdin.setEncoding('utf8')
    stdin.resume()
    const onKey = (s) => {
      for (const ch of s) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false)
          stdin.pause()
          stdin.off('data', onKey)
          stderr.write('\n')
          return resolve(value)
        }
        if (ch === '\u0003') {
          stdin.setRawMode(false)
          stderr.write('\n취소했어요.\n')
          exit(130)
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value) {
            value = value.slice(0, -1)
            stderr.write('\b \b')
          }
          continue
        }
        if (ch >= ' ') {
          value += ch
          stderr.write('*')
        }
      }
    }
    stdin.on('data', onKey)
  })
}

const pw = await ask('관리자 비밀번호 (8자 이상, 화면에 보이지 않아요): ')
if (pw == null || pw.length < MIN_LEN) {
  stderr.write(`비밀번호는 ${MIN_LEN}자 이상이어야 해요.\n`)
  exit(1)
}
const again = await ask('한 번 더 입력해 주세요: ')
if (again !== pw) {
  stderr.write('두 비밀번호가 달라요. 다시 실행해 주세요.\n')
  exit(1)
}

const salt = randomBytes(16)
const hash = pbkdf2Sync(pw, salt, ITER, 32, 'sha256')
const line = `pbkdf2-sha256:${ITER}:${salt.toString('base64')}:${hash.toString('base64')}`

stderr.write('\n아래 한 줄이 ADMIN_PASSWORD_HASH 값이에요 (비밀번호 원문은 저장하지 않았어요):\n\n')
stdout.write(line + '\n')
stderr.write(
  '\n운영: npx wrangler secret put ADMIN_PASSWORD_HASH --config worker/wrangler.toml 실행 후 위 값을 붙여 넣으세요.\n' +
    '로컬: worker/.dev.vars 의 ADMIN_PASSWORD_HASH="..." 에 넣으세요. (이 파일은 커밋되지 않아요)\n',
)

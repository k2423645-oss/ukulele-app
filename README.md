# 우쿨렐레 레슨 앱 — 스타터 키트

Claude Code로 개발을 시작하기 위한 준비물 묶음입니다.

| 파일 | 내용 |
|---|---|
| `CLAUDE.md` | Claude Code가 자동으로 읽는 작업 규칙 |
| `docs/SPEC.md` | 기능·화면·데이터·API·완료 기준 명세 |
| `data-template/학생DB_템플릿.xlsx` | 초기 데이터 입력 엑셀 (학생·단체반·수업일정·수업기록·레슨곡) |
| `tools/xlsx_to_json.py` | 엑셀 → JSON 변환기 (오류 검사 + 비밀번호 해시) |
| `seed/*.json` | 가짜 샘플 데이터 (화면 개발용) |
| `public/` | 로고, PWA 아이콘 |

## 시작하는 법
1. 이 폴더를 원하는 위치(예: `C:\projects\ukulele-app`)에 풀기
2. 터미널에서 그 폴더로 이동 → `claude` 실행
3. 첫 지시 예시:
   > docs/SPEC.md 를 읽고 1단계 체크리스트를 만든 다음, MockAdapter와 seed 데이터로 로그인 → 학생 홈 → 관리자 일정 화면까지 먼저 만들어줘.

## 실제 데이터 넣기
```bash
pip install openpyxl
python tools/xlsx_to_json.py 내가_채운_엑셀.xlsx out/
```
오류가 나오면 엑셀을 고치고 다시 실행합니다. 성공하면 `out/` 폴더의 JSON을 **비공개 저장소** `ukulele-data/data/` 에 올립니다.
채운 엑셀과 `out/` 폴더는 공개 저장소에 올리지 마세요.

## 준비할 계정 (1단계 후반, Worker 연결 시)
- GitHub: 공개 저장소 `ukulele-app`, 비공개 저장소 `ukulele-data`
- GitHub fine-grained 토큰: `ukulele-data` 저장소의 Contents 읽기/쓰기만 허용
- 악보는 구글드라이브 등에 올리고 링크만 입력 (파일 업로드 기능 없음)
- Cloudflare 계정 (무료) — Worker 배포용

## 로컬 실행 (프로토타입, MockAdapter)
```bash
npm install
npm run dev        # http://localhost:5173
```
- 관리자: `admin` / `1234` (프로토타입 전용 — 운영에서는 Worker Secret 사용)
- 학생 예시: `김하은` / `0001`, `이준호` / `0002`, `이준호2` / `0003` (seed 가짜 데이터, 보호자 번호로 만든 비밀번호 예시 = 이준호2)
- 관리자 화면에서 바꾼 데이터는 브라우저 localStorage(`mock:db`)에 저장돼 새로고침해도 유지돼요. 학생 계정으로 로그인하면 바뀐 내용이 보여요.
- 처음 상태로 돌리려면 관리자 **설정 → 샘플 데이터로 초기화**를 눌러요.
- 로그인 실패 잠금 기록은 localStorage(`mock:loginFail:*`)에 있어요. 관리자가 비밀번호를 재설정하면 함께 풀려요.

| 명령 | 내용 |
|---|---|
| `npm test` | Vitest (src/domain·worker 로직) |
| `npm run e2e` | Playwright 375px, 목업 모드 (처음 한 번 `npx playwright install chromium`) |
| `npm run e2e:worker` | Playwright, 가짜 GitHub + `wrangler dev` + Worker 모드 앱 (진짜 토큰 불필요) |
| `npm run build:mock` | 목업 빌드 → `dist-mock/` (확인용, 배포 금지) |
| `npm run build` | **운영 빌드** → `dist/`. Worker 모드만 가능, `VITE_API_BASE` 필수. 목업 어댑터·seed·프로토타입 계정은 번들에 들어가지 않음 |

## Worker (API 서버) — 보관됨
> 2026-12-09 GitHub 전용 모드로 바뀌어 Worker 는 `archive/worker` 브랜치에만 있어요. 아래 내용은 그 브랜치 기준이며, GitHub 전용 모드 안내로 곧 바뀌어요.

구조: `worker/src/index.ts`(라우팅·권한) · `jwt.ts` · `rateLimit.ts`(KV) · `github.ts`(데이터 저장소). 계산·필터 로직은 `src/domain` 을 프론트와 같이 쓴다.

### 로컬에서 Worker 로 확인 (가짜 데이터, 진짜 토큰 불필요)
1. `worker/.dev.vars.example` 을 `worker/.dev.vars` 로 복사 (이 파일은 커밋되지 않아요)
2. `npm run hash-password` → 로컬용 비밀번호 입력 → 나온 한 줄을 `.dev.vars` 의 `ADMIN_PASSWORD_HASH` 에
3. 터미널 3개:
   ```bash
   npm run worker:fake-github   # 가짜 GitHub API :8788 (seed 가짜 데이터, 메모리)
   npm run worker:dev           # wrangler dev :8787
   npm run dev:worker           # 앱 http://localhost:5173 (Worker 모드)
   ```
4. 관리자: `.dev.vars` 의 `ADMIN_ID` + 2번에서 정한 비밀번호 / 학생: `김하은` / `0001` 등
   - 가짜 GitHub 는 껐다 켜면 seed 로 돌아가요. 저장한 커밋 메시지는 http://127.0.0.1:8788/__test/log

### 운영 배포 전에 준비할 것 (직접 준비해 주세요)
| # | 준비물 | 어디에 |
|---|---|---|
| 1 | 비공개 저장소 `ukulele-data` + `data/*.json` 7개 (엑셀 → `tools/xlsx_to_json.py` 결과) | GitHub |
| 2 | fine-grained 토큰: `ukulele-data` 하나만, 권한 **Contents: Read and write** 만, 만료일 설정 | `npx wrangler secret put GITHUB_TOKEN --config worker/wrangler.toml` |
| 3 | Cloudflare 계정 + `npx wrangler login` | 터미널 |
| 4 | KV 만들기: `npx wrangler kv namespace create LOGIN_LIMIT --config worker/wrangler.toml` → 나온 id | `worker/wrangler.toml` 의 `id` |
| 5 | 관리자 아이디 | `wrangler secret put ADMIN_ID` |
| 6 | 관리자 비밀번호(8자 이상): `npm run hash-password` 결과 | `wrangler secret put ADMIN_PASSWORD_HASH` |
| 7 | JWT 비밀키: 32자 이상 임의 문자열 (예: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) | `wrangler secret put JWT_SECRET` |
| 8 | `DATA_REPO`(owner/ukulele-data), `ALLOWED_ORIGIN`(https://owner.github.io) | `worker/wrangler.toml` `[vars]` |
| 9 | 배포: `npm run worker:deploy` → Worker 주소 | 앱 빌드의 `VITE_API_BASE` |
| 10 | 앱 빌드 (아래 명령) → `dist/` 를 Pages 로 | (6단계 GitHub Actions 에서 자동화 예정) |

```powershell
# PowerShell
$env:VITE_API_BASE = "https://ukulele-api.<계정>.workers.dev"; npm run build
```
```bash
# bash
VITE_API_BASE=https://ukulele-api.<계정>.workers.dev npm run build
```

- 비밀값은 `wrangler secret put` 을 실행한 뒤 **프롬프트에 붙여 넣기**로 넣어요 (명령줄 인자로 쓰면 셸 기록에 남아요).
- ⚠️ Cloudflare **무료 플랜은 요청당 CPU 10ms** 제한이 있어요. 로그인·학생 추가·비밀번호 재설정은 PBKDF2 100,000회 계산이라 이 제한을 넘을 수 있어요. 배포 후 로그인이 "Worker exceeded CPU" 류 오류로 실패하면 유료 플랜(Workers Paid)으로 바꾸거나 반복 횟수를 낮추는 변경(schemaVersion 올림)이 필요해요.

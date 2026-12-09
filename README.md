# 우쿨렐레 레슨 앱

선생님(관리자 1명)과 학생이 쓰는 모바일 우선 웹앱(PWA). **GitHub 만으로 운영**해요 — 서버·유료 서비스 없음.
데이터는 공개 저장소에 **브라우저에서 암호화한 파일로만** 올라가요 (`docs/SPEC.md` 2·3·7장).

| 파일 | 내용 |
|---|---|
| `CLAUDE.md` | Claude Code가 자동으로 읽는 작업 규칙 |
| `docs/SPEC.md` | 기능·화면·데이터·암호화·완료 기준 명세 |
| `docs/CHECKLIST.md` | 단계별 진행 상황 |
| `data-template/학생DB_템플릿.xlsx` | 초기 데이터 입력 엑셀 (빈 템플릿) |
| `tools/xlsx_to_json.py` | 엑셀 → JSON 변환기 (오류 검사). **결과는 커밋 금지** |
| `tools/fake-github.mjs` | 로컬 확인·테스트용 가짜 GitHub |
| `seed/*.json` | 가짜 샘플 데이터 (화면 개발용) |

## 구조 (GitHub 전용 모드)
```
ukulele-app  (공개, GitHub Pages)  ← 앱
ukulele-data (공개)                ← meta.json(개인정보 없음) · admin.enc · students/<id>.enc  (모두 암호문)
```
- 학생: 토큰 없이 자기 파일 하나만 내려받아 해독 (아이디 + 비밀번호 4자리)
- 선생님: `admin.enc` 를 관리자 비밀번호로 해독. 저장은 그 기기에 등록한 GitHub 토큰으로, 바뀐 파일만 한 커밋 (메시지 `update data`)
- 이전 설계(Cloudflare Worker)는 `archive/worker` 브랜치에 보관

### 알아 둘 한계 (SPEC 3.4)
- 서버가 없어 **로그인 시도 제한이 없어요.** 암호문이 공개돼 있어, 이름을 아는 학생의 4자리 비밀번호는 컴퓨터로 풀릴 수 있어요. 그래서 학생 파일에는 이름·연락처·장소·메모를 넣지 않아요.
- 레슨곡 내용·코멘트처럼 **선생님이 직접 쓰는 글에 학생 이름을 쓰지 마세요** — 그 글은 학생 파일에 그대로 들어가요.
- 관리자 비밀번호를 잊으면 데이터를 열 수 없어요. 따로 적어 두세요 (12자 이상 문장형 권장).

## 운영 시작하기 (직접 준비해 주세요)
| # | 할 일 |
|---|---|
| 1 | GitHub 에 공개 저장소 2개: `ukulele-app`(이 코드), `ukulele-data`(**README 하나로 초기화**, 나머지는 앱이 만듦) |
| 2 | Fine-grained 토큰: Repository access = `ukulele-data` 만, 권한 **Contents: Read and write** 만, 만료일 설정 |
| 3 | 자동 배포 설정: `ukulele-app` → Settings → Pages → Source **GitHub Actions**, Settings → Secrets and variables → Actions → **Variables** 에 `VITE_DATA_REPO` = `<내 아이디>/ukulele-data` → main 에 push 하면 `.github/workflows/deploy.yml` 이 테스트·빌드·배포 |
| 4 | (엑셀로 시작할 때만) 엑셀 작성 → `python tools/xlsx_to_json.py 엑셀.xlsx out/` (내 컴퓨터에서만) |
| 5 | 앱 로그인 화면 → **선생님: 처음 설정하기** → 관리자 아이디·비밀번호·토큰 입력 → 시작할 데이터: **빈 데이터로 시작**(기본) 또는 **엑셀 변환 파일 가져오기**(`out/*.json` 7개) → 암호화해서 올리기. 빈 데이터로 시작해도 나중에 설정 → 데이터 가져오기로 엑셀 변환 파일을 넣을 수 있어요 |
| 6 | `out/` 폴더와 채운 엑셀 지우기 (연락처·학생 비밀번호 원문이 있음) |
| 7 | 다른 기기에서 저장하려면: 관리자 로그인 → 설정 → **이 기기에서 저장하기** → 토큰 등록 (토큰 없는 기기는 읽기 전용) |
| 8 | 학생 휴대폰에서 설정 → **이 기기 속도 재기**(관리자 화면)로 로그인 계산 시간 확인 — 1초 안쪽이면 괜찮아요 |

내 컴퓨터에서 운영 빌드만 확인하려면:
```powershell
# PowerShell
$env:VITE_DATA_REPO = "<내 GitHub 아이디>/ukulele-data"; npm run build
```
```bash
# bash
VITE_DATA_REPO=<내 GitHub 아이디>/ukulele-data npm run build
```

### 최신 데이터가 학생에게 보이기까지 (SPEC 7.2)
- 보통 **수 초 이내**: 앱이 GitHub API 로 최신 커밋을 확인하고, 그 커밋으로 고정된 주소에서 파일을 받아요.
- 같은 인터넷(IP)에서 시간당 60번 넘게 확인하면 GitHub 무인증 한도에 걸려 그 시간 동안은 **최대 약 5분** 늦을 수 있어요 (캐시된 주소로 대신 읽음).

## 로컬 실행
### 프로토타입 (목업, 가장 빠름)
```bash
npm install
npm run dev        # http://localhost:5173
```
- 관리자: `admin` / `1234` (목업 전용 — 운영 빌드에는 들어가지 않음)
- 학생 예시: `김하은` / `0001`, `이준호` / `0002`, `이준호2` / `0003` (seed 가짜 데이터, 이준호2 = 보호자 번호로 만든 비밀번호)
- 바꾼 데이터는 브라우저 localStorage(`mock:db`)에 저장. 처음으로 돌리려면 관리자 **설정 → 샘플 데이터로 초기화**

### GitHub 전용 모드를 로컬에서 (가짜 GitHub, 진짜 토큰 불필요)
```bash
npm run fake-github   # 터미널 1: 가짜 GitHub :8788 (빈 저장소, 토큰 fake-dev-token-0123456789)
npm run dev:github    # 터미널 2: 앱 http://localhost:5173
```
→ 로그인 화면 **선생님: 처음 설정하기** → 토큰 `fake-dev-token-0123456789`, 빈 데이터로 시작하거나 `seed/*.json` 7개를 가져오기.
가짜 GitHub 는 껐다 켜면 빈 저장소로 돌아가요.

| 명령 | 내용 |
|---|---|
| `npm test` | Vitest (src/domain 로직·암호화) |
| `npm run e2e` | Playwright 375px, 목업 모드 (처음 한 번 `npx playwright install chromium`) |
| `npm run e2e:github` | Playwright, 가짜 GitHub + GitHub 모드 앱: 가져오기 → 저장 → 학생 로그인, 공개 저장소 평문 검사 |
| `npm run build:mock` | 목업 빌드 → `dist-mock/` (확인용, 배포 금지) |
| `npm run build` | **운영 빌드** → `dist/`. GitHub 모드만, `VITE_DATA_REPO` 필수. 목업 어댑터·seed·프로토타입 계정은 번들에 들어가지 않음 |

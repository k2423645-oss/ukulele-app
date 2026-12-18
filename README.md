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
| `tools/apps-script/Code.gs` | 신청곡 구글 시트용 Apps Script (아래 "신청곡 설정하기") |
| `tools/fake-apps-script.mjs` | 로컬 확인·테스트용 가짜 신청곡 서버 (Code.gs 를 그대로 실행) |
| `seed/*.json` | 가짜 샘플 데이터 (화면 개발용) |

## 구조 (GitHub 전용 모드)
```
ukulele-app  (공개, GitHub Pages)  ← 앱
ukulele-data (공개)                ← meta.json(개인정보 없음) · admin.enc · students/<id>.enc  (모두 암호문)
```
- 학생: 토큰 없이 자기 파일 하나만 내려받아 해독 (아이디 + 비밀번호 4자리)
- 선생님: `admin.enc` 를 관리자 비밀번호로 해독. 저장은 그 기기에 등록한 GitHub 토큰으로, 바뀐 파일만 한 커밋 (메시지 `update data`)
- **신청곡**만 따로 선생님 구글 시트에 저장해요 (Apps Script 웹 앱, 아래 "신청곡 설정하기"). 암호화 데이터와 완전히 별개고 바로 저장돼요.
- 레슨곡 화면은 숨겼어요 (데이터는 그대로 남아 있음).
- 이전 설계(Cloudflare Worker)는 `archive/worker` 브랜치에 보관

### 알아 둘 한계 (SPEC 3.4)
- 서버가 없어 **로그인 시도 제한이 없어요.** 암호문이 공개돼 있어, 이름을 아는 학생의 4자리 비밀번호는 컴퓨터로 풀릴 수 있어요. 그래서 학생 파일에는 이름·연락처·장소·메모를 넣지 않아요.
- 코멘트처럼 **선생님이 직접 쓰는 글에 학생 이름을 쓰지 마세요** — 그 글은 학생 파일에 그대로 들어가요.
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

## 신청곡 설정하기 (구글 시트 + Apps Script, SPEC 7.5)
학생이 신청한 곡은 **관리자 구글 계정의 구글 시트**에 쌓여요. 앱은 Apps Script 웹 앱 주소로만 주고받아요.
주소(`…/exec`)는 앱에 들어가 공개돼도 괜찮아요. 대신 **관리자 키**는 코드·저장소에 절대 쓰지 말고 아래처럼 시트의 스크립트 속성에만 넣어요.

### 1) 관리자 키(32자 임의 문자열) 만들기
다음 중 편한 방법 하나로 만들어요. 만든 키는 2)와 5)에서 똑같이 두 번 넣어요.
- **앱에서**: 관리자 로그인 → 설정 → 신청곡 → **새 키 만들기** → **복사** (아직 저장하지 않아도 돼요)
- **브라우저 콘솔**(F12 → Console): `crypto.randomUUID().replaceAll('-', '')`
- **PowerShell**:
  ```powershell
  $b = New-Object byte[] 16; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b | % { $_.ToString('x2') })
  ```
- **bash**: `openssl rand -hex 16`

키는 비밀번호처럼 다뤄요: 채팅·메일·저장소에 붙여 넣지 말고, 잊어버리면 새로 만들어 2)·5)를 다시 하면 돼요.

### 2) 구글 시트에 코드 붙여 넣고 ADMIN_KEY 넣기
1. 관리자(창진, k2423645@gmail.com) 구글 계정으로 Google Drive → **새로 만들기 → Google 스프레드시트** (이름 예: `우쿨렐레 신청곡`).
   - 선생님이 시트를 보려면 시트 오른쪽 위 **공유** → 선생님 구글 계정을 추가하면 돼요. 그 밖의 사람에게는 공유하지 않아요. (**뷰어**로 주면 충분해요. **편집자**로 주면 Apps Script 와 `ADMIN_KEY` 도 볼 수 있어요.)
2. 시트 메뉴 **확장 프로그램 → Apps Script** 를 열어요.
3. 편집기의 `Code.gs` 내용을 모두 지우고 이 저장소의 [`tools/apps-script/Code.gs`](tools/apps-script/Code.gs) 내용을 통째로 붙여 넣은 뒤 **저장**(Ctrl+S). 프로젝트 이름은 아무거나(예: `신청곡`).
4. 왼쪽 **⚙ 프로젝트 설정** → 맨 아래 **스크립트 속성** → **스크립트 속성 추가** → 속성 `ADMIN_KEY`, 값 = 1)에서 만든 키 → **스크립트 속성 저장**.
   - 16자보다 짧으면 관리자 기능이 거부돼요. 앞뒤 공백 없이 넣어요.

### 3) 웹 앱으로 배포하기
1. 편집기 오른쪽 위 **배포 → 새 배포** → 유형 선택(⚙) **웹 앱**.
2. 설명: `신청곡` · **다음 사용자 인증 정보로 실행: 나** · **액세스 권한이 있는 사용자: 모든 사용자** → **배포**.
3. 처음 한 번 권한 승인: **액세스 승인** → 내 구글 계정 선택 → "Google에서 확인하지 않은 앱" 화면이 나오면 **고급 → (프로젝트 이름)(으)로 이동** → **허용**. (내가 만든 스크립트가 내 시트에 쓰는 권한이에요.)
4. 나오는 **웹 앱 URL**(`https://script.google.com/macros/s/…/exec`)을 복사해요.
5. 확인: 그 주소를 브라우저에서 열면 `{"ok":true,"data":{"service":"song-requests"}}` 가 보여요. 시트에는 첫 신청 때 `신청곡` 탭과 머리글(id, 신청일, 학생, 곡, 아티스트, 참고링크, 상태, 선생님 한마디)이 자동으로 생겨요.

### 4) 앱에 주소 연결하기
1. GitHub `ukulele-app` → Settings → Secrets and variables → Actions → **Variables** → `VITE_REQUESTS_URL` = 3)의 웹 앱 URL.
2. Actions → **Pages 배포** → **Run workflow** (또는 main 에 push) 로 다시 배포. 주소가 없으면 신청곡 탭은 "준비 중"으로 보여요.

### 5) 앱에 관리자 키 넣기
관리자 로그인 → 설정 → **신청곡** → 1)의 키 붙여 넣기 → **키 저장** → **연결 확인** ("연결됐어요 · 신청곡 N곡"이면 끝).
키는 관리자 데이터(`admin.enc`) 안에 암호화돼 저장돼서, 토큰을 등록한 다른 기기에서도 따로 넣지 않아도 돼요.

### 코드를 고친 뒤 다시 배포하기 (주소 그대로)
**"새 배포"를 다시 누르면 주소가 바뀌어요.** 같은 주소를 유지하려면:
1. Apps Script 편집기에 고친 `Code.gs` 붙여 넣기 → 저장.
2. **배포 → 배포 관리** → 지금 쓰는 웹 앱 배포 선택 → 오른쪽 위 **✏ 수정**.
3. **버전: 새 버전** 선택 → **배포**. URL 은 그대로라 앱·GitHub Variables 는 바꿀 필요 없어요.
- 키만 바꿀 때는 재배포가 필요 없어요: 스크립트 속성 `ADMIN_KEY` 값을 바꾸고 → 앱 설정 → 신청곡에 새 키 저장.

### 알아 둘 점
- 학생은 로그인한 **아이디(이름)** 로 신청·조회해요. 웹 앱 주소는 공개라, 주소와 학생 이름을 아는 사람은 그 이름으로 신청하거나 그 학생의 신청 목록(곡·상태·선생님 한마디)을 볼 수 있어요. **선생님 한마디에 개인적인 내용은 쓰지 마세요.**
- 장난 신청을 줄이려고 같은 이름 하루 10곡, 전체 하루 200곡까지만 받아요. 곡·아티스트 50자, 참고링크 300자(`https://`만), 한마디 200자 제한.
- 상태 변경·한마디·삭제·전체 목록은 관리자 키가 맞을 때만 돼요.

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
신청곡까지 보려면 터미널 하나 더: `npm run fake-requests` (가짜 신청곡 서버 :8789, 관리자 키 `fake-requests-admin-key-0123456789` → 앱 설정 → 신청곡에 입력).
목업 모드(`npm run dev`)는 신청곡 주소가 없어 "준비 중"으로 보여요.

| 명령 | 내용 |
|---|---|
| `npm test` | Vitest (src/domain 로직·암호화, `tools/apps-script/Code.gs`) |
| `npm run e2e` | Playwright 375px, 목업 모드 (처음 한 번 `npx playwright install chromium`) |
| `npm run e2e:github` | Playwright, 가짜 GitHub + 가짜 신청곡 서버 + GitHub 모드 앱: 가져오기 → 저장 → 학생 로그인, 공개 저장소 평문 검사, 신청곡 |
| `npm run build:mock` | 목업 빌드 → `dist-mock/` (확인용, 배포 금지) |
| `npm run build` | **운영 빌드** → `dist/`. GitHub 모드만, `VITE_DATA_REPO` 필수. 목업 어댑터·seed·프로토타입 계정은 번들에 들어가지 않음 |

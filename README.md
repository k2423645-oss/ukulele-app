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
| `npm test` | Vitest (src/domain 로직) |
| `npm run e2e` | Playwright 375px (처음 한 번 `npx playwright install chromium`) |
| `npm run build` | 타입 검사 + 빌드 (dist/, PWA 서비스워커 포함) |

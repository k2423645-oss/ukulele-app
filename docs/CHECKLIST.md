# 1단계 체크리스트 (SPEC 11장)

## 1. 프로젝트 세팅
- [x] Vite + React + TypeScript, Tailwind v4 (디자인 토큰 SPEC 8.1 · D5 로고 빨강), Pretendard
- [x] PWA (vite-plugin-pwa, 매니페스트·아이콘), HashRouter, TanStack Query
- [x] DataAdapter 인터페이스 + MockAdapter (`seed/*.json`)
- [x] Vitest (domain), Playwright (375px)

## 2. 로그인 + 역할별 라우팅
- [x] PIN 검증 — PBKDF2-SHA256 WebCrypto, `tools/xlsx_to_json.py` 해시 호환 (테스트로 확인)
- [x] 로그인 ID 공백 제거·대소문자 무시, 5회 실패 → 15분 잠금, (n/5) 안내, 종료 학생 차단
- [x] 관리자 / 학생 화면 분기, 역할이 다른 경로 차단, 하단 탭 셸, 로그인 유지, 로그아웃
- [x] 프로토타입 관리자 계정 admin / 1234 (MockAdapter 전용)

## 3. 학생 화면
- [x] `domain/counts.ts` 계산 규칙(SPEC 4.8)·회차 번호 + 테스트
- [x] `domain/permissions.ts` 학생용 데이터 필터(`buildStudentBootstrap`, Worker 공용) + 노출 0건 테스트
- [x] 홈 (요약 카드·다음 수업·이번 주 레슨곡·최근 코멘트)
- [x] 일정 (월 달력·점 표시·월 이동/스와이프·날짜별 목록·다가오는 수업 3건)
- [x] 레슨곡 (이번 주/지난 곡, 상세, 악보·영상 링크 새 탭)
- [x] 내 기록 (등록일·횟수·잔여·사용률, 회차 목록·코멘트 펼치기·이전 기록)
- [x] E2E: 학생 3명(김하은·이준호·이준호2) 각 탭 375px

## 4. 관리자 화면
- [x] `domain/recurrence.ts`(반복 펼치기·수정 범위)·`ops.ts`(데이터 변경)·`stats.ts` + 테스트 (완료 기준 4·5·6·7·8)
- [x] MockAdapter 쓰기 API + localStorage 저장 (새로고침 유지)
- [x] 홈 (이번 달 집계·오늘의 레슨·바로 완료·처리 안 된 지난 수업)
- [x] 일정 (이름 칩 달력·필터·추가·반복·단체·겹침 경고·범위 수정/삭제·길게 눌러 일괄 선택)
- [x] 수업 처리 시트 (개인·단체, 처리 수정/취소, 사전 취소 → 보강 일정 연결)
- [x] 학생 CRUD(검색·필터·동명이인 막기·종료 처리 권장) · 비밀번호 안내/재설정 · 회차 충전 · 학습 현황 기록 추가/수정/삭제
- [x] 레슨곡 CRUD (악보 링크 여러 개·https 검사·공유 도움말·공개 대상·상단 고정)
- [x] 설정 (앱·메뉴 이름, 기본 수업 시간, 잔여 경고 기준, 차감 규칙, 백업 내보내기, 샘플 데이터로 초기화)
- [x] 단체반 관리 (학생 탭 [학생 | 단체반], 추가·수정·명단 편집, 명단 변경 → "이후 일정에도 반영할까요?", 기록 있는 반은 "사용 안 함") — schemaVersion 2 (groups.status)
- [x] 수업 기록 회차 표기 직접 입력(예: "체험")·회차 번호에서 제외·잔여 회차 차감 안 함 (수업 처리·기록 추가/수정, 관리자·학생 화면) — schemaVersion 4
- [x] 자료실 (학생·관리자 탭, 분류 필터·검색, PDF → 구글 드라이브 Apps Script 업로드·휴지통, 링크, 공개 대상) — schemaVersion 5 (songs → materials), 관리자 설정은 헤더 ⚙ 로, 학생 홈 최근 코멘트에 회차 표기
- [x] 시트 입력 중 포커스 풀림(한글 조합 끊김) 수정 + 한글 조합 입력 E2E, 자료실 분류 악보·기타자료 2개(schemaVersion 6)
- [x] PC(≥1024px) 2단 레이아웃 — 관리자만 (학생 목록 | 상세, 일정 달력 | 날짜별 일정, 홈·설정 2칸, 시트는 가운데 창). 학생 화면은 480px 유지

## 5. Worker — 보관 (2026-12-09 GitHub 전용 모드로 변경, `archive/worker` 브랜치)
- [x] 인증(JWT HS256, 학생 30일·관리자 12시간) · 관리자 비밀번호 해시(`npm run hash-password`)
- [x] 로그인 제한(KV): 아이디 5회 → 15분, IP 1시간 30회 → 1시간, 없는 아이디도 같은 응답
- [x] 권한: 쓰기 API 관리자만(학생 403), 학생 응답은 `buildStudentBootstrap` 필터, 관리자 응답도 비밀번호 해시 제외
- [x] GitHub 읽기/쓰기(Git Data API, 1변경 = 1커밋, 바뀐 파일만) · ref 충돌 시 최대 3회 재시도 · 30초 캐시
- [x] 프론트 어댑터 선택(빌드 모드) — 운영 빌드에 목업·seed·프로토타입 계정 미포함 (빌드 결과 검사)
- [x] 로컬 확인: 가짜 GitHub + `wrangler dev` E2E (완료 기준 1·2·3, 충돌 재시도, CORS)
- [ ] 실제 Cloudflare·GitHub 에 배포해서 확인 (README "운영 배포 전에 준비할 것" 필요) — CPU 10ms 제한 확인 포함

## 6. GitHub 전용 모드 (SPEC 2·3·7장)
- [x] SPEC 2·3·4·7장 개정, Worker 보관
- [x] 암호화(PBKDF2 → AES-GCM)·학생 묶음(이름·연락처·장소·메모 제외)·데이터 형식 v3·변환기·로그인 잠금 제거
- [x] GitHub 어댑터(학생 읽기·관리자 쓰기·충돌 재시도), 처음 설정·데이터 가져오기·토큰 등록·읽기 전용·속도 재기·비밀번호 보기
- [x] E2E: 가져오기 → 관리자 저장 → 학생 로그인, 공개 저장소 평문 검사 (가짜 GitHub)
- [ ] 실제 GitHub 저장소로 확인 (README "운영 시작하기"), 실제 휴대폰에서 속도 재기
- [x] GitHub Actions → Pages 배포 워크플로(`.github/workflows/deploy.yml`), README 운영 가이드
- [ ] GitHub 에서 첫 배포 실행 확인

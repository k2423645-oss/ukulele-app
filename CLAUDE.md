# CLAUDE.md — 우쿨렐레 레슨 관리 앱

## 먼저 읽을 것
- `docs/SPEC.md` 가 기준 문서다. 기능·데이터 모델·API·완료 기준은 전부 여기서 가져온다.
- SPEC의 **13. 결정 필요 목록**은 답이 없으면 "기본값"으로 구현하고, 해당 코드에 `// DECISION: D2` 처럼 표시한다.

## 폴더 구조 (목표)
```
/                     ← 공개 저장소 ukulele-app
├─ CLAUDE.md
├─ docs/SPEC.md
├─ public/            ← logo.png, PWA 아이콘 (제공됨)
├─ seed/              ← 가짜 샘플 데이터 (MockAdapter용, 실데이터 금지)
├─ src/
│  ├─ data/adapter.ts        ← DataAdapter 인터페이스
│  ├─ data/githubAdapter.ts  ← 운영 (GitHub 전용 모드, 브라우저 암호화)
│  ├─ data/mockAdapter.ts    ← 로컬 개발 (VITE_DATA_MODE=mock)
│  ├─ domain/                ← counts.ts(잔여·횟수 계산), recurrence.ts(반복 펼치기), permissions.ts, crypto.ts
│  ├─ pages/student/*, pages/admin/*, pages/Login.tsx
│  └─ components/
├─ tools/xlsx_to_json.py     ← 초기 DB 변환기 (결과 JSON 은 커밋 금지, 앱에서 가져오기)
├─ tools/fake-github.mjs     ← 로컬·E2E 용 가짜 GitHub API
├─ tools/apps-script/Code.gs ← 신청곡 구글 시트 Apps Script (공개 — 관리자 키는 스크립트 속성 ADMIN_KEY 에만, SPEC 7.5)
├─ tools/fake-apps-script.mjs ← 로컬·E2E 용 가짜 신청곡 서버 (Code.gs 를 gas-shim 으로 그대로 실행)
(데이터는 별도 공개 저장소 ukulele-data 에 암호화 파일로만. Worker 설계는 archive/worker 브랜치)
└─ data-template/학생DB_템플릿.xlsx  ← 빈 템플릿만. 실데이터 채운 파일은 커밋 금지
```

## 작업 순서
1. SPEC 11장 "1단계"를 체크리스트로 만들고 위에서부터 진행. 각 항목 끝나면 체크.
2. **UI는 MockAdapter + seed 데이터로 먼저** 완성 → 그다음 GitHub 어댑터 연결.
3. `src/domain/` 의 계산 로직은 순수 함수로 작성하고 Vitest 테스트를 먼저 쓴다 (특히 SPEC 4.8 계산 규칙, 반복 일정 펼치기, 수정 범위 one/following/series).
4. 각 단계 끝에 SPEC 12장 완료 기준 중 해당 항목을 Playwright(375px 뷰포트)로 확인.

## 지켜야 할 규칙
- UI 문구는 한국어, 해요체. 금액·결제·정산 관련 UI/필드는 만들지 않는다.
- 모바일 375px 기준으로 먼저 만들고 PC는 확장.
- 공개 저장소에 실데이터, 엑셀 원본, 토큰, 비밀번호를 넣지 않는다. `.gitignore` 확인.
- 권한은 **암호화 키로** 나뉜다 (SPEC 3장). 학생 파일에는 SPEC 3.5 항목만 넣고, 데이터 저장소에는 **암호화한 파일만** 올린다. 평문·이름·연락처가 저장소나 커밋 메시지에 들어가면 안 된다 (E2E 로 검사).
- 암호화는 WebCrypto(PBKDF2-SHA256 → AES-GCM 256), 반복 횟수는 데이터 저장소 `meta.json` 값을 따른다.
- 날짜 계산은 `Asia/Seoul` 고정.
- 데이터 스키마를 바꾸면 `settings.schemaVersion` 을 올리고 SPEC 4장과 변환기를 함께 수정한다.
- 커밋 메시지는 한국어로 무엇을 했는지 한 줄.

/** Worker 환경 변수 (SPEC 7.2). 비밀값은 `wrangler secret put` 으로만 넣고 저장소에 두지 않는다. */
export interface Env {
  /** fine-grained PAT — ukulele-data 저장소 Contents 읽기/쓰기만 (Secret) */
  GITHUB_TOKEN: string
  /** 데이터 저장소 "owner/ukulele-data" */
  DATA_REPO: string
  /** 데이터 브랜치 (기본 main) */
  DATA_BRANCH?: string
  /** GitHub API 주소 (기본 https://api.github.com, 로컬 확인 때만 가짜 서버 주소) */
  GITHUB_API?: string
  /** 관리자 아이디 (Secret) */
  ADMIN_ID: string
  /** `npm run hash-password` 결과 "pbkdf2-sha256:100000:salt:hash" (Secret) */
  ADMIN_PASSWORD_HASH: string
  /** JWT 서명 키, 32자 이상 임의 문자열 (Secret) */
  JWT_SECRET: string
  /** 앱 주소 (CORS), 예: https://owner.github.io — 여러 개면 쉼표로 */
  ALLOWED_ORIGIN: string
  /** 로그인 실패 카운터 */
  LOGIN_LIMIT: KVNamespace
}

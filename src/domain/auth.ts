/** 로그인 ID 비교용 정규화: 앞뒤 공백 제거 + 대소문자 무시 (SPEC 3.1) */
export function normalizeLoginId(id: string): string {
  return id.trim().toLowerCase()
}

export function sameLoginId(a: string, b: string): boolean {
  return normalizeLoginId(a) === normalizeLoginId(b)
}

/**
 * 비밀번호 칸 키패드 결정.
 * 학생 ID는 이름(한글)이라 숫자 키패드, 영문/숫자로만 된 ID(관리자)는 일반 키패드.
 */
export function looksLikeAdminId(id: string): boolean {
  const t = id.trim()
  return t.length > 0 && /^[A-Za-z][A-Za-z0-9._-]*$/.test(t)
}

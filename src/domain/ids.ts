/** 접두사 + 일련번호 ID 생성 (SPEC 4장: s_001, ses_00012 …). 기존 최대 번호 + 1 */
export function nextIdGen(existing: readonly string[], prefix: string, width: number) {
  let max = 0
  for (const id of existing) {
    if (!id.startsWith(prefix)) continue
    const n = Number(id.slice(prefix.length))
    if (Number.isInteger(n) && n > max) max = n
  }
  return () => prefix + String(++max).padStart(width, '0')
}

// 저장 속도 계측 — 저장 1번의 단계별 시간(ms). 개인정보 없음(단계 이름·시간·크기만).
// 최근 20건을 window.__saveTimings 에 남긴다 (개발자 도구 콘솔이나 E2E 에서 읽기).
//   kind 'screen' = 저장 버튼 → 화면 반영, 'upload' = 백그라운드 GitHub 업로드

export interface SaveTiming {
  kind: string
  at: string
  stages: { name: string; ms: number }[]
  info: Record<string, number>
  totalMs: number
}

const history: SaveTiming[] = []
;(globalThis as { __saveTimings?: SaveTiming[] }).__saveTimings = history

export class Timing {
  private t0 = performance.now()
  private stages: { name: string; ms: number }[] = []
  private data: Record<string, number> = {}
  constructor(private kind: string) {}

  /** 단계 시간 재기. 같은 이름이 여러 번 나오면 더한다 */
  async step<T>(name: string, fn: () => Promise<T> | T): Promise<T> {
    const t = performance.now()
    try {
      return await fn()
    } finally {
      const ms = performance.now() - t
      const s = this.stages.find((x) => x.name === name)
      if (s) s.ms += ms
      else this.stages.push({ name, ms })
    }
  }

  info(key: string, value: number) {
    this.data[key] = (this.data[key] ?? 0) + value
  }

  end() {
    history.push({
      kind: this.kind,
      at: new Date().toISOString(),
      stages: this.stages.map((s) => ({ name: s.name, ms: Math.round(s.ms) })),
      info: this.data,
      totalMs: Math.round(performance.now() - this.t0),
    })
    if (history.length > 20) history.shift()
  }
}

/** 계측 없이 부를 때 쓰는 빈 계측 */
export const noTiming = { step: <T,>(_: string, fn: () => Promise<T> | T) => Promise.resolve(fn()), info: () => {} } as Pick<Timing, 'step' | 'info'>

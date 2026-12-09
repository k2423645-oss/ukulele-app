// 데이터 저장소 = 비공개 GitHub 저장소의 data/*.json (SPEC 2.2, 7.1)
// - 읽기: 브랜치 최신 커밋 기준으로 7개 파일을 한 번에 (커밋 sha 로 고정 → 파일 간 일관성)
// - 쓰기: Git Data API 로 바뀐 파일만 묶어 "한 커밋" → ref 업데이트(fast-forward 만)
// - 충돌: 그사이 다른 커밋이 생기면 ref 업데이트가 거부됨(422) → 최신본을 다시 읽어 변경을 다시 적용, 최대 3회
// - 캐시: Worker 메모리 30초, 내가 쓴 직후에는 새 커밋으로 갱신
import { migrate } from '../../src/data/migrate'
import type { Database } from '../../src/domain/types'
import type { Env } from './env'
import { HttpError } from './errors'

export const FILES = ['students', 'groups', 'sessions', 'lessonLogs', 'credits', 'songs', 'settings'] as const
type FileKey = (typeof FILES)[number]

const CACHE_MS = 30_000
export const MAX_ATTEMPTS = 3

let cache: { repo: string; commit: string; db: Database; at: number } | null = null
/** 테스트용 */
export const resetCache = () => (cache = null)

class ConflictError extends Error {}

const storageError = (detail: string) =>
  new HttpError(502, 'STORAGE', '데이터 저장소에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.', { detail })

export class GitHubStore {
  private api: string
  private repo: string
  private branch: string

  constructor(private env: Env) {
    if (!env.GITHUB_TOKEN || !env.DATA_REPO) throw new HttpError(500, 'CONFIG', 'Worker 설정(GITHUB_TOKEN, DATA_REPO)이 비어 있어요.')
    this.api = (env.GITHUB_API || 'https://api.github.com').replace(/\/$/, '')
    this.repo = env.DATA_REPO
    this.branch = env.DATA_BRANCH || 'main'
  }

  private async gh(path: string, init: RequestInit & { accept?: string } = {}): Promise<Response> {
    const res = await fetch(`${this.api}/repos/${this.repo}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.env.GITHUB_TOKEN}`,
        Accept: init.accept ?? 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'ukulele-app-worker',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    })
    return res
  }

  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.gh(path, init)
    if (!res.ok) throw storageError(`${init?.method ?? 'GET'} ${path} → ${res.status}`)
    return (await res.json()) as T
  }

  /** 브랜치 최신 커밋 sha 와 그 트리 sha */
  private async head(): Promise<{ commit: string; tree: string }> {
    const ref = await this.json<{ object: { sha: string } }>(`/git/ref/heads/${this.branch}`)
    const commit = await this.json<{ tree: { sha: string } }>(`/git/commits/${ref.object.sha}`)
    return { commit: ref.object.sha, tree: commit.tree.sha }
  }

  private async readAt(commit: string): Promise<Database> {
    if (cache && cache.repo === this.repo && cache.commit === commit) return structuredClone(cache.db)
    const entries = await Promise.all(
      FILES.map(async (f) => {
        const res = await this.gh(`/contents/data/${f}.json?ref=${commit}`, { accept: 'application/vnd.github.raw+json' })
        if (!res.ok) throw storageError(`data/${f}.json → ${res.status}`)
        return [f, JSON.parse(await res.text())] as const
      }),
    )
    const db = migrate(Object.fromEntries(entries) as unknown as Database)
    if (!db) throw new HttpError(500, 'SCHEMA', '데이터 버전이 앱보다 새로워요. 앱을 먼저 업데이트해 주세요.')
    cache = { repo: this.repo, commit, db, at: Date.now() }
    return structuredClone(db)
  }

  /** 읽기 (30초 캐시) */
  async load(): Promise<Database> {
    if (cache && cache.repo === this.repo && Date.now() - cache.at < CACHE_MS) return structuredClone(cache.db)
    return this.readAt((await this.head()).commit)
  }

  /** 바뀐 파일만 한 커밋으로. 그사이 브랜치가 움직였으면 ConflictError */
  private async commit(base: { commit: string; tree: string }, before: Database, after: Database, message: string): Promise<string | null> {
    const changed = FILES.filter((f) => JSON.stringify(before[f as FileKey]) !== JSON.stringify(after[f as FileKey]))
    if (!changed.length) return null
    const tree = await this.json<{ sha: string }>('/git/trees', {
      method: 'POST',
      body: JSON.stringify({
        base_tree: base.tree,
        tree: changed.map((f) => ({ path: `data/${f}.json`, mode: '100644', type: 'blob', content: JSON.stringify(after[f], null, 2) + '\n' })),
      }),
    })
    const commit = await this.json<{ sha: string }>('/git/commits', {
      method: 'POST',
      body: JSON.stringify({ message, tree: tree.sha, parents: [base.commit] }),
    })
    const res = await this.gh(`/git/refs/heads/${this.branch}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) })
    if (res.status === 409 || res.status === 422) throw new ConflictError()
    if (!res.ok) throw storageError(`PATCH ref → ${res.status}`)
    return commit.sha
  }

  /**
   * 변경 1건 = 커밋 1개. fn 은 최신 데이터에 변경을 적용하는 순수 함수여야 한다 (충돌 시 다시 호출됨).
   * 변경이 없으면 커밋하지 않는다.
   */
  async mutate<T>(fn: (db: Database) => { db: Database; result: T }, message: (result: T) => string): Promise<T> {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const base = await this.head()
      const before = await this.readAt(base.commit)
      const { db: after, result } = fn(structuredClone(before))
      try {
        const sha = await this.commit(base, before, after, `[app] ${message(result)}`)
        if (sha) cache = { repo: this.repo, commit: sha, db: structuredClone(after), at: Date.now() }
        return result
      } catch (e) {
        if (!(e instanceof ConflictError)) throw e
        cache = null // 최신본을 다시 읽는다
      }
    }
    throw new HttpError(409, 'CONFLICT', '다른 곳에서 동시에 저장하고 있어요. 잠시 후 다시 시도해 주세요.')
  }
}

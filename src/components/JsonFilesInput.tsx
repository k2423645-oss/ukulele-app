import { useId, useState } from 'react'
import type { ImportFiles } from '../data/adapter'

const NAMES = ['students', 'groups', 'sessions', 'lessonLogs', 'credits', 'materials', 'songs', 'settings'] as const
/** 자료실: materials.json 또는 옛 변환기의 songs.json(레슨곡 → 가져올 때 자료실로) 중 하나 */
const ONE_OF = ['materials', 'songs'] as const

/** 변환기 결과 JSON 7개 선택 → { students: [...], ... } (파일은 이 기기에서만 읽고 올리지 않는다) */
export function JsonFilesInput({ onChange }: { onChange: (files: ImportFiles | null, error: string | null) => void }) {
  const id = useId()
  const [summary, setSummary] = useState<string | null>(null)

  const read = async (list: FileList | null) => {
    if (!list?.length) return onChange(null, null)
    const files: ImportFiles = {}
    try {
      for (const f of Array.from(list)) {
        const name = f.name.replace(/\.json$/i, '') as (typeof NAMES)[number]
        if (!NAMES.includes(name)) continue
        files[name] = JSON.parse(await f.text())
      }
    } catch {
      setSummary(null)
      return onChange(null, 'JSON 파일을 읽지 못했어요. 변환기가 만든 파일인지 확인해 주세요.')
    }
    const missing: string[] = NAMES.filter((n) => !(ONE_OF as readonly string[]).includes(n) && files[n] === undefined)
    if (ONE_OF.every((n) => files[n] === undefined)) missing.push('materials')
    if (missing.length) {
      setSummary(null)
      return onChange(null, `빠진 파일이 있어요: ${missing.map((m) => m + '.json').join(', ')}`)
    }
    const len = (k: (typeof NAMES)[number]) => (Array.isArray(files[k]) ? (files[k] as unknown[]).length : 0)
    setSummary(`학생 ${len('students')}명 · 단체반 ${len('groups')} · 일정 ${len('sessions')} · 기록 ${len('lessonLogs')} · 자료실 ${len('materials') + len('songs')}`)
    onChange(files, null)
  }

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-sub">
        변환기 결과 파일 (JSON 7개)
      </label>
      <input
        id={id}
        type="file"
        accept=".json,application/json"
        multiple
        onChange={(e) => read(e.target.files)}
        className="block w-full rounded-xl bg-bg px-3 py-3 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-card file:px-3 file:py-2 file:font-semibold"
      />
      <p className="mt-1.5 text-xs leading-relaxed text-sub">
        students.json · groups.json · sessions.json · lessonLogs.json · credits.json · settings.json 과 materials.json(옛 변환기는 songs.json — 레슨곡은 자료실로 옮겨요)을 한 번에 선택해 주세요. 파일은 이 기기에서
        암호화한 뒤에만 올라가요.
      </p>
      {summary && (
        <p role="status" className="mt-2 rounded-xl bg-primary-soft px-3 py-2 text-sm font-medium text-brown">
          {summary}
        </p>
      )}
    </div>
  )
}

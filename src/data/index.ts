import type { DataAdapter } from './adapter'
import { MockAdapter } from './mockAdapter'

// VITE_DATA_MODE=worker 는 WorkerAdapter 구현 후 연결한다 (1단계 Worker 항목).
const mode = import.meta.env.VITE_DATA_MODE ?? 'mock'
if (mode !== 'mock') console.warn(`VITE_DATA_MODE=${mode} 은 아직 지원하지 않아 mock 으로 실행해요.`)

export const api: DataAdapter = new MockAdapter()

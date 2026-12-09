import type { DataAdapter } from './adapter'
// '@data-impl' 은 vite.config.ts 가 빌드 모드에 따라 연결한다:
//   mock   → ./mockAdapter.ts   (seed 가짜 데이터 + 프로토타입 관리자 계정, 로컬 전용)
//   worker → ./workerAdapter.ts (운영)
// 운영 빌드는 mockAdapter 를 아예 불러오지 않으므로 seed 와 목업 계정이 번들에 들어가지 않는다.
import { createAdapter } from '@data-impl'

export const api: DataAdapter = createAdapter()

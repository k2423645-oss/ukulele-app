/** 사용자에게 그대로 보여줄 수 있는 검증 오류 (한국어 메시지) */
export class OpError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message)
  }
}

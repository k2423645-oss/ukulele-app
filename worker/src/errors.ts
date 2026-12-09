/** HTTP 오류 — 응답 형식 { error: { code, message } } (SPEC 7장) */
export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message)
  }
}

export const unauthorized = () => new HttpError(401, 'UNAUTHORIZED', '다시 로그인해 주세요.')
export const forbidden = () => new HttpError(403, 'FORBIDDEN', '권한이 없어요.')
export const notFound = () => new HttpError(404, 'NOT_FOUND', '요청한 주소를 찾을 수 없어요.')

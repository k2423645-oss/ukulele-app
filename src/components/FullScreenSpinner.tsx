export function FullScreenSpinner() {
  return (
    <div className="flex min-h-dvh items-center justify-center" role="status" aria-label="불러오는 중">
      <div className="size-8 animate-spin rounded-full border-4 border-primary-soft border-t-primary" />
    </div>
  )
}

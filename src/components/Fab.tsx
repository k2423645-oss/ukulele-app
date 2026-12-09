import { PlusIcon } from './icons'

/** 우하단 + 버튼 (관리자 전용, SPEC 5.0) */
export function Fab({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="fixed bottom-24 right-[max(20px,calc(50vw-220px))] lg:right-[max(20px,calc(50vw-580px))] z-20 flex size-14 items-center justify-center rounded-full bg-primary text-white shadow-lg shadow-primary/30 active:scale-95"
    >
      <PlusIcon />
    </button>
  )
}

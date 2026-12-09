import { ComingSoon } from '../../components/Card'

export function StudentSchedule() {
  return <ComingSoon title="일정" items={['월 달력 (수업 있는 날 표시)', '날짜별 수업 목록', '다가오는 수업 3건']} />
}
export function StudentSongs() {
  return <ComingSoon title="레슨곡" items={['이번 주 곡', '지난 곡 목록', '악보·영상 링크 열기']} />
}
export function StudentRecords() {
  return <ComingSoon title="내 기록" items={['등록일 · 수업 횟수 · 잔여 회차', '회차별 진도와 코멘트']} />
}

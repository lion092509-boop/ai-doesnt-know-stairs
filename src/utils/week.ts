/** "2026-12-20" -> "12월 20일 주 측정". GenRank weeks start on Sunday (KST). */
export function formatWeek(weekStart: string): string {
  const [, month, day] = weekStart.split('-').map(Number);
  return `${month}월 ${day}일 주 측정`;
}

/** 지난 측정과 견준 순위. 지난 순위를 모르면 빈 글자다. */
export function rankMove(rank: number, previous: number | null | undefined): string {
  if (!previous) return '';
  if (previous === rank) return ', 한 주 전과 같음';
  return `, 한 주 전 ${previous}위`;
}

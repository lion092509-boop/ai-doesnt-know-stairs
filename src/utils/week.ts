/** "2026-12-20" -> "12월 20일 주 측정". GenRank weeks start on Sunday (KST). */
export function formatWeek(weekStart: string): string {
  const [, month, day] = weekStart.split('-').map(Number);
  return `${month}월 ${day}일 주 측정`;
}

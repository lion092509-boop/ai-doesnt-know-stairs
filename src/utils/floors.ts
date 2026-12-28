import type { Spot } from '../types';

type Floored = Pick<Spot['mobility'], 'apartment_floors' | 'grade' | 'terrain_tag'>;

/** 층수를 확인하지 못한 곳은 숫자 대신 어떤 길인지로 표시한다. */
export function floorsText(m: Floored): string {
  if (m.apartment_floors === 0) return '평지';
  if (m.apartment_floors !== null) return `아파트 약 ${m.apartment_floors}층`;
  if (m.grade === 'trap') return '계단·급경사 많음';
  if (m.grade === 'caution') return '계단·오르막 있음';
  // 층수 근거가 없는 곳은 조사한 길 모양 그대로 적는다. 진입로에 오르막이 있는 곳을 평지라고 하지 않는다.
  return m.terrain_tag === '평지' ? '대체로 평지' : m.terrain_tag;
}

/** 층수를 모르는 곳도 그림으로 비교할 수 있게 등급별 높이를 돌려준다. 화면에 숫자로 쓰지 않는다. */
export function drawnFloors(floors: number | null, grade: Spot['mobility']['grade']): number {
  if (floors !== null) return Math.min(floors, 30);
  return grade === 'trap' ? 14 : grade === 'caution' ? 5 : 1;
}

/** 지도 핀, 표, 그래프처럼 자리가 좁은 곳에 쓰는 짧은 표기. */
export function shortFloors(floors: number | null, grade: Spot['mobility']['grade']): string {
  if (floors === 0) return '평지';
  if (floors !== null) return `${floors}층`;
  return grade === 'trap' ? '계단 많음' : grade === 'caution' ? '오르막' : '완만';
}

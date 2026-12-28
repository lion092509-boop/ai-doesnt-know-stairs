import type { Spot } from '../types';

/** 질문에 답하지 않은 사람과 검색용 정적 페이지에 쓰는 기준. */
export const DEFAULT_LIMIT = 5;
export const MAX_LIMIT = 10;
/** 이만큼 나눠 오를 수 있으면 걸어가도 되는 곳으로 본다. */
const MAX_GOES = 3;

export interface Visit {
  /** flat 평지, walk 한 번에 오름, rest 쉬면서 오름, way 덜 걷는 길로 감, swap 다른 곳으로 바꿈 */
  kind: 'flat' | 'walk' | 'rest' | 'way' | 'swap';
  /** 몇 번에 나눠 오르는지. 층수를 모르거나 계단을 못 오르면 null. */
  goes: number | null;
  /** 등산 코스라 쉬는 횟수를 말하지 않는 곳. */
  hike?: boolean;
}

/** 한 번에 limit층을 오르는 사람이 이곳을 어떻게 가면 되는지 정한다. limit 0은 계단을 못 오른다는 뜻이다. */
export function judgeVisit(spot: Pick<Spot, 'mobility'>, limit: number): Visit {
  const m = spot.mobility;
  if (m.apartment_floors === 0 || (m.apartment_floors === null && m.grade === 'safe')) return { kind: 'flat', goes: null };
  if (m.hike) return { kind: m.can_bypass ? 'way' : 'swap', goes: null, hike: true };
  const goes = m.apartment_floors !== null && limit > 0 ? Math.ceil(m.apartment_floors / limit) : null;
  if (goes === 1) return { kind: 'walk', goes };
  if (goes !== null && goes <= MAX_GOES) return { kind: 'rest', goes };
  if (m.can_bypass && !(limit <= 1 && m.bypass_climb === 'some')) return { kind: 'way', goes };
  // 층수는 모르지만 오르막이 짧은 곳은 확인하고 가면 된다.
  if (m.apartment_floors === null && m.grade === 'caution' && limit > 1) return { kind: 'rest', goes };
  return { kind: 'swap', goes };
}

/** 층수에 근거가 있는 전국 자료의 언덕. 덜 걷는 길은 확인된 곳이 없다. */
export function judgeClimb(floors: number, limit: number): Visit {
  const goes = limit > 0 ? Math.ceil(floors / limit) : null;
  if (goes === null || goes > MAX_GOES) return { kind: 'swap', goes };
  return { kind: goes === 1 ? 'walk' : 'rest', goes };
}

/** 입구 주변 지형으로 어림한 완만한 오르막. 어림값이라 다른 곳으로 바꾸게 하지는 않는다. */
export function judgeSlope(floors: number, limit: number): Visit {
  if (limit === 0) return { kind: 'rest', goes: null };
  const goes = Math.ceil(floors / limit);
  return { kind: goes === 1 ? 'walk' : 'rest', goes };
}

export function gradeForLimit(spot: Pick<Spot, 'mobility'>, limit: number): Spot['mobility']['grade'] {
  const { kind } = judgeVisit(spot, limit);
  if (kind === 'flat') return limit === 0 && spot.mobility.apartment_floors === null ? 'caution' : 'safe';
  if (kind === 'walk') return 'safe';
  if (kind === 'rest') return 'caution';
  return kind === 'way' && spot.mobility.grade === 'caution' ? 'caution' : 'trap';
}

/** 입구 주변 지형으로 어림한 층수의 등급. 어림값이라 한두 층은 계단을 못 오르는 사람에게도 '확인'까지만 준다. */
export function gradeForTerrain(floors: number, limit: number): Spot['mobility']['grade'] {
  const goes = Math.ceil(floors / Math.max(limit, 0.7));
  return goes <= 1 ? 'safe' : goes <= MAX_GOES ? 'caution' : 'trap';
}

const COUNT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'];

/** 1은 '한 번', 12는 '12번'. */
export function timesText(n: number): string {
  return `${n < 10 ? `${COUNT[n]} ` : n}번`;
}

export function restText({ goes, hike }: Pick<Visit, 'goes' | 'hike'>): string | null {
  if (hike) return '등산 코스라 부모님과 걷기에는 권하지 않아요';
  if (goes === null) return null;
  if (goes <= 1) return '편하게 오를 수 있는 높이예요';
  return goes <= MAX_GOES ? '쉬엄쉬엄 오를 만한 높이예요' : '걸어 오르기에는 힘들어요';
}

/** 쉬는 횟수는 처음 보면 뜻이 안 와서, 자세히 보기에서만 까닭과 함께 말한다. */
export function restDetail(visit: Visit, limit: number): string | null {
  const text = restText(visit);
  return text && visit.goes !== null && visit.goes > 1 ? `${text}. ${limit}층마다 쉬면 ${timesText(visit.goes - 1)} 쉬어야 해요` : text;
}

/** 걸어서 오르기가 이 부모님에게 어떤지 한마디로. 지도 이름표의 색과 짝을 이룬다. */
export function climbVerdict(floors: number, limit: number): 'easy' | 'slow' | 'hard' {
  const goes = limit > 0 ? Math.ceil(floors / limit) : Infinity;
  return goes <= 1 ? 'easy' : goes <= MAX_GOES ? 'slow' : 'hard';
}

export function limitText(limit: number): string {
  if (limit === 0) return '계단을 못 오르시는 부모님';
  return limit >= MAX_LIMIT ? `부모님은 쉬지 않고 ${MAX_LIMIT}층 이상` : `부모님은 쉬지 않고 ${limit}층까지`;
}

const KEY = 'stairs-limit';

export function parseLimit(raw: string | null): number | null {
  if (raw === null || !/^\d{1,2}$/.test(raw)) return null;
  const n = Number(raw);
  return n <= MAX_LIMIT ? n : null;
}

export function readSavedLimit(): number | null {
  try {
    return parseLimit(window.localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function saveLimit(limit: number): void {
  try {
    window.localStorage.setItem(KEY, String(limit));
  } catch {
    // 저장소를 막은 브라우저에서는 이번 방문에만 쓴다.
  }
}

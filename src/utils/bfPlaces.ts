import { gradeForLimit, gradeForTerrain } from './climb';
import type { CompanionMode, Spot } from '../types';

export interface BfPlaceGenRank {
  rank: number;
  score: number | null;
  slug: string;
  category: string;
  url: string;
  weekStart: string;
}

export interface BfPlace {
  id: string;
  name: string;
  normName: string;
  sido: string;
  loc: string;
  cat: string;
  isIndoor: boolean;
  lat: number;
  lng: number;
  flags: {
    entrance: boolean;
    wheelchair: boolean;
    restroom: boolean;
    parking: boolean;
    freeParking: boolean;
    guide: boolean;
  };
  accessScore: number; // 0..4 (entrance, wheelchair, restroom, parking)
  genrank: BfPlaceGenRank | null;
  elevation: ElevationResult | null;
  /** Set where a source gives the climb itself. The rest only have an estimate from the ground around them. */
  climb?: Climb;
  /** 산인데 걸어 오르는 높이의 근거를 찾지 못했다. */
  heightUnknown?: boolean;
  /** Has a photo or a text. The rest only appear when searched for. */
  described: boolean;
}

export interface Climb {
  floors: number;
  /** The source gives the height of the whole hill, so the walk up is this much at most. */
  max?: boolean;
  note: string;
  intro: string;
  sources: string[];
}

export interface ElevationResult {
  diffMeters: number;
  estFloors: number;
}

const INDOOR_BF_CATEGORIES = new Set([
  '기타전시/박물관',
  '미술관',
  '대형전시/박물관',
  '전시/기념관',
  '아쿠아리움/대형수족관',
  '컨벤션센터',
  '대형미술관',
  '카지노',
  '파라다이스카지노',
  '세븐럭카지노',
]);

/** 전시관으로 분류됐지만 이름으로 보아 야외인 곳. */
/**
 * 산은 입구 주변만 잰 값이 실제로 걸어 오르는 높이와 크게 다르다(덕유산이 10m로 나온다).
 * 근거를 찾은 산(climb)만 높이를 말하고, 나머지는 확인 전이라고 적는다.
 */
const MOUNTAIN_CAT = /^(국립공원|도립공원|시립\/군립공원)$/;
const NOT_MOUNTAIN = /해상|해안|해양|갯벌|수변|저수지|체육공원|테마|테마파크|광장|한울|곶자왈|경포|낙산|온천|자연공원$|임호/;
const MOUNTAIN_NAME = /^(갓바위관광지$|관악산|청계산|노적봉|초안산)|^(앞산|남산|용두산|사라봉|별도봉|정발산)공원$|^(성산일출봉|수월봉|우도봉|새별오름|죽령)$/;
export const isMountain = (name: string, cat: string) =>
  MOUNTAIN_NAME.test(name) || (MOUNTAIN_CAT.test(cat) && !NOT_MOUNTAIN.test(name));

const OUTDOOR_NAME = /(생태공원|습지|수목원|해변)$/;

export function isIndoorBfPlace(cat: string): boolean {
  return INDOOR_BF_CATEGORIES.has((cat || '').trim());
}

/** Registered as attractions, but nobody takes their parents there for a walk. Search still finds them. */
const NOT_AN_OUTING = new Set(['카지노', '파라다이스카지노', '세븐럭카지노', '퍼블릭골프장', '번지점프장', '자동차경주장']);

export function isOuting(place: Pick<BfPlace, 'name' | 'cat'>): boolean {
  return !NOT_AN_OUTING.has(place.cat) && !place.name.includes('온라인');
}

type CompactRow = [
  string, // 0: name
  string, // 1: sido
  string, // 2: loc
  string, // 3: cat
  number, // 4: lat
  number, // 5: lng
  number, // 6: bitmask
  ([number, number | null, string, string, string?] | null)?, // 7: optional genrank; 4th index = week when it differs from genrank_week
  (number | null)?, // 8: optional pre-baked outdoor elevation diffMeters
  (Climb | null)?, // 9: climb with a source, from lowHills.json
  1?, // 10: has a photo or a text, from scripts/mark-described.py
];

interface BfDatasetRaw {
  source: string;
  total: number;
  genrank_matched: number;
  genrank_week: string;
  items: CompactRow[];
}

/** 2022년 자료에 "개관 예정"으로 적힌 곳. 문을 열었는지 확인하지 못해 대신 갈 곳으로 권하지 않는다. */
export const isPlannedOnly = (name: string) => /\(\d{4}년.*예정\)$/.test(name);

export function normalizePlaceName(s: string): string {
  return (s || '')
    .replace(/\([^)]*\)/g, '')
    .replace(/[^0-9A-Za-z가-힣]/g, '')
    .toLowerCase();
}

let cachedPromise: Promise<BfPlace[]> | null = null;
let cachedList: BfPlace[] | null = null;

export function loadBfPlaces(): Promise<BfPlace[]> {
  if (cachedList) return Promise.resolve(cachedList);
  if (!cachedPromise) {
    cachedPromise = import('../data/bfPlaces.json').then((mod) => {
      const raw = (mod.default || mod) as unknown as BfDatasetRaw;
      const list: BfPlace[] = raw.items.map((row, idx) => {
        const [name, sido, loc, cat, lat, lng, f, gr, elevDiff, climb, described] = row;
        const entrance = (f & 1) !== 0;
        const wheelchair = (f & 2) !== 0;
        const restroom = (f & 4) !== 0;
        const parking = (f & 8) !== 0;
        const freeParking = (f & 16) !== 0;
        const guide = (f & 32) !== 0;
        const accessScore =
          (entrance ? 1 : 0) + (wheelchair ? 1 : 0) + (restroom ? 1 : 0) + (parking ? 1 : 0);
        const isIndoor = isIndoorBfPlace(cat) && !OUTDOOR_NAME.test(name);
        const heightUnknown = !climb && !isIndoor && isMountain(name, cat);
        const elevation: ElevationResult | null =
          !isIndoor && typeof elevDiff === 'number' && !heightUnknown
            ? { diffMeters: elevDiff, estFloors: climb?.floors ?? Math.round(elevDiff / 3) }
            : null;
        return {
          id: `bf-${idx}`,
          name,
          normName: normalizePlaceName(name),
          sido,
          loc,
          cat,
          isIndoor,
          lat,
          lng,
          flags: { entrance, wheelchair, restroom, parking, freeParking, guide },
          accessScore,
          genrank: gr
            ? {
                rank: gr[0],
                score: gr[1],
                slug: gr[2],
                category: gr[3],
                url: `https://www.genrank.com/ko-kr/e/${encodeURIComponent(gr[2])}`,
                weekStart: gr[4] || raw.genrank_week,
              }
            : null,
          elevation,
          climb: climb ?? undefined,
          heightUnknown,
          described: described === 1,
        };
      });
      cachedList = list;
      return list;
    });
    // 한 번 못 받았다고 계속 실패로 남지 않게, 다음에 다시 받는다.
    cachedPromise.catch(() => {
      cachedPromise = null;
    });
  }
  return cachedPromise;
}

export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function resolveBfElevation(
  place: BfPlace,
  dynamicElev?: ElevationResult
): ElevationResult | undefined {
  if (place.isIndoor || place.heightUnknown) return undefined;
  return dynamicElev || place.elevation || undefined;
}

export function evaluateBfGrade(
  place: BfPlace,
  dynamicElev?: ElevationResult,
  limit?: number
): 'safe' | 'caution' | 'trap' {
  if (place.isIndoor) {
    if (!place.flags.entrance && place.accessScore <= 1) return 'trap';
    if (place.flags.entrance && place.accessScore >= 3) return 'safe';
    return 'caution';
  }
  if (place.heightUnknown) return 'caution';
  const elev = resolveBfElevation(place, dynamicElev);
  const estFloors = elev?.estFloors;
  const terrain =
    estFloors === undefined
      ? 'safe'
      : limit !== undefined
        ? gradeForTerrain(estFloors, limit)
        : estFloors >= 6
          ? 'trap'
          : estFloors <= 2
            ? 'safe'
            : 'caution';
  if (terrain === 'trap' || place.climb) return terrain;
  if (!place.flags.entrance && place.accessScore <= 1) return 'trap';
  if (place.flags.entrance && place.accessScore >= 3 && terrain === 'safe') {
    return 'safe';
  }
  return 'caution';
}

/**
 * Companion-mode-aware grade for core audited spots:
 * - knee (무릎 약한 부모님): judged against how many floors they climb without a rest
 * - wheelchair (휠체어 · 유모차): strict wheeled criteria — 2F+ or sloped outdoor downgraded to caution/trap
 */
export function evaluateSpotGradeForMode(
  spot: Spot,
  mode: CompanionMode,
  /** How many floors the companion climbs without a rest. Left out, the place's own grade is used. */
  limit?: number
): 'safe' | 'caution' | 'trap' {
  const base = spot.mobility.grade;
  if (mode !== 'wheelchair' && mode !== 'stroller') return limit === undefined ? base : gradeForLimit(spot, limit);
  const floors = spot.mobility.apartment_floors;
  if (base === 'trap' || (floors !== null && floors >= 5)) return 'trap';
  // No confirmed height means the ground is not confirmed step-free for wheels either.
  if (floors === null || floors >= 1) return 'caution';
  return base;
}

/**
 * Companion-mode-aware grade for nationwide barrier-free DB places:
 * - knee: standard barrier-free + outdoor slope grade
 * - wheelchair (휠체어 · 유모차): step-free entrance required; 2F+ outdoor or missing restroom/wheelchair downgraded
 */
export function evaluateBfGradeForMode(
  place: BfPlace,
  mode: CompanionMode,
  dynamicElev?: ElevationResult,
  limit?: number
): 'safe' | 'caution' | 'trap' {
  if (mode !== 'wheelchair' && mode !== 'stroller') {
    return evaluateBfGrade(place, dynamicElev, limit);
  }
  // Wheeled mobility (wheelchair / stroller) requires step-free entrance
  if (!place.flags.entrance) return 'trap';
  if (place.isIndoor) {
    if (place.flags.restroom && place.accessScore >= 3) return 'safe';
    return 'caution';
  }
  if (place.heightUnknown) return 'caution';
  const elev = resolveBfElevation(place, dynamicElev);
  const estFloors = elev?.estFloors;
  if (estFloors !== undefined && estFloors >= 4) return 'trap';
  if (estFloors !== undefined && estFloors >= 2) return 'caution';
  if (place.flags.wheelchair && place.flags.restroom && place.accessScore >= 3) return 'safe';
  return 'caution';
}

export const climbHeight = ({ floors, max }: Climb) => (max ? `많아야 ${floors}층` : `아파트 약 ${floors}층`);

export function getBfFloorBadge(place: BfPlace, dynamicElev?: ElevationResult, limit?: number): string {
  const grade = evaluateBfGrade(place, dynamicElev, limit);
  if (place.isIndoor) {
    if (grade === 'safe') return place.flags.entrance ? '입구 턱 없음' : '실내';
    if (grade === 'trap') return '비추천 · 편의 미흡';
    return '실내 · 입구 확인하고 가기';
  }
  if (place.heightUnknown) return '높이 확인 전';
  const elev = resolveBfElevation(place, dynamicElev);
  if (place.climb) return `${grade === 'trap' ? '비추천 · ' : ''}${climbHeight(place.climb)}`;
  if (grade === 'trap') {
    if (elev && elev.estFloors >= 3) return `비추천 · ${elev.estFloors}층 오르막`;
    return '비추천 · 편의 미흡';
  }
  if (grade === 'safe') {
    if (elev && elev.estFloors >= 3) return `오르막 ${elev.estFloors}층`;
    if (elev && elev.estFloors >= 1) return `완만 ${elev.estFloors}층`;
    return place.flags.entrance ? '입구 턱 없음' : '평지';
  }
  if (elev && elev.estFloors >= 3) return `오르막 ${elev.estFloors}층`;
  if (elev && elev.estFloors >= 1) return `완만 ${elev.estFloors}층 · 확인`;
  return '확인 필요';
}

export function getBfShortPinBadge(place: BfPlace, dynamicElev?: ElevationResult): string {
  const grade = evaluateBfGrade(place, dynamicElev);
  if (place.isIndoor) {
    return grade === 'safe' ? '실내' : grade === 'trap' ? '비추천' : '확인';
  }
  if (place.heightUnknown) return '확인 전';
  const elev = resolveBfElevation(place, dynamicElev);
  if (elev) return elev.estFloors === 0 ? '0층' : `${elev.estFloors}층`;
  return grade === 'safe' ? '평지' : grade === 'trap' ? '비추천' : '확인';
}

export function getBfTerrainSummary(place: BfPlace, dynamicElev?: ElevationResult, limit?: number): string {
  const grade = evaluateBfGrade(place, dynamicElev, limit);
  if (place.isIndoor) {
    if (grade === 'safe') return '실내 관람 · 무장애 출입·편의 확인';
    if (grade === 'trap') return '실내 시설 · 무장애 편의 미흡';
    return '실내 · 입구에 턱이 있는지 확인하고 가세요';
  }
  if (place.heightUnknown) return '산 · 걸어 오르는 높이는 아직 확인 전이에요';
  if (place.climb) return `야외 · ${climbHeight(place.climb)} 높이`;
  const elev = resolveBfElevation(place, dynamicElev);
  if (!elev) return '야외 · 경사 정보 확인 중';
  if (elev.estFloors === 0) return '야외 평지 · 오르막 없음';
  if (elev.estFloors <= 2) return `야외 완만 · 아파트 ${elev.estFloors}층 높이`;
  if (elev.estFloors <= 5) return `야외 오르막 · 아파트 ${elev.estFloors}층 높이`;
  return `가파른 오르막 · 아파트 ${elev.estFloors}층 높이`;
}

export function getBfVerdictReason(place: BfPlace, dynamicElev?: ElevationResult, limit?: number): string | null {
  const grade = evaluateBfGrade(place, dynamicElev, limit);
  if (place.isIndoor) {
    if (grade === 'trap') {
      return '출입구·화장실 등 무장애 편의시설이 부족해 부모님·휠체어 동행엔 비추천';
    }
    if (grade === 'caution') {
      return '실내예요. 입구에 턱이 있는지 전화로 물어보고 가세요';
    }
    return null;
  }
  if (place.heightUnknown) return '걸어 오르는 높이를 아직 확인하지 못했어요. 산이라 힘들 수 있어요';
  if (place.climb) return place.climb.note;
  const elev = resolveBfElevation(place, dynamicElev);
  if (grade === 'trap') {
    if (elev && elev.estFloors >= 3) {
      return `아파트 ${elev.estFloors}층 높이 오르막 구간 · 무릎 약한 부모님께 비추천`;
    }
    return '무장애 출입구·편의시설이 부족해 부모님·휠체어 동행엔 비추천';
  }
  if (grade === 'caution') {
    if (elev && elev.estFloors >= 3) {
      return `아파트 ${elev.estFloors}층 높이 오르막 · 방문 전 경사 구간 확인 필요`;
    }
    return '오르막이나 턱이 있는지 전화로 물어보고 가세요';
  }
  return null;
}

export interface LivePlaceResult {
  id: string;
  name: string;
  address: string;
  categoryLabel: string;
  lat: number;
  lng: number;
  elevation: ElevationResult | null;
  grade: 'caution' | 'trap';
  badgeLabel: string;
  verdictReason: string;
}

interface NominatimHit {
  place_id: number;
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
  class?: string;
  type?: string;
  address?: Record<string, string>;
}

const liveLookupCache = new Map<string, LivePlaceResult[]>();

function formatKoreanAddress(hit: NominatimHit): string {
  const a = hit.address || {};
  const parts = [a.province || a.city || a.state, a.county || a.borough || a.city_district || a.town].filter(
    Boolean
  );
  if (parts.length > 0) return Array.from(new Set(parts)).join(' ');
  const tokens = hit.display_name
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && s !== '대한민국' && !/^\d{5}$/.test(s));
  return tokens.slice(-2).reverse().join(' ') || '대한민국';
}

function mapOsmCategoryLabel(cls?: string, type?: string): string {
  if (cls === 'natural' && (type === 'peak' || type === 'mountain_range' || type === 'ridge')) return '산·봉우리';
  if (cls === 'natural') return '자연·지형';
  if (type === 'viewpoint') return '전망·언덕 명소';
  if (type === 'museum') return '박물관·전시';
  if (type === 'attraction') return '관광 명소';
  if (cls === 'tourism') return '관광지';
  if (cls === 'historic') return '유적·문화재';
  if (cls === 'leisure' || type === 'park' || type === 'national_park') return '공원·휴양지';
  return '국내 장소';
}

function scoreNominatimHit(hit: NominatimHit, query: string): number {
  const cls = hit.class || '';
  const type = hit.type || '';
  const name = (hit.name || hit.display_name.split(',')[0] || '').trim();
  const qNorm = normalizePlaceName(query);
  const nNorm = normalizePlaceName(name);

  let score = 0;
  if (nNorm === qNorm) score += 30;
  else if (nNorm.includes(qNorm) || qNorm.includes(nNorm)) score += 15;

  if (['tourism', 'natural', 'leisure', 'historic'].includes(cls)) score += 50;
  else if (cls === 'boundary' || cls === 'place') score += 20;

  if (
    [
      'peak',
      'mountain_range',
      'ridge',
      'cliff',
      'volcano',
      'attraction',
      'viewpoint',
      'museum',
      'national_park',
      'park',
      'nature_reserve',
      'theme_park',
      'castle',
      'monument',
      'ruins',
      'waterfall',
      'beach',
    ].includes(type)
  ) {
    score += 35;
  }

  if (cls === 'railway' || ['station', 'subway_entrance', 'bus_stop', 'stop_position'].includes(type)) {
    score -= 70;
  }
  if (cls === 'amenity' && ['restaurant', 'cafe', 'fast_food', 'bar', 'bank', 'pharmacy', 'convenience'].includes(type)) {
    score -= 40;
  }
  return score;
}

/** Throws when the search service cannot be reached, so callers can tell that from an empty result. */
export async function lookupLiveKoreanPlaces(rawQuery: string): Promise<LivePlaceResult[]> {
  const q = rawQuery.trim();
  if (q.length < 2) return [];
  const cacheKey = q.toLowerCase();
  const cached = liveLookupCache.get(cacheKey);
  if (cached) return cached;

  {
    const url =
      `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=kr&limit=8&accept-language=ko&q=${encodeURIComponent(q)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`place search ${res.status}`);
    const hits = (await res.json()) as NominatimHit[];
    if (!Array.isArray(hits) || hits.length === 0) {
      liveLookupCache.set(cacheKey, []);
      return [];
    }

    const ranked = [...hits].sort((a, b) => scoreNominatimHit(b, q) - scoreNominatimHit(a, q));
    const picked: NominatimHit[] = [];
    for (const h of ranked) {
      if (picked.length >= 3) break;
      const lat = Number(h.lat);
      const lng = Number(h.lon);
      if (Number.isNaN(lat) || Number.isNaN(lng)) continue;
      const tooClose = picked.some(
        (prev) => haversineKm({ lat, lng }, { lat: Number(prev.lat), lng: Number(prev.lon) }) < 0.35
      );
      if (tooClose) continue;
      picked.push(h);
    }

    if (picked.length === 0) {
      liveLookupCache.set(cacheKey, []);
      return [];
    }

    // Batch 5-point Open-Meteo elevation query (wider radius for mountain peaks)
    const lats: number[] = [];
    const lngs: number[] = [];
    picked.forEach((h) => {
      const lat = Number(h.lat);
      const lng = Number(h.lon);
      const isPeak = h.class === 'natural' && (h.type === 'peak' || h.type === 'mountain_range');
      const dLat = isPeak ? 0.0035 : 0.002;
      const dLng = isPeak ? 0.004 : 0.0025;
      lats.push(lat, lat + dLat, lat - dLat, lat, lat);
      lngs.push(lng, lng, lng, lng + dLng, lng - dLng);
    });

    const elevArr: (ElevationResult | null)[] = picked.map(() => null);
    try {
      const eUrl = `https://api.open-meteo.com/v1/elevation?latitude=${lats.join(',')}&longitude=${lngs.join(',')}`;
      const eRes = await fetch(eUrl);
      if (eRes.ok) {
        const eData = (await eRes.json()) as { elevation?: number[] };
        const arr = eData.elevation || [];
        picked.forEach((_, i) => {
          const slice = arr.slice(i * 5, i * 5 + 5).filter((v) => typeof v === 'number' && !Number.isNaN(v));
          if (slice.length >= 2) {
            const diffMeters = Math.max(0, Math.round(Math.max(...slice) - Math.min(...slice)));
            elevArr[i] = { diffMeters, estFloors: Math.round(diffMeters / 3) };
          }
        });
      }
    } catch {
      // Elevation network issue: return geocoded hits without elevation
    }

    const results: LivePlaceResult[] = picked.map((h, i) => {
      const elev = elevArr[i];
      const name = (h.name || h.display_name.split(',')[0] || q).trim();
      const isSteepType =
        h.class === 'natural' ||
        h.type === 'peak' ||
        h.type === 'viewpoint' ||
        /(산|봉|오름|벽화마을|성곽|계곡|폭포)$/.test(name);
      const floors = elev?.estFloors;
      const isTrap =
        (floors !== undefined && floors >= 6) ||
        (isSteepType && floors !== undefined && floors >= 4);

      const grade: 'caution' | 'trap' = isTrap ? 'trap' : 'caution';
      const badgeLabel =
        isTrap && floors !== undefined
          ? `비추천 · ${floors}층 오르막`
          : floors !== undefined && floors >= 3
            ? `오르막 ${floors}층`
            : '확인 · 미등록';

      const verdictReason =
        isTrap && elev
          ? `아파트 ${elev.estFloors}층 높이 오르막 · 공공 무장애 시설도 미등록으로 비추천`
          : elev && elev.estFloors >= 3
            ? `아파트 ${elev.estFloors}층 높이 오르막 · 공공 무장애 정보가 없어 경사·계단 확인 필요`
            : elev
              ? `경사는 완만(${elev.estFloors}층)하지만 공공 무장애(경사로·휠체어·화장실) 미등록 · 입구 단차 확인 필요`
              : '공공 무장애 시설에 등록되지 않은 장소예요. 방문 전 계단·주차 동선을 확인하세요.';

      return {
        id: `live-${h.place_id}`,
        name,
        address: formatKoreanAddress(h),
        categoryLabel: mapOsmCategoryLabel(h.class, h.type),
        lat: Number(h.lat),
        lng: Number(h.lon),
        elevation: elev,
        grade,
        badgeLabel,
        verdictReason,
      };
    });

    liveLookupCache.set(cacheKey, results);
    return results;
  }
}

const elevationCache = new Map<string, ElevationResult>();

export async function fetchBatchElevations(
  places: BfPlace[]
): Promise<Record<string, ElevationResult>> {
  const result: Record<string, ElevationResult> = {};
  const toFetch: BfPlace[] = [];

  for (const p of places.slice(0, 12)) {
    if (p.isIndoor) continue;
    if (p.elevation) {
      result[p.id] = p.elevation;
      continue;
    }
    const cached = elevationCache.get(p.id);
    if (cached) {
      result[p.id] = cached;
    } else {
      toFetch.push(p);
    }
  }
  if (toFetch.length === 0) return result;

  // 5 sample points per place: center + ~220m N/S/E/W
  const dLat = 0.002;
  const dLng = 0.0025;
  const lats: number[] = [];
  const lngs: number[] = [];
  for (const p of toFetch) {
    lats.push(p.lat, p.lat + dLat, p.lat - dLat, p.lat, p.lat);
    lngs.push(p.lng, p.lng, p.lng, p.lng + dLng, p.lng - dLng);
  }

  try {
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats.join(',')}&longitude=${lngs.join(',')}`;
    const res = await fetch(url);
    if (!res.ok) return result;
    const data = (await res.json()) as { elevation?: number[] };
    const arr = data.elevation || [];
    toFetch.forEach((p, i) => {
      const slice = arr.slice(i * 5, i * 5 + 5).filter((v) => typeof v === 'number' && !Number.isNaN(v));
      if (slice.length >= 2) {
        const diffMeters = Math.max(0, Math.round(Math.max(...slice) - Math.min(...slice)));
        const estFloors = Math.round(diffMeters / 3);
        const entry = { diffMeters, estFloors };
        elevationCache.set(p.id, entry);
        result[p.id] = entry;
      }
    });
  } catch {
    // Offline or API error: gracefully omit terrain elevation
  }
  return result;
}

const GENERIC_BLOCKLIST = new Set([
  '박물관', '미술관', '전시관', '기념관', '과학관', '문화관', '도서관', '아트센터', '문화센터',
  '공원', '수목원', '식물원', '해수욕장', '해변', '전망대', '한옥마을', '민속마을', '전통시장',
  '폭포', '호수', '계곡', '사찰', '성당', '교회', '온천', '워터파크', '아쿠아리움', '동물원',
  '유원지', '놀이공원', '테마파크', '휴양림', '국립공원', '도립공원', '군립공원', '광장', '시장',
  '서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남',
  '전북', '전남', '경북', '경남', '제주', '경기도', '강원도', '제주도', '경주', '강릉', '속초',
  '여수', '전주', '통영', '거제', '남해', '양평', '가평', '포천', '파주', '춘천', '안동', '목포',
  '순천', '담양', '군산', '부여', '공주', '단양', '제천', '태안', '포항', '울진', '삼척', '평창',
  '산책', '관람', '방문', '나들이', '여행', '코스', '일정', '당일치기', '효도', '부모님', '가족',
]);

/** Region and category words that name no single place ("제주", "박물관"). */
export function isGenericPlaceWord(norm: string): boolean {
  return GENERIC_BLOCKLIST.has(norm);
}

const SIDO_HINTS: [string, string][] = [
  ['서울', '서울'], ['부산', '부산'], ['대구', '대구'], ['인천', '인천'],
  ['광주', '광주'], ['대전', '대전'], ['울산', '울산'], ['세종', '세종'],
  ['경기', '경기'], ['양평', '경기'], ['가평', '경기'], ['용인', '경기'], ['과천', '경기'], ['수원', '경기'], ['파주', '경기'], ['곤지암', '경기'],
  ['강원', '강원'], ['강릉', '강원'], ['속초', '강원'], ['춘천', '강원'], ['평창', '강원'], ['동해', '강원'],
  ['충북', '충북'], ['단양', '충북'], ['청주', '충북'], ['충남', '충남'], ['태안', '충남'], ['공주', '충남'], ['부여', '충남'],
  ['전북', '전북'], ['전주', '전북'], ['군산', '전북'], ['전남', '전남'], ['여수', '전남'], ['순천', '전남'], ['담양', '전남'], ['목포', '전남'],
  ['경북', '경북'], ['경주', '경북'], ['안동', '경북'], ['포항', '경북'], ['경남', '경남'], ['통영', '경남'], ['거제', '경남'], ['남해', '경남'],
  ['제주', '제주'], ['서귀포', '제주'],
];

function detectRegionHints(text: string): Set<string> {
  const hints = new Set<string>();
  for (const [kw, sido] of SIDO_HINTS) {
    if (text.includes(kw)) hints.add(sido);
  }
  return hints;
}

export function matchBfPlacesInText(
  text: string,
  bfList: BfPlace[],
  coreMatchedNorms: Set<string>,
  maxResults = 12
): BfPlace[] {
  const clean = text.trim();
  if (!clean || bfList.length === 0) return [];
  const cleanNoSpace = normalizePlaceName(clean);
  if (cleanNoSpace.length < 3) return [];

  const regionHints = detectRegionHints(clean);
  const picked: BfPlace[] = [];
  const pickedNorms = new Set<string>(coreMatchedNorms);

  // Pass 1: Direct exact name occurrence in text (length >= 3, longest/best first)
  const candidates: { place: BfPlace; score: number }[] = [];
  for (const p of bfList) {
    const nn = p.normName;
    if (nn.length < 3 || GENERIC_BLOCKLIST.has(nn) || pickedNorms.has(nn)) continue;
    if (cleanNoSpace.includes(nn)) {
      let score = nn.length * 10;
      if (p.genrank) score += 25;
      if (regionHints.has(p.sido)) score += 20;
      score += p.accessScore * 2;
      candidates.push({ place: p, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);

  for (const c of candidates) {
    if (picked.length >= maxResults) break;
    const nn = c.place.normName;
    // Skip if already covered by a longer matched name or same place name
    let overlaps = false;
    for (const existing of pickedNorms) {
      if (existing === nn || existing.includes(nn) || nn.includes(existing)) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;
    picked.push(c.place);
    pickedNorms.add(nn);
  }

  // Pass 2: Line/segment suffix match for well-known short names like "화담숲" -> "곤지암화담숲"
  if (picked.length < maxResults) {
    const segments = clean
      .split(/[\n,·→\->/]+/)
      .map((seg) =>
        seg
          .replace(/^(오전|오후|저녁|아침|점심|마무리|\d+일차|첫째\s*날|둘째\s*날|셋째\s*날)\s*[:：-]?\s*/i, '')
          .replace(/(산책|관람|방문|투어|체험|코스|구경|나들이|추천|이동|출발|도착|휴식|점심|저녁)$/g, '')
          .trim()
      )
      .filter((seg) => seg.length >= 3);

    for (const seg of segments) {
      if (picked.length >= maxResults) break;
      const segNorm = normalizePlaceName(seg);
      if (segNorm.length < 3 || GENERIC_BLOCKLIST.has(segNorm)) continue;
      // Already matched in Pass 1 or core?
      let covered = false;
      for (const existing of pickedNorms) {
        if (existing.includes(segNorm) || segNorm.includes(existing)) {
          covered = true;
          break;
        }
      }
      if (covered) continue;

      // Look for trailing words inside segment (e.g., "경기도 화담숲" -> "화담숲")
      const words = seg.split(/\s+/).filter((w) => w.length >= 3);
      const probes = [segNorm, ...words.map(normalizePlaceName)].filter(
        (w) => w.length >= 3 && !GENERIC_BLOCKLIST.has(w)
      );

      let bestMatch: { place: BfPlace; score: number } | null = null;
      for (const probe of probes) {
        for (const p of bfList) {
          if (pickedNorms.has(p.normName)) continue;
          if (p.normName.endsWith(probe) && p.normName.length - probe.length <= 5) {
            let sc = probe.length * 10 - (p.normName.length - probe.length) * 3;
            if (p.genrank) sc += 25;
            if (regionHints.has(p.sido) || seg.includes(p.sido)) sc += 20;
            sc += p.accessScore * 2;
            if (!bestMatch || sc > bestMatch.score) {
              bestMatch = { place: p, score: sc };
            }
          }
        }
        if (bestMatch) break;
      }

      if (bestMatch) {
        picked.push(bestMatch.place);
        pickedNorms.add(bestMatch.place.normName);
      }
    }
  }

  return picked;
}

export function matchesRegionFilter(sido: string, regionFilter: string): boolean {
  if (regionFilter === '전체') return true;
  if (regionFilter === '부산·경남') return sido === '부산' || sido === '경남' || sido === '울산';
  if (regionFilter === '전라') return sido === '전북' || sido === '전남' || sido === '광주';
  if (regionFilter === '충청') return sido === '충북' || sido === '충남' || sido === '대전' || sido === '세종';
  if (regionFilter === '경기') return sido === '경기' || sido === '인천';
  if (regionFilter === '경북') return sido === '경북' || sido === '대구';
  return sido === regionFilter;
}

export function searchBfPlaces(
  query: string,
  bfList: BfPlace[],
  excludeNorms: Set<string>,
  regionFilter: string,
  limit = 200
): BfPlace[] {
  const qNorm = normalizePlaceName(query);
  const qRaw = query.trim().toLowerCase();
  if (qNorm.length < 1 && qRaw.length < 1) return [];

  const matches: { place: BfPlace; score: number }[] = [];
  for (const p of bfList) {
    if (excludeNorms.has(p.normName)) continue;
    if (!matchesRegionFilter(p.sido, regionFilter)) continue;

    const inName = qNorm.length > 0 && p.normName.includes(qNorm);
    const inLoc = p.loc.toLowerCase().includes(qRaw) || p.cat.toLowerCase().includes(qRaw);
    if (!inName && !inLoc) continue;

    let score = 0;
    if (qNorm.length > 0 && p.normName === qNorm) score += 100;
    else if (qNorm.length > 0 && p.normName.startsWith(qNorm)) score += 60;
    else if (inName) score += 40;
    else score += 15;

    if (p.genrank) score += 25;
    score += p.accessScore * 3;
    score -= Math.min(p.name.length, 20) * 0.5;
    matches.push({ place: p, score });
  }

  matches.sort((a, b) => b.score - a.score);
  return matches.slice(0, limit).map((m) => m.place);
}

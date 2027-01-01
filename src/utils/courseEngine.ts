import { DEFAULT_LIMIT, climbVerdict, judgeClimb, judgeVisit, restText } from './climb';
import { floorsText, shortFloors } from './floors';
import { purposesOfBf, purposesOfSpot, sharesPurpose } from './purpose';
import type { CompanionMode, Spot } from '../types';
import {
  type BfPlace,
  type ElevationResult,
  evaluateBfGrade,
  evaluateBfGradeForMode,
  evaluateSpotGradeForMode,
  getBfFloorBadge,
  getBfTerrainSummary,
  haversineKm,
  isPlannedOnly,
  normalizePlaceName,
  resolveBfElevation,
} from './bfPlaces';
import { areaPlaceLabel, sharedArea } from './firstPicks';
import { shortCategory } from './genrankLabel';
import { photoCredit } from './photoCredits';
import { mediaKey, placePhotoUrl, type PlaceMedia } from './placeMedia';

export interface CoursePlace {
  uid: string; // 'core:spot-02' | 'bf:bf-123'
  kind: 'core' | 'bf';
  id: string;
  name: string;
  region: string;
  loc: string;
  isIndoor: boolean;
  lat: number;
  lng: number;
  grade: 'safe' | 'caution' | 'trap';
  floors: number | null;
  walkMin: number;
  floorBadge: string;
  note: string;
  bypassTip: string;
  photoUrl: string | null;
  /** The licence does not allow cropping this photo. */
  photoWhole?: boolean;
  photoCredit?: { author: string; license: string; url?: string };
  genrankRank: number | null;
  /** 순위의 분야. 분야마다 순위가 따로라서 함께 적는다. */
  genrankCategory: string | null;
  genrankUrl: string | null;
  genrankWeek: string | null;
  spot?: Spot;
  bf?: BfPlace;
}

export type StopStatus = 'safe_kept' | 'caution_kept' | 'swapped' | 'forced_kept' | 'eased';

export interface RedesignedStop {
  slotIndex: number;
  timeLabel: string;
  stayLabel: string;
  original: CoursePlace;
  final: CoursePlace;
  status: StopStatus;
  swapped: boolean;
  swapReason: string;
  cautionNote: string;
  distanceToSwapKm: number | null;
  alternateSwaps: CoursePlace[];
  /** 이 장소로 떠나기 전에 점심을 먹는 시각. */
  lunchAt: string | null;
  legFromPrev: {
    distanceKm: number;
    /** walk면 걸어서, 아니면 차로 걸리는 시간. */
    minutes: number;
    walk: boolean;
  } | null;
}

export interface CoursePreset {
  id: string;
  label: string;
  subtitle: string;
  spotIds: string[];
}

export interface RedesignedCourse {
  /** Floors climbed without a rest. null for wheels, where rests are not counted. */
  limit: number | null;
  title: string;
  eyebrow: string;
  modeLabel: string;
  pointLine: string;
  /** null when no stop has a photo that may be cropped to the cover. */
  heroPhotoUrl: string | null;
  heroCaption: string;
  stops: RedesignedStop[];
  metrics: {
    stopCount: number;
    swappedCount: number;
    keptCount: number;
    cautionKeptCount: number;
    beforeFloors: number;
    afterFloors: number;
    floorsSaved: number;
    /** Stops swapped for a flat place or reached by an easier way. */
    changedCount: number;
    beforeWalkMin: number;
    afterWalkMin: number;
    walkSavedMin: number;
    totalDriveMin: number;
    totalRoadKm: number;
  };
  /** 하루에 다 돌기 어려운 코스에만 있다. */
  lateNote: string | null;
  checklist: string[];
  genrankCredits: { name: string; rank: number; category: string; url: string; weekStart: string }[];
  photoCredits: { name: string; author: string; license: string; url?: string }[];
}

export const MAX_COURSE_STOPS = 5;

export const COURSE_PRESETS: CoursePreset[] = [
  {
    id: 'seoul-hyodo',
    label: '서울 당일치기',
    subtitle: '북촌·남산·국립중앙박물관',
    spotIds: ['spot-13', 'spot-02', 'spot-01'],
  },
  {
    id: 'busan-family',
    label: '부산 부모님 코스',
    subtitle: '감천마을·용궁사·해운대',
    spotIds: ['spot-32', 'spot-36', 'spot-31'],
  },
  {
    id: 'jeju-3gen',
    label: '제주 3대 가족 코스',
    subtitle: '성산일출봉·한라산·비자림',
    spotIds: ['spot-44', 'spot-46', 'spot-48'],
  },
  {
    id: 'gyeongju-history',
    label: '경주 역사 나들이',
    subtitle: '불국사·석굴암·첨성대',
    spotIds: ['spot-26', 'spot-28', 'spot-27'],
  },
];

export const MODE_DISPLAY_LABEL: Record<CompanionMode, string> = {
  knee: '무릎 약한 부모님',
  wheelchair: '휠체어 · 유모차',
  stroller: '휠체어 · 유모차',
  short_walk: '무릎 약한 부모님',
};

export const MODE_CRITERIA_NOTE: Record<'knee' | 'wheelchair', string> = {
  knee: '걸어 오르기 힘든 곳은 덜 걷는 길로 가거나 덜 힘든 곳으로 바꿔요',
  wheelchair: '오르막이나 출입구 턱이 있으면 바꾸고, 엘리베이터와 장애인 화장실이 있는 실내를 먼저 골라요',
};

function isWheelchairMode(mode: CompanionMode): boolean {
  return mode === 'wheelchair' || mode === 'stroller';
}

function getSpotPhotoPath(spotId: string): string {
  const base =
    typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL
      ? import.meta.env.BASE_URL
      : '/';
  return `${base}photos/${spotId}.jpg`;
}

function getCoreBadge(spot: Spot): string {
  return floorsText(spot.mobility);
}

export function spotToCoursePlace(spot: Spot): CoursePlace {
  const credit = photoCredit(spot.id);
  return {
    uid: `core:${spot.id}`,
    kind: 'core',
    id: spot.id,
    name: spot.name,
    region: spot.region,
    loc: spot.region,
    isIndoor: spot.is_indoor,
    lat: spot.coords.lat,
    lng: spot.coords.lng,
    grade: spot.mobility.grade,
    floors: spot.mobility.apartment_floors,
    walkMin: spot.mobility.walk_min,
    floorBadge: getCoreBadge(spot),
    note: spot.mobility.stairs_note,
    bypassTip: spot.mobility.bypass_tip || spot.mobility.stairs_note,
    photoUrl: getSpotPhotoPath(spot.id),
    photoCredit: credit ? { author: credit.author || '작가 미상', license: credit.license, url: credit.source } : undefined,
    genrankRank: spot.genrank.category_rank,
    genrankCategory: shortCategory(spot.genrank.category_label),
    genrankUrl: spot.genrank.url,
    genrankWeek: spot.genrank.week_start,
    spot,
  };
}

function mapSidoToRegion(sido: string): string {
  if (!sido) return '전국';
  if (sido.includes('서울')) return '서울';
  if (sido.includes('경기') || sido.includes('인천')) return '경기';
  if (sido.includes('강원')) return '강원';
  if (sido.includes('제주')) return '제주';
  if (sido.includes('부산') || sido.includes('경남') || sido.includes('경상남도') || sido.includes('울산')) {
    return '부산·경남';
  }
  if (sido.includes('경북') || sido.includes('경상북도') || sido.includes('대구')) return '경북';
  if (sido.includes('전라') || sido.includes('전북') || sido.includes('전남') || sido.includes('광주')) {
    return '전라';
  }
  return '충청';
}

export function bfToCoursePlace(bf: BfPlace, dynamicElev?: ElevationResult): CoursePlace {
  const elev = resolveBfElevation(bf, dynamicElev);
  const grade = evaluateBfGrade(bf, elev);
  const floors = bf.isIndoor ? 0 : elev ? elev.estFloors : grade === 'safe' ? 0 : null;
  const tips = [
    bf.flags.wheelchair && '휠체어 대여',
    bf.flags.restroom && '장애인 화장실',
    bf.flags.parking && (bf.flags.freeParking ? '무료 장애인 주차장' : '장애인 주차장'),
  ].filter(Boolean);

  const bypassTip = bf.climb
    ? bf.climb.note
    : tips.length > 0
      ? `${tips.join(', ')} 있음`
      : '출입구와 주차할 곳은 가기 전에 전화로 확인하세요';

  return {
    uid: `bf:${bf.id}`,
    kind: 'bf',
    id: bf.id,
    name: areaPlaceLabel(bf) ?? bf.name,
    region: mapSidoToRegion(bf.sido),
    loc: bf.loc,
    isIndoor: bf.isIndoor,
    lat: bf.lat,
    lng: bf.lng,
    grade,
    floors,
    walkMin: bf.isIndoor ? 20 : grade === 'safe' ? 25 : 35,
    floorBadge: getBfFloorBadge(bf, elev),
    note: getBfTerrainSummary(bf, elev),
    bypassTip,
    photoUrl: null,
    genrankRank: bf.genrank ? bf.genrank.rank : null,
    genrankCategory: bf.genrank ? shortCategory(bf.genrank.category) : null,
    genrankUrl: bf.genrank ? bf.genrank.url : null,
    genrankWeek: bf.genrank ? bf.genrank.weekStart : null,
    bf,
  };
}

/** 전국 자료 장소의 사진은 용량이 커서 코스 화면을 열 때 따로 불러온다. */
function withPhoto(place: CoursePlace, media: Record<string, PlaceMedia>): CoursePlace {
  const found = place.bf && media[mediaKey(place.bf)];
  if (!found?.photo) return place;
  return {
    ...place,
    photoUrl: placePhotoUrl(found.photo),
    photoWhole: found.whole,
    photoCredit: { author: found.author || '작가 미상', license: found.license ?? '', url: found.photoUrl },
  };
}

/** 전국 자료는 출입구 턱만 확인했으므로 평지라고 단정하지 않는다. */
export function stopBadge(place: CoursePlace): string {
  return place.bf?.flags.entrance && place.floors === 0 ? '입구 턱 없음' : place.floorBadge;
}

/** 칩처럼 좁은 자리의 표기. 전국 자료는 입구 턱만 확인한 것이라 평지라고 하지 않는다. */
export function shortBadge(place: CoursePlace): string {
  if (place.bf && place.floors === 0) {
    return stopBadge(place) === '입구 턱 없음' ? '입구 턱 없음' : place.isIndoor ? '실내' : '평지';
  }
  return shortFloors(place.floors, place.spot?.mobility.grade ?? place.grade);
}

function getCoreModeScore(spot: Spot, mode: CompanionMode): number {
  if (isWheelchairMode(mode)) {
    return (spot.scores.wheelchair * 0.65 + spot.scores.stroller * 0.35);
  }
  return spot.scores.knee;
}

function needsSwap(place: CoursePlace, mode: CompanionMode, limit: number): boolean {
  if (!isWheelchairMode(mode)) return place.spot ? judgeVisit(place.spot, limit).kind === 'swap' : place.grade === 'trap';
  // Always auto-swap true obstacles (steep stairs/slopes or severe barrier-free gaps)
  if (place.grade === 'trap') return true;
  if (place.floors !== null && place.floors >= 5) return true;
  if (isWheelchairMode(mode)) {
    // Wheeled mobility (wheelchair / stroller): reject 2F+ slopes, step barriers, or sloped/unverified outdoor
    if (place.floors === null || place.floors >= 2) return true;
    if (place.spot && !place.spot.is_indoor && place.floors >= 1) return true;
    if (place.bf && !place.bf.flags.entrance) return true;
    if (place.bf && !place.isIndoor && !place.bf.flags.wheelchair && place.bf.accessScore < 4) return true;
  }
  // Low/zero-floor 'caution' places (e.g., indoor 0-floor museums with step-free entrance)
  // are KEPT by default with a clear caution note + optional 1-click flat alternatives.
  return false;
}

function buildCautionNote(place: CoursePlace, mode: CompanionMode = 'knee'): string {
  if (place.bf) {
    const missing: string[] = [];
    if (!place.bf.flags.entrance) missing.push('출입구 경사로');
    if (!place.bf.flags.parking) missing.push('전용 주차');
    if (!place.bf.flags.wheelchair) missing.push('휠체어 대여');
    if (!place.bf.flags.restroom) missing.push('장애인 화장실');
    if (missing.length > 0) {
      return `${missing.slice(0, 2).join('·')} 사전 확인`;
    }
  }
  if (isWheelchairMode(mode) && !place.isIndoor) {
    return '야외 평지. 바퀴로 다닐 만한 길인지 가기 전에 확인';
  }
  if (place.spot?.mobility.can_bypass === false) return '돌계단을 피할 길이 없음';
  if (place.floors === null) return '일부 계단·오르막 확인';
  if (place.floors > 0 && place.bf && !place.bf.climb && place.floors <= 2) return `완만한 오르막 ${place.floors}층 높이, 쉬엄쉬엄 가세요`;
  if (place.floors > 0) return `오르막 약 ${place.floors}층 구간 확인`;
  return '출입구와 편의시설은 가기 전에 확인';
}

function buildSwapReason(orig: CoursePlace, mode: CompanionMode): string {
  if (orig.spot?.mobility.hike) return '하루가 걸리는 등산 코스';
  if (orig.grade === 'trap') {
    if (orig.floors !== null && orig.floors >= 5) return `아파트 약 ${orig.floors}층을 오르는 계단·경사`;
    return orig.spot ? '계단과 급경사가 많음' : '무장애 편의시설 부족';
  }
  if (isWheelchairMode(mode)) {
    if (orig.floors === null && !orig.bf) return '계단·오르막이 있어 바퀴로 다니기 어려움';
    if (orig.floors !== null && orig.floors >= 2) return `오르막 약 ${orig.floors}층, 휠체어나 유모차로는 힘듦`;
    if (orig.bf && !orig.bf.flags.entrance) return '출입구에 턱이 있어 휠체어·유모차가 못 들어감';
    return '바퀴로 다니기 편한 실내로 바꿈';
  }
  if (orig.grade === 'caution') {
    if (orig.floors !== null && orig.floors >= 3) return `오르막 약 ${orig.floors}층, 무릎이 힘듦`;
    return '턱이 있는지, 편의시설이 있는지 가기 전에 확인';
  }
  return '평지로 바꿈';
}

/** Large enough that a view swaps for a view even when a famous museum is next door. */
const SAME_PURPOSE_BONUS = 90;

function rankFlatCandidates(
  target: CoursePlace,
  allCoreSpots: Spot[],
  allBfPlaces: BfPlace[],
  excludedUids: Set<string>,
  excludedNormNames: Set<string>,
  mode: CompanionMode,
  elevations?: Record<string, ElevationResult>
): { place: CoursePlace; distKm: number; score: number }[] {
  const wheeled = isWheelchairMode(mode);
  const targetPurposes = target.spot ? purposesOfSpot(target.spot) : target.bf ? purposesOfBf(target.bf) : [];
  const coreNormSet = new Set<string>();
  for (const sp of allCoreSpots) {
    coreNormSet.add(normalizePlaceName(sp.name));
    (sp.aliases || []).forEach((a) => coreNormSet.add(normalizePlaceName(a)));
  }

  const collectWithinRadius = (maxRadiusKm: number) => {
    const list: { place: CoursePlace; distKm: number; score: number }[] = [];

    // 1. Core audited safe spots within radius (verified photos, bypass tips, GenRank scores)
    for (const sp of allCoreSpots) {
      const uid = `core:${sp.id}`;
      const norm = normalizePlaceName(sp.name);
      if (excludedUids.has(uid) || excludedNormNames.has(norm)) continue;
      if (evaluateSpotGradeForMode(sp, mode) !== 'safe') continue;

      const distKm = haversineKm({ lat: target.lat, lng: target.lng }, sp.coords);
      if (distKm > maxRadiusKm) continue;

      const sameRegionBonus = sp.region === target.region ? 28 : 0;
      const closeBonus = distKm <= 10 ? 22 : distKm <= 22 ? 12 : 0;
      const zeroFloorBonus = sp.mobility.apartment_floors === 0 ? 16 : sp.mobility.apartment_floors === null ? -30 : 0;
      const modePts = getCoreModeScore(sp, mode) * 0.55;
      const grPts = Math.min(sp.genrank.score, 200) * 0.16;
      // Distinct mode personality:
      // - wheeled (휠체어·유모차): strongly prefers indoor 0-floor with elevators & restrooms
      // - knee (무릎 약한 부모님): favors pleasant flat outdoor parks/promenades to balance indoor stops
      const envBonus = wheeled
        ? (sp.is_indoor ? 34 : -14)
        : (!sp.is_indoor && (sp.mobility.apartment_floors ?? 1) <= 1 ? 18 : 6);
      const distPenalty = distKm * 3;

      list.push({
        place: spotToCoursePlace(sp),
        distKm,
        score: sameRegionBonus + closeBonus + zeroFloorBonus + modePts + grPts + envBonus - distPenalty + 12 + (sharesPurpose(targetPurposes, purposesOfSpot(sp)) ? SAME_PURPOSE_BONUS : 0),
      });
    }

    // 2. Nationwide safe BfPlaces within radius (always considered so Busan/Jeju/Gyeongju shine!)
    if (allBfPlaces.length > 0) {
      const degLat = maxRadiusKm / 100;
      const degLng = maxRadiusKm / 80;
      for (const bf of allBfPlaces) {
        const uid = `bf:${bf.id}`;
        if (excludedUids.has(uid) || excludedNormNames.has(bf.normName) || coreNormSet.has(bf.normName) || isPlannedOnly(bf.name)) continue;
        if (Math.abs(bf.lat - target.lat) > degLat || Math.abs(bf.lng - target.lng) > degLng) continue;

        const elev = resolveBfElevation(bf, elevations?.[bf.id]);
        if (evaluateBfGradeForMode(bf, mode, elev) !== 'safe') continue;

        const distKm = haversineKm({ lat: target.lat, lng: target.lng }, { lat: bf.lat, lng: bf.lng });
        if (distKm > maxRadiusKm) continue;

        const sameRegionBonus = mapSidoToRegion(bf.sido) === target.region ? 26 : 0;
        const closeBonus = distKm <= 10 ? 22 : distKm <= 22 ? 12 : 0;
        const grPts = bf.genrank ? 34 + Math.max(0, 20 - bf.genrank.rank * 0.18) : 6;
        const accessPts = bf.accessScore * 9 + (bf.flags.freeParking ? 4 : 0);
        const envBonus = wheeled
          ? (bf.isIndoor ? 34 : -12) + (bf.flags.wheelchair ? 12 : 0) + (bf.flags.restroom ? 8 : 0)
          : (!bf.isIndoor ? 20 : 6);
        const distPenalty = distKm * 3;

        list.push({
          place: bfToCoursePlace(bf, elev),
          distKm,
          score: sameRegionBonus + closeBonus + grPts + accessPts + envBonus - distPenalty + (sharesPurpose(targetPurposes, purposesOfBf(bf)) ? SAME_PURPOSE_BONUS : 0),
        });
      }
    }

    list.sort((a, b) => b.score - a.score);
    return list;
  };

  // Strict 35km radius first so Gyeongju never pulls Busan (60km+); widen to 65km only if 0 found
  const near = collectWithinRadius(35);
  if (near.length >= 2) return near.slice(0, 6);
  return collectWithinRadius(65).slice(0, 6);
}

/** 많아야 다섯 곳이라 모든 순서를 견줘 이동 거리가 가장 짧은 순서를 고른다. */
function orderStopsShortest<T extends { final: CoursePlace }>(items: T[]): T[] {
  let best = items;
  let bestKm = Infinity;
  const visit = (order: T[], rest: T[], km: number) => {
    if (km >= bestKm) return;
    if (rest.length === 0) {
      best = order;
      bestKm = km;
      return;
    }
    rest.forEach((next, i) => {
      const last = order[order.length - 1];
      visit([...order, next], rest.filter((_, j) => j !== i), last ? km + haversineKm(last.final, next.final) : 0);
    });
  };
  visit([], items, 0);
  return best;
}

/** 이보다 가까우면 차를 타라고 하지 않는다. */
const WALK_KM = 1;

/** 실내 관람이 이 시각을 넘겨 끝나면 문 닫는 시각을 확인하라고 알린다. */
/** 이보다 늦게 도착하면 하루 코스로 권하지 않는다. */
const LAST_ARRIVAL = 18 * 60 + 30;
const CLOSING_SOON = 17 * 60 + 30;

/** 오전 관람이 이 시각(11시 20분)을 넘겨 끝나면 점심을 먹고 움직인다. */
const LUNCH_FROM = 11 * 60 + 20;

function formatClock(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = Math.round((totalMinutes % 60) / 5) * 5;
  const adjH = m === 60 ? (h + 1) % 24 : h;
  const adjM = m === 60 ? 0 : m;
  return `${String(adjH).padStart(2, '0')}:${String(adjM).padStart(2, '0')}`;
}

/** 계단과 오르막이 없다는 말은 직접 조사한 곳에만 쓴다. 전국 자료는 입구 턱만 확인한 것이다. */
function flatTip(stops: RedesignedStop[]): string {
  if (stops.every((s) => s.final.spot && s.final.floors === 0)) return '계단과 가파른 오르막이 없는 곳만 모았어요.';
  const stepFree = stops.filter((s) => stopBadge(s.final) === '입구 턱 없음').map((s) => s.final.name);
  return stepFree.length > 0
    ? `입구에 턱이 없는 곳: ${stepFree.join(', ')}. 안쪽 계단은 가기 전에 전화로 확인하세요.`
    : '계단과 오르막이 있는지 가기 전에 전화로 확인하세요.';
}

/** 바꾼 곳이 없는 코스의 표지 문구. 확인한 것만 세고, 설명하지 못하는 곳이 있으면 null. */
function easeLine(stops: RedesignedStop[]): string | null {
  let flat = 0;
  let stepFree = 0;
  let climb = 0;
  for (const { final, status } of stops) {
    if (status !== 'safe_kept') return null;
    if (final.spot && final.floors === 0) flat++;
    else if (stopBadge(final) === '입구 턱 없음') stepFree++;
    else if (final.floors) climb++;
    else return null;
  }
  if (flat === stops.length) return `${flat}곳 모두 평지예요`;
  if (stepFree === stops.length) return `${stepFree}곳 모두 입구에 턱이 없어요`;
  return [flat > 0 && `평지 ${flat}곳`, stepFree > 0 && `입구 턱 없는 ${stepFree}곳`, climb > 0 && `편하게 오르는 ${climb}곳`].filter(Boolean).join(', ');
}

function buildCompanionChecklist(mode: CompanionMode, stops: RedesignedStop[], limit: number, restCount: number, tough: string[]): string[] {
  const rental = stops
    .filter((s) => s.final.spot?.visitkorea.details['휠체어 대여'] || s.final.bf?.flags.wheelchair)
    .map((s) => s.final.name);
  const rentalTip = `휠체어를 빌려주는 곳: ${rental.join(', ')}. 남은 대수는 가기 전에 전화로 확인하세요.`;

  if (isWheelchairMode(mode)) {
    return [
      rental.length > 0
        ? rentalTip
        : '장애인 주차장에 세우고 엘리베이터나 경사로로 가세요.',
      '입구 턱과 장애인 화장실은 가기 전에 전화로 한 번 더 확인하세요.',
    ];
  }
  const steps = stops.find((s) => s.final.floors === null && s.final.spot?.mobility.can_bypass === false);
  const climbs = stops.filter(leavesUnknownClimb).map((s) => s.final.name);
  const tips: string[] = [];
  if (steps) tips.push(`${steps.final.name}에는 피할 수 없는 계단이 있어요. 힘들어하시면 가까운 다른 곳으로 바꾸세요.`);
  if (climbs.length > 0) tips.push(`덜 걷는 길로 가도 오르막이 남는 곳: ${climbs.join(', ')}. 힘들어하시면 가까운 다른 곳으로 바꾸세요.`);
  if (tough.length > 0) tips.push(`걸어 오르기 힘든 곳: ${tough.join(', ')}. 힘들어하시면 가까운 다른 곳으로 바꾸세요.`);
  if (restCount > 0) tips.push(`오르막에서는 ${limit}층 높이쯤마다 앉아서 쉬세요.`);
  if (tips.length === 0) {
    tips.push(
      stops.some((s) => s.final.floors && s.status !== 'eased')
        ? '이 코스의 오르막은 모두 쉬지 않고 오를 수 있는 높이예요.'
        : stops.some((s) => s.status === 'eased')
        ? '안내된 덜 걷는 길로 가면 오르막을 피할 수 있어요.'
        : flatTip(stops)
    );
  }
  if (rental.length > 0) tips.push(rentalTip);
  return tips;
}

export function kmBetween(a: CoursePlace, b: CoursePlace): number {
  return haversineKm({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng });
}

type Climbed = Pick<RedesignedStop, 'original' | 'final' | 'status'>;

function leavesUnknownClimb({ original, status }: Climbed): boolean {
  return status === 'eased' && original.spot?.mobility.bypass_climb !== 'none';
}

/** 다른 곳들에서 가장 멀리 떨어진 곳. */
function farthest(places: CoursePlace[]): CoursePlace | null {
  if (places.length < 3) return null;
  const away = (p: CoursePlace) => Math.min(...places.filter((o) => o !== p).map((o) => kmBetween(p, o)));
  return places.reduce((a, b) => (away(b) > away(a) ? b : a));
}

function restsFor(place: CoursePlace, limit: number): number {
  return place.floors && limit > 0 ? Math.ceil(place.floors / limit) - 1 : 0;
}

/** Rests needed at a stop that is climbed as picked. */
function stopRests({ final, status }: Climbed, limit: number): number {
  return status === 'swapped' || status === 'eased' ? 0 : restsFor(final, limit);
}

/** 걸어 오르기에 너무 높은 곳. 완만한 땅의 높이는 어림이라, 계단을 못 오르는 부모님에게 막힌 곳이라고 하지 않는다. */
function tooHigh({ floors, spot, bf }: CoursePlace, limit: number): boolean {
  if (!floors || spot?.mobility.hike || (limit === 0 && bf && !bf.climb)) return false;
  return climbVerdict(floors, limit) === 'hard';
}

/** 힘든 줄 알면서 그대로 가는 곳. */
const isToughStop = ({ final, status }: Climbed, limit: number): boolean =>
  status !== 'swapped' && status !== 'eased' && tooHigh(final, limit);

/** 쉬엄쉬엄 올라야 하는 곳의 수. */
const slowStops = (stops: Climbed[], limit: number): number => stops.filter((s) => stopRests(s, limit) > 0 && !isToughStop(s, limit)).length;

export function buildRedesignedCourse(
  selectedPlaces: CoursePlace[],
  allCoreSpots: Spot[],
  allBfPlaces: BfPlace[],
  mode: CompanionMode,
  manualSwapOverrides: Record<string, CoursePlace> = {},
  elevations?: Record<string, ElevationResult>,
  keepOriginalUids: Set<string> = new Set(),
  limit: number = DEFAULT_LIMIT,
  media: Record<string, PlaceMedia> = {}
): RedesignedCourse | null {
  if (selectedPlaces.length === 0) return null;

  const excludedUids = new Set<string>(selectedPlaces.map((p) => p.uid));
  const excludedNorms = new Set<string>(selectedPlaces.map((p) => normalizePlaceName(p.name)));

  // Reserve manual overrides first so auto-picks don't collide with them
  Object.values(manualSwapOverrides).forEach((ov) => {
    excludedUids.add(ov.uid);
    excludedNorms.add(normalizePlaceName(ov.name));
  });

  // Someone who climbs one floor at most needs stand-ins with a step-free way in.
  const flatMode: CompanionMode = limit <= 1 && !isWheelchairMode(mode) ? 'wheelchair' : mode;
  const draftStops = selectedPlaces.map((picked) => {
    const orig: CoursePlace = {
      ...picked,
      grade: picked.spot
        ? evaluateSpotGradeForMode(picked.spot, mode, limit)
        : picked.bf
          ? evaluateBfGradeForMode(picked.bf, mode, elevations?.[picked.bf.id], limit)
          : picked.grade,
      floorBadge: picked.bf
        ? getBfFloorBadge(picked.bf, elevations?.[picked.bf.id], isWheelchairMode(mode) ? undefined : limit)
        : picked.floorBadge,
    };
    const override = manualSwapOverrides[orig.uid];
    const shouldSwap = needsSwap(orig, mode, limit);
    const visit = isWheelchairMode(mode) ? null : orig.spot ? judgeVisit(orig.spot, limit) : orig.bf?.climb ? judgeClimb(orig.bf.climb.floors, limit) : null;
    const forcedKeep = keepOriginalUids.has(orig.uid) && !override;

    // 1. User explicitly chose a manual swap replacement (works for both trap & caution places)
    if (override) {
      const candidates = rankFlatCandidates(
        orig,
        allCoreSpots,
        allBfPlaces,
        excludedUids,
        excludedNorms,
        flatMode,
        elevations
      );
      const altList = candidates
        .map((c) => c.place)
        .filter((p) => p.uid !== override.uid)
        .slice(0, 3);
      const distKm =
        Math.round(haversineKm({ lat: orig.lat, lng: orig.lng }, { lat: override.lat, lng: override.lng }) * 10) / 10;
      return {
        original: orig,
        final: override,
        status: 'swapped' as StopStatus,
        swapped: true,
        swapReason: buildSwapReason(orig, mode),
        cautionNote: '',
        distanceToSwapKm: distKm,
        alternateSwaps: altList,
      };
    }

    // 2. User explicitly chose to keep an auto-swapped original place
    if (forcedKeep) {
      const candidates = rankFlatCandidates(
        orig,
        allCoreSpots,
        allBfPlaces,
        excludedUids,
        excludedNorms,
        flatMode,
        elevations
      );
      return {
        original: orig,
        final: orig,
        status: 'forced_kept' as StopStatus,
        swapped: false,
        swapReason: buildSwapReason(orig, mode),
        cautionNote: (visit?.kind === 'rest' && restText(visit)) || buildCautionNote(orig, mode),
        distanceToSwapKm: null as number | null,
        alternateSwaps: candidates.slice(0, 3).map((c) => c.place),
      };
    }

    // An easier way up keeps the place in the course
    if (visit?.kind === 'way') {
      const candidates = rankFlatCandidates(orig, allCoreSpots, allBfPlaces, excludedUids, excludedNorms, flatMode, elevations);
      return {
        original: orig,
        // The climb is skipped, so its floor count no longer describes this stop.
        final: { ...orig, floors: null, grade: 'caution' as const, floorBadge: '덜 걷는 길로' },
        status: 'eased' as StopStatus,
        swapped: false,
        swapReason: restText(visit) || orig.note,
        cautionNote: '',
        distanceToSwapKm: null as number | null,
        alternateSwaps: candidates.slice(0, 3).map((c) => c.place),
      };
    }

    // 3. Safe or low-floor caution place kept by default
    if (!shouldSwap) {
      if (orig.grade === 'caution' || (isWheelchairMode(mode) && !orig.isIndoor)) {
        const candidates = rankFlatCandidates(
          orig,
          allCoreSpots,
          allBfPlaces,
          excludedUids,
          excludedNorms,
          flatMode,
          elevations
        );
        return {
          original: orig,
          final: orig,
          status: 'caution_kept' as StopStatus,
          swapped: false,
          swapReason: '',
          cautionNote: (visit?.kind === 'rest' && restText(visit)) || buildCautionNote(orig, mode),
          distanceToSwapKm: null as number | null,
          alternateSwaps: candidates.slice(0, 3).map((c) => c.place),
        };
      }
      return {
        original: orig,
        final: orig,
        status: 'safe_kept' as StopStatus,
        swapped: false,
        swapReason: '',
        cautionNote: '',
        distanceToSwapKm: null as number | null,
        alternateSwaps: [] as CoursePlace[],
      };
    }

    // 4. Auto-swap steep/trap place with nearest flat high-GenRank spot
    const candidates = rankFlatCandidates(
      orig,
      allCoreSpots,
      allBfPlaces,
      excludedUids,
      excludedNorms,
      flatMode,
      elevations
    );

    if (candidates.length === 0) {
      return {
        original: orig,
        final: orig,
        status: 'caution_kept' as StopStatus,
        swapped: false,
        swapReason: '가까운 평지를 찾지 못함. 덜 걷는 길로 가기',
        cautionNote: (visit?.kind === 'rest' && restText(visit)) || buildCautionNote(orig, mode),
        distanceToSwapKm: null as number | null,
        alternateSwaps: [] as CoursePlace[],
      };
    }

    const best = candidates[0];
    excludedUids.add(best.place.uid);
    excludedNorms.add(normalizePlaceName(best.place.name));

    const altList = candidates.slice(1, 5).map((c) => c.place);
    return {
      original: orig,
      final: best.place,
      status: 'swapped' as StopStatus,
      swapped: true,
      swapReason: buildSwapReason(orig, mode),
      cautionNote: '',
      distanceToSwapKm: Math.round(best.distKm * 10) / 10,
      alternateSwaps: altList,
    };
  });

  // Ensure alternateSwaps never offer a place already used as another stop in this course
  const allFinalUids = new Set(draftStops.map((d) => d.final.uid));
  const allFinalNorms = new Set(draftStops.map((d) => normalizePlaceName(d.final.name)));
  draftStops.forEach((d) => {
    d.alternateSwaps = d.alternateSwaps
      .filter((alt) => !allFinalUids.has(alt.uid) && !allFinalNorms.has(normalizePlaceName(alt.name)))
      .slice(0, 2)
      .sort((a, b) => kmBetween(d.original, a) - kmBetween(d.original, b));
  });

  // Shortest visiting order
  const ordered = orderStopsShortest(draftStops);

  // Assign timeline & road travel durations
  let clockMin = 10 * 60; // 10:00 start
  let lunchTaken = false;
  let totalDriveMin = 0;
  let totalRoadKm = 0;

  const stops: RedesignedStop[] = ordered.map((item, idx) => {
    let legFromPrev: RedesignedStop['legFromPrev'] = null;
    let lunchAt: string | null = null;
    if (idx > 0) {
      const prev = ordered[idx - 1].final;
      const straightKm = haversineKm({ lat: prev.lat, lng: prev.lng }, { lat: item.final.lat, lng: item.final.lng });
      const roadKm = Math.max(0.8, Math.round(straightKm * 1.28 * 10) / 10);
      const walk = roadKm <= WALK_KM;
      const speedKmh = walk ? 3.5 : roadKm > 20 ? 48 : 26;
      const minutes = Math.max(8, Math.round((roadKm / speedKmh) * 60));
      legFromPrev = { distanceKm: roadKm, minutes, walk };
      if (!walk) {
        totalDriveMin += minutes;
        totalRoadKm += roadKm;
      }

      clockMin += prev.isIndoor ? 80 : 60;
      if (!lunchTaken && clockMin >= LUNCH_FROM) {
        lunchTaken = true;
        lunchAt = formatClock(clockMin);
        clockMin += 60;
      }
      clockMin += minutes;
    }

    return {
      slotIndex: idx + 1,
      timeLabel: formatClock(clockMin),
      stayLabel: item.final.isIndoor ? '약 1시간 20분 관람' : '약 1시간 산책',
      original: item.original,
      final: withPhoto(item.final, media),
      status: item.status,
      swapped: item.swapped,
      swapReason: item.swapReason,
      cautionNote: item.cautionNote,
      distanceToSwapKm: item.distanceToSwapKm,
      alternateSwaps: item.alternateSwaps,
      lunchAt,
      legFromPrev,
    };
  });

  const lastStop = stops[stops.length - 1];
  const closingTip =
    lastStop.final.isIndoor && clockMin + 80 > CLOSING_SOON
      ? [`${lastStop.final.name}에는 ${lastStop.timeLabel}에 도착해요. 문 닫는 시각을 먼저 확인하세요.`]
      : [];

  const far = farthest(stops.map((s) => s.final));
  const lateNote =
    clockMin > LAST_ARRIVAL ? `하루에 다 가기 어려워요. 마지막 곳에 ${lastStop.timeLabel}에 도착해요. ${far ? `가장 먼 곳: ${far.name}` : '한 곳을 빼 보세요'}.` : null;

  // Compute Before vs After KPIs
  // An easier way that still climbs has no known height, and nobody was going to climb a whole mountain. Both are left out of the sums.
  const counted = stops.filter((s) => !leavesUnknownClimb(s) && !s.original.spot?.mobility.hike);
  const beforeFloors = counted.reduce((sum, s) => sum + (s.original.floors ?? 0), 0);
  const afterFloors = counted.reduce((sum, s) => sum + (s.final.floors ?? 0), 0);
  const floorsSaved = Math.max(0, beforeFloors - afterFloors);
  const restCount = isWheelchairMode(mode) ? 0 : slowStops(stops, limit);
  const tough = isWheelchairMode(mode) ? [] : stops.filter((s) => isToughStop(s, limit)).map((s) => s.final.name);
  const beforeWalkMin = stops.reduce((sum, s) => sum + s.original.walkMin, 0);
  const afterWalkMin = stops.reduce((sum, s) => sum + s.final.walkMin, 0);
  const walkSavedMin = Math.max(0, beforeWalkMin - afterWalkMin);
  const swappedCount = stops.filter((s) => s.swapped).length;
  const keptCount = stops.length - swappedCount;
  const cautionKeptCount = stops.filter((s) => s.status === 'caution_kept').length;

  // Region heading & Editorial cover copy
  const uniqueRegions = Array.from(new Set(stops.map((s) => s.final.region)));
  // 대구만 도는 코스를 경북 코스라고 부르지 않는다.
  const sidos = new Set(stops.map((s) => s.final.bf?.sido));
  const [onlySido] = sidos;
  const regionTitle =
    sharedArea(stops.map((s) => s.final)) ??
    (sidos.size === 1 && onlySido
      ? onlySido
      : uniqueRegions.length === 1
      ? uniqueRegions[0]
      : `${uniqueRegions[0]}·${uniqueRegions[1]}`);

  const modeLabel = MODE_DISPLAY_LABEL[mode];
  const title =
    swappedCount + stops.filter((s) => s.status === 'eased').length > 0
      ? `${regionTitle} 덜 걷는 코스`
      : stops.every((s) => s.final.floors === 0)
        ? // 전국 자료는 출입구 턱만 확인했으므로 평지라고 부르지 않는다.
          `${regionTitle} ${stops.some((s) => s.final.bf) ? '편한' : '평지'} 코스`
        : `${regionTitle} 나들이 코스`;

  const eyebrow = `${regionTitle} ${stops.length}곳 ${lateNote ? '' : '하루 '}코스 · ${modeLabel}`;
  const easedCount = stops.filter((s) => s.status === 'eased').length;
  const asPicked = keptCount - easedCount;
  const ease = easeLine(stops);
  const pointLine =
    [
      swappedCount > 0 && `${swappedCount}곳은 덜 힘든 곳으로`,
      easedCount > 0 && `${easedCount}곳은 덜 걷는 길로`,
      asPicked > 0 && (asPicked < stops.length ? `나머지 ${asPicked}곳은 그대로` : ease ?? `고른 ${asPicked}곳 그대로 가요`),
    ]
      .filter(Boolean)
      .join(', ') +
    (restCount > 0 ? ` · ${restCount}곳은 쉬엄쉬엄` : '') +
    (tough.length > 0 ? ` · ${tough.length}곳은 힘들어요` : '') +
    (floorsSaved > 0 ? ` · 아파트 약 ${floorsSaved}층 덜 오름` : '');

  // 표지는 사진을 자르므로 잘라도 되는 이 코스의 사진만 쓴다.
  const photoStop = stops.find((s) => s.final.photoUrl && !s.final.photoWhole);
  const heroPhotoUrl = photoStop?.final.photoUrl ?? null;
  const heroCaption = photoStop ? `${photoStop.final.name} 사진` : '';
  const photoCredits = stops.flatMap(({ final }) => (final.photoUrl && final.photoCredit ? [{ name: final.name, ...final.photoCredit }] : []));

  const genrankCredits: { name: string; rank: number; category: string; url: string; weekStart: string }[] = [];
  const seenCredit = new Set<string>();
  for (const s of stops) {
    if (s.final.genrankRank && s.final.genrankUrl && !seenCredit.has(s.final.name)) {
      seenCredit.add(s.final.name);
      genrankCredits.push({
        name: s.final.name,
        rank: s.final.genrankRank,
        category: s.final.genrankCategory ?? '',
        url: s.final.genrankUrl,
        weekStart: s.final.genrankWeek || '',
      });
    }
  }

  return {
    limit: isWheelchairMode(mode) ? null : limit,
    title,
    eyebrow,
    modeLabel,
    pointLine,
    heroPhotoUrl,
    heroCaption,
    stops,
    metrics: {
      stopCount: stops.length,
      swappedCount,
      keptCount,
      cautionKeptCount,
      beforeFloors,
      afterFloors,
      floorsSaved,
      changedCount: stops.filter((s) => s.status === 'swapped' || s.status === 'eased').length,
      beforeWalkMin,
      afterWalkMin,
      walkSavedMin,
      totalDriveMin,
      totalRoadKm: Math.round(totalRoadKm * 10) / 10,
    },
    lateNote,
    checklist: [...(lateNote ? [lateNote] : closingTip), ...buildCompanionChecklist(mode, stops, limit, restCount, tough)],
    genrankCredits,
    photoCredits,
  };
}

export function buildKakaoCourseText(course: RedesignedCourse): string {
  const lines: string[] = [];
  lines.push(`[${course.title}]`);
  lines.push(`${course.eyebrow}`);
  lines.push(`• ${course.pointLine}`);
  lines.push('');

  course.stops.forEach((s) => {
    const grTag = s.final.genrankRank ? ` · AI 추천 ${s.final.genrankCategory} ${s.final.genrankRank}위` : '';
    const swapNote = s.swapped
      ? ` (기존 ${s.original.name} 대신)`
      : s.status === 'caution_kept'
        ? ` (${s.cautionNote})`
        : s.status === 'eased'
          ? ' (덜 걷는 길로)'
          : s.status === 'forced_kept'
          ? ' (고른 곳 그대로)'
          : '';
    if (s.lunchAt) lines.push(`   ${s.lunchAt} 점심 1시간`);
    lines.push(`${s.slotIndex}. ${s.timeLabel} ${s.final.name} [${stopBadge(s.final)}${grTag}]${swapNote}`);
    lines.push(`   ↳ 팁: ${s.final.bypassTip}`);
    if (s.legFromPrev) {
      lines.push(`   (이전 장소에서 ${s.legFromPrev.walk ? '걸어서' : '차량'} 약 ${s.legFromPrev.minutes}분 · ${s.legFromPrev.distanceKm}km)`);
    }
  });

  lines.push('');
  lines.push('출발 전 체크:');
  course.checklist.forEach((tip) => lines.push(`- ${tip}`));
  lines.push('');
  lines.push('출처: GenRank.com · 한국관광공사 무장애 여행 (AI는 계단을 몰라요)');
  return lines.join('\n');
}

/** One picked place: what it asks of you as picked, and what this course does instead. */
export function compareStop(stop: RedesignedStop, limit: number | null): { name: string; before: string; beforeNote: string; after: string; afterNote: string; hard: boolean } {
  const { original, final, status } = stop;
  const hard = status === 'swapped' || status === 'eased';
  const climbs = limit !== null && limit > 0 && !original.spot?.mobility.hike;
  const rests = climbs ? restsFor(original, limit) : 0;
  const high = limit !== null && tooHigh(original, limit);
  // Steps nobody can go around, with no known height.
  const steps = original.floors === null && original.spot?.mobility.can_bypass === false;
  const before = original.spot?.mobility.hike
    ? '등산 코스'
    : steps
      ? '계단 있음'
    : original.bf && original.floors === 0
      ? shortBadge(original)
    : !original.floors
      ? original.spot && !original.floors && original.spot.mobility.grade === 'safe'
        ? floorsText(original.spot.mobility)
        : shortBadge(original)
      : original.bf && !original.bf.climb
        ? `${original.floors <= 2 ? '완만' : '오르막'} ${original.floors}층`
      : original.bf?.climb?.max ? `많아야 ${original.floors}층` : `${original.floors}층 높이`;
  const after =
    status === 'swapped'
      ? withRo(final.name)
      : status === 'eased'
        ? '덜 걷는 길로'
        : high
          ? '그래도 감'
        : !original.floors || !climbs
          ? '그대로 감'
          : rests > 0
            ? '쉬엄쉬엄 감'
            : '편하게 감';
  return {
    name: original.name,
    before,
    beforeNote: high || (hard && rests > 0) ? '힘들어요' : status === 'forced_kept' && rests === 0 ? '힘들 수도' : '',
    after,
    afterNote: leavesUnknownClimb(stop) ? '오르막 남음' : steps && !hard ? '계단은 걸어서' : '',
    hard,
  };
}

function withRo(name: string): string {
  const code = name.charCodeAt(name.length - 1) - 0xac00;
  const tail = code >= 0 && code < 11172 ? code % 28 : 0;
  return `${name}${tail === 0 || tail === 8 ? '로' : '으로'} 바꿈`;
}

export function compareTitle(course: RedesignedCourse): string {
  const { limit, stops } = course;
  const changed = stops.filter((s) => s.status === 'swapped' || s.status === 'eased').length;
  const slow = limit === null ? 0 : slowStops(stops, limit);
  const tough = limit === null ? 0 : stops.filter((s) => isToughStop(s, limit)).length;
  const climbs = [slow > 0 && `${slow}곳은 쉬엄쉬엄 올라요`, tough > 0 && `${tough}곳은 걷기 힘들어요`].filter(Boolean).join(', ');
  const swapped = stops.filter((s) => s.status === 'swapped').length;
  const eased = changed - swapped;
  if (changed > 0) {
    if (swapped === stops.length) return `고른 ${stops.length}곳 모두 덜 힘든 곳으로 바꿨어요`;
    const parts = [swapped > 0 && `${swapped}곳은 바꾸고`, eased > 0 && `${eased}곳은 덜 걷는 길로`].filter(Boolean).join(', ');
    return `${parts}${eased > 0 ? ' 가요' : ' 나머지는 그대로 가요'}${climbs && `. ${climbs}`}`;
  }
  // 높이를 모르는 오르막도, 바꾸지 않고 두었으면 힘들 수 있다고 적는다.
  const kept = stops.filter((s) => s.status === 'forced_kept').length;
  if (!climbs && kept > 0) return `바꾼 곳 없이 가요. ${kept}곳은 힘들 수 있어요`;
  return climbs ? `바꾼 곳 없이 가요. ${climbs}` : '힘들어서 바꾼 곳은 없어요';
}

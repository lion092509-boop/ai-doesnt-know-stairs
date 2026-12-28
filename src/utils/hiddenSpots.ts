import { DEFAULT_LIMIT, judgeVisit, restText } from './climb';
import { isAreaPlace } from './firstPicks';
import { purposesOfBf, purposesOfSpot, sharesPurpose, type Purpose } from './purpose';
import { floorsText } from './floors';
import type { CompanionMode, Spot } from '../types';
import {
  type BfPlace,
  type ElevationResult,
  evaluateBfGradeForMode,
  evaluateSpotGradeForMode,
  getBfFloorBadge,
  getBfVerdictReason,
  haversineKm,
  isGenericPlaceWord,
  isPlannedOnly,
  normalizePlaceName,
  resolveBfElevation,
} from './bfPlaces';

export type FlatAlternative =
  | { kind: 'core'; id: string; name: string; km: number; spot: Spot }
  | { kind: 'bf'; id: string; name: string; km: number; bf: BfPlace };

/** A place left out of the default map and list, with what a visitor needs to decide. */
export interface HardPlace {
  key: string;
  name: string;
  floors: number | null;
  /** How the climb feels for the floor count the visitor gave. */
  effort: string | null;
  reason: string;
  bypassTip: string | null;
  /** Said instead of a tip where the stairs cannot be avoided. */
  noWayAround: string | null;
  genrank: { label: string; url: string; weekStart: string } | null;
  spot: Spot | null;
  bf: BfPlace | null;
  alternatives: FlatAlternative[];
}

type Elevations = Record<string, ElevationResult>;

const ALTERNATIVE_RADIUS_KM = 35;
/** Set back by this much when nothing proves the way in is flat. */
const UNPROVEN_KM = 30;
/** The public record proves a step-free entrance, not a flat way in. */
const ENTRANCE_ONLY_KM = 8;

const isProvenFlat = (alt: FlatAlternative) => alt.kind === 'core' && alt.spot.mobility.apartment_floors === 0;

/** 대신 갈 곳에 붙이는 말. 전국 자료는 입구 턱만 확인한 것이라 평지라고 하지 않는다. */
export const alternativeBadge = (alt: FlatAlternative) => (alt.kind === 'core' ? floorsText(alt.spot.mobility) : getBfFloorBadge(alt.bf));
/** A place visited for the same reason wins over one up to this much closer. */
const SAME_PURPOSE_KM = 30;

/** Registered as barrier-free, but nobody swaps a sightseeing stop for one of these. */
const NOT_AN_ALTERNATIVE = new Set([
  '퍼블릭골프장', '눈썰매장', '스키장', '번지점프장', '자동차경주장', '컨벤션센터', '대형레저시설',
  '카지노', '파라다이스카지노', '세븐럭카지노', '대형기념관/묘역', '글램핑코리아(캠핑)', '워터파크',
]);

/** A single tree is no destination, and Changdeokgung's rear garden is hilly despite its step-free record. */
const NOT_A_DESTINATION = /나무$|^후원$|유람선$/;

export function isHiddenSpot(spot: Spot, mode: CompanionMode, limit?: number): boolean {
  return evaluateSpotGradeForMode(spot, mode, limit) === 'trap';
}

export function isHiddenBf(place: BfPlace, mode: CompanionMode, elev?: ElevationResult, limit?: number): boolean {
  return evaluateBfGradeForMode(place, mode, elev, limit) === 'trap';
}

export function findFlatAlternatives(
  origin: { lat: number; lng: number; norm: string; purposes: Purpose[] },
  spots: Spot[],
  bfList: BfPlace[],
  mode: CompanionMode,
  elevations: Elevations,
  count = 2,
  limit?: number
): FlatAlternative[] {
  // A stand-in has to be flat for anyone, so it is judged without the visitor's own floor count.
  // Someone who climbs one floor at most also needs a step-free way in.
  const flatMode = limit !== undefined && limit <= 1 ? 'wheelchair' : mode;
  const candidates: (FlatAlternative & { cost: number })[] = [];
  const farCore: (FlatAlternative & { cost: number })[] = [];
  const coreNorms = new Set<string>();

  for (const spot of spots) {
    coreNorms.add(normalizePlaceName(spot.name));
    spot.aliases.forEach((a) => coreNorms.add(normalizePlaceName(a)));
    if (normalizePlaceName(spot.name) === origin.norm) continue;
    if (evaluateSpotGradeForMode(spot, flatMode) !== 'safe') continue;
    const km = haversineKm(origin, spot.coords);
    // Audited, AI-ranked and hand-checked places win over an obscure hall that is slightly closer.
    const entry = { kind: 'core' as const, id: spot.id, name: spot.name, km, spot, cost: km - 12 + (spot.mobility.apartment_floors === 0 ? 0 : UNPROVEN_KM) - (sharesPurpose(origin.purposes, purposesOfSpot(spot)) ? SAME_PURPOSE_KM : 0) };
    (km <= ALTERNATIVE_RADIUS_KM ? candidates : farCore).push(entry);
  }

  for (const bf of bfList) {
    if (!bf.described || coreNorms.has(bf.normName) || bf.normName === origin.norm) continue;
    if (NOT_AN_ALTERNATIVE.has(bf.cat) || NOT_A_DESTINATION.test(bf.name) || isPlannedOnly(bf.name)) continue;
    if (evaluateBfGradeForMode(bf, flatMode, elevations[bf.id]) !== 'safe') continue;
    const km = haversineKm(origin, bf);
    if (km > ALTERNATIVE_RADIUS_KM) continue;
    candidates.push({ kind: 'bf', id: bf.id, name: bf.name, km, bf, cost: km + ENTRANCE_ONLY_KM + (isAreaPlace(bf) ? -12 : bf.genrank ? -10 : bf.cat === '기타전시/박물관' ? 12 : 0) - (sharesPurpose(origin.purposes, purposesOfBf(bf)) ? SAME_PURPOSE_KM : 0) });
  }

  const byCost = (a: { cost: number }, b: { cost: number }) => a.cost - b.cost;
  const picked: FlatAlternative[] = [];
  const names = new Set<string>();
  for (const { cost: _cost, ...alt } of [...candidates.sort(byCost), ...farCore.sort(byCost)]) {
    const norm = normalizePlaceName(alt.name);
    if (names.has(norm)) continue;
    // 가까운 곳이 하나라도 있으면 먼 곳으로 자리를 채우지 않는다.
    if (picked.length > 0 && alt.km > ALTERNATIVE_RADIUS_KM) break;
    names.add(norm);
    picked.push(alt);
    if (picked.length >= count) break;
  }
  return picked.sort((a, b) => Number(isProvenFlat(b)) - Number(isProvenFlat(a)));
}

function describeSpot(spot: Spot, limit: number | null): Omit<HardPlace, 'alternatives'> {
  return {
    key: `core:${spot.id}`,
    name: spot.name,
    floors: spot.mobility.apartment_floors,
    effort: limit === null ? null : restText(judgeVisit(spot, limit)),
    reason: spot.mobility.stairs_note,
    bypassTip: spot.mobility.can_bypass ? spot.mobility.bypass_tip : null,
    noWayAround: spot.mobility.can_bypass ? null : spot.mobility.bypass_tip,
    genrank: {
      label: `${spot.genrank.category_label} ${spot.genrank.category_rank}위`,
      url: spot.genrank.url,
      weekStart: spot.genrank.week_start,
    },
    spot,
    bf: null,
  };
}

function describeBf(bf: BfPlace, elevation?: ElevationResult, limit?: number): Omit<HardPlace, 'alternatives'> {
  const elev = resolveBfElevation(bf, elevation);
  const floors = elev && elev.estFloors >= 3 ? elev.estFloors : null;
  return {
    key: `bf:${bf.id}`,
    name: bf.name,
    floors,
    effort: null,
    reason: bf.climb
      ? bf.climb.note
      : floors !== null
        ? '입구 주변 오르막이 이만큼 이어져요'
        : bf.flags.entrance
          ? getBfVerdictReason(bf, elev, limit) || '편의시설이 부족해요'
          : '턱 없는 출입구가 확인되지 않았어요',
    bypassTip: null,
    noWayAround: null,
    genrank: bf.genrank ? { label: `${bf.genrank.category} ${bf.genrank.rank}위`, url: bf.genrank.url, weekStart: bf.genrank.weekStart } : null,
    spot: null,
    bf,
  };
}

/** The place a search is most likely about, when that place is a hard climb. */
export function findSearchWarning(
  query: string,
  spots: Spot[],
  bfList: BfPlace[],
  mode: CompanionMode,
  elevations: Elevations,
  limit: number = DEFAULT_LIMIT
): HardPlace | null {
  const q = normalizePlaceName(query);
  if (q.length < 2 || isGenericPlaceWord(q)) return null;

  const matchScore = (names: string[]): number =>
    Math.max(...names.map((n) => (n === q ? 3 : n.startsWith(q) ? 2 : n.includes(q) ? 1 : 0)));

  let bestSpot: { spot: Spot; score: number } | null = null;
  const coreNorms = new Set<string>();
  for (const spot of spots) {
    const names = [spot.name, ...spot.aliases].map(normalizePlaceName);
    names.forEach((n) => coreNorms.add(n));
    const score = matchScore(names);
    if (score === 0) continue;
    if (!isHiddenSpot(spot, mode, limit) && (mode === 'wheelchair' || judgeVisit(spot, limit).kind !== 'rest')) continue;
    if (!bestSpot || score > bestSpot.score || (score === bestSpot.score && spot.ai_rank < bestSpot.spot.ai_rank)) {
      bestSpot = { spot, score };
    }
  }

  let bestBf: { bf: BfPlace; score: number } | null = null;
  for (const bf of bfList) {
    if (coreNorms.has(bf.normName)) continue;
    const match = matchScore([bf.normName]);
    // 높이의 근거가 있는 곳을 먼저 알린다. '갓바위'로 찾으면 '팔공산 갓바위'가 나온다.
    const score = match + (bf.genrank ? 0.5 : 0) + (bf.climb ? 1.2 : 0);
    if (match < 1 || !isHiddenBf(bf, mode, elevations[bf.id], limit)) continue;
    if (!bestBf || score > bestBf.score) bestBf = { bf, score };
  }

  // 이름이 똑같은 갈 만한 곳이나 높이를 모르는 그 산이 있으면, 이름 일부만 같은 힘든 곳을 앞세우지 않는다.
  const exact = bfList.some((bf) => (bf.normName === q || (!bestSpot && !bestBf?.bf.climb && bf.heightUnknown && bf.normName.startsWith(q))) && !isHiddenBf(bf, mode, elevations[bf.id], limit));
  if (exact && Math.max(bestSpot?.score ?? 0, bestBf?.score ?? 0) < 3) return null;

  if (bestSpot && (!bestBf || bestSpot.score + 1 >= bestBf.score - (bestBf.bf.climb ? 1.2 : 0))) {
    const { spot } = bestSpot;
    const origin = { ...spot.coords, norm: normalizePlaceName(spot.name), purposes: purposesOfSpot(spot) };
    return { ...describeSpot(spot, mode === 'wheelchair' ? null : limit), alternatives: findFlatAlternatives(origin, spots, bfList, mode, elevations, 2, limit) };
  }
  if (bestBf) {
    const { bf } = bestBf;
    const origin = { lat: bf.lat, lng: bf.lng, norm: bf.normName, purposes: purposesOfBf(bf) };
    return {
      ...describeBf(bf, elevations[bf.id], mode === 'wheelchair' ? undefined : limit),
      alternatives: findFlatAlternatives(origin, spots, bfList, mode, elevations, 2, limit),
    };
  }
  return null;
}

/** AI-ranked places dropped for their climb (not for missing paperwork), most recommended first. */
export function listLeftOutFamous(
  scopedSpots: { spot: Spot; scopeAiRank: number }[],
  scopedBf: BfPlace[],
  allSpots: Spot[],
  bfList: BfPlace[],
  mode: CompanionMode,
  elevations: Elevations,
  limit: number = DEFAULT_LIMIT
): HardPlace[] {
  const core = scopedSpots
    .filter(({ spot }) => isHiddenSpot(spot, mode, limit))
    .sort((a, b) => a.scopeAiRank - b.scopeAiRank)
    .map(({ spot }) => ({
      ...describeSpot(spot, mode === 'wheelchair' ? null : limit),
      alternatives: findFlatAlternatives(
        { ...spot.coords, norm: normalizePlaceName(spot.name), purposes: purposesOfSpot(spot) },
        allSpots, bfList, mode, elevations, 1, limit
      ),
    }));
  const extra = scopedBf
    .filter((bf) => bf.genrank !== null && isHiddenBf(bf, mode, elevations[bf.id], limit))
    .map((bf) => ({ bf, info: describeBf(bf, elevations[bf.id], mode === 'wheelchair' ? undefined : limit) }))
    .filter(({ info }) => info.floors !== null)
    .sort((a, b) => (a.bf.genrank?.rank || 999) - (b.bf.genrank?.rank || 999))
    .map(({ bf, info }) => ({
      ...info,
      alternatives: findFlatAlternatives(
        { lat: bf.lat, lng: bf.lng, norm: bf.normName, purposes: purposesOfBf(bf) },
        allSpots, bfList, mode, elevations, 1, limit
      ),
    }));
  return [...core, ...extra];
}

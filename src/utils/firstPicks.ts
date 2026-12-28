import type { CompanionMode, Spot } from '../types';
import aiPicksRaw from '../data/aiPicks.json';
import areaPlacesRaw from '../data/areaPlaces.json';
import { type Climb, evaluateSpotGradeForMode, haversineKm } from './bfPlaces';
import { type Visit, climbVerdict, judgeClimb, judgeSlope, judgeVisit } from './climb';
import { shortCategory } from './genrankLabel';
import { type Purpose, purposesOfBf, purposesOfSpot, sharesPurpose } from './purpose';

export const PICK_COUNT = 4;

/** 전국 무장애 자료에서 고른 평지. scripts/build-area-places.py가 만든다. */
export interface AreaPlace {
  /** bfPlaces.json에 적힌 이름과 위도. 이름이 같은 곳이 있어 둘 다 본다. */
  name: string;
  lat: number;
  lng: number;
  label: string;
  cat: string;
  /** 언덕이면 근거 있는 층수가 있다. 없으면 평지다. */
  climb?: Climb;
  /** 입구 주변 지형으로 어림한 완만한 오르막의 층수. */
  slope?: number;
  /** GenRank 분야와 순위 */
  rank?: [string, number];
  /** 출입구를 따로 확인한 자료의 주소. 없으면 한국문화정보원 자료다. */
  basis?: string;
  text: string;
  /** 쓸 수 있는 사진을 찾지 못했으면 없다. */
  photo?: string;
  /** 자르면 안 되는 사진 */
  whole?: boolean;
  author?: string;
  license?: string;
  licenseUrl?: string;
  photoUrl?: string;
}

const AREA_PLACES = areaPlacesRaw as unknown as Record<string, AreaPlace[]>;

const AREA_PLACE_KEYS = new Set(Object.values(AREA_PLACES).flatMap((list) => list.map((p) => `${p.name}|${p.lat}`)));

/** 붙여 쓴 원자료 이름을 읽기 좋게 고친 이름. */
export const areaPlaceLabel = (p: { name: string; lat: number }) =>
  Object.values(AREA_PLACES).flat().find((a) => a.name === p.name && a.lat === p.lat)?.label;

/** 첫 화면에서 권하는 곳인지. */
export const isAreaPlace = (p: { name: string; lat: number }) => AREA_PLACE_KEYS.has(`${p.name}|${p.lat}`);

/**
 * 하루에 함께 돌 만큼 가까운 곳끼리 묶었다. region은 지도의 지역 이름, spots는 그 안의 GenRank 명소다.
 * wide는 이웃 도시의 장소도 섞인 지역, steep은 걸어 오르기 힘들어 추천에서 뺐다고 알려 줄 명소다.
 */
export const PICK_AREAS: Record<string, { region: string; spots: string[]; wide?: boolean; steep?: string }> = {
  서울: { region: '서울', spots: ['01', '02', '03', '05', '06', '08', '10', '13'], steep: '02' },
  수원: { region: '경기', spots: ['17', '18'], wide: true, steep: '18' },
  인천: { region: '경기', spots: [] },
  강릉: { region: '강원', spots: ['24'] },
  대전: { region: '충청', spots: ['43'], wide: true },
  대구: { region: '경북', spots: [] },
  경주: { region: '경북', spots: ['25', '26', '27'] },
  부산: { region: '부산·경남', spots: ['31', '32', '33', '35', '36'], steep: '32' },
  제주: { region: '제주', spots: ['44', '45', '47', '48'], steep: '44' },
};

/** 지도를 그 도시에 맞춰 열 때 볼 자리. 권한 곳(picks)이 있으면 모두 들어오게 하고, 없으면 멀리 떨어진 곳은 뺀다. */
export function areaView(area: string, spots: Spot[], picks: FirstPick[]): { name: string; at: [number, number][] } {
  if (picks.length > 1) return { name: area, at: picks.map(pickAt).map(({ lat, lng }) => [lat, lng]) };
  const all = [
    ...AREA_PLACES[area].map((p) => ({ lat: p.lat, lng: p.lng })),
    ...spots.filter((s) => PICK_AREAS[area].spots.includes(s.id.replace('spot-', ''))).map((s) => s.coords),
  ];
  const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const center = { lat: middle(all.map((p) => p.lat)), lng: middle(all.map((p) => p.lng)) };
  return { name: area, at: all.filter((p) => haversineKm(center, p) <= 15).map((p) => [p.lat, p.lng]) };
}

/** 이 장소들이 모두 한 도시의 추천이면 그 도시 이름. */
export function sharedArea(places: { spot?: Spot; bf?: { name: string; lat: number } }[]): string | null {
  const found = Object.keys(PICK_AREAS).find((area) =>
    places.every(({ spot, bf }) =>
      spot ? PICK_AREAS[area].spots.includes(spot.id.replace('spot-', '')) : AREA_PLACES[area].some((p) => p.name === bf?.name && p.lat === bf.lat)
    )
  );
  return found ?? null;
}

export interface FirstPick {
  id: string;
  label: string;
  visit: Visit;
  /** GenRank 명소면 spot, 전국 자료에서 고른 곳이면 place가 있다. */
  spot?: Spot;
  place?: AreaPlace;
  /** GenRank 순위에 없는 AI 추천이면, 우리가 센 10주 동안의 추천 횟수. */
  times?: number;
  /** 힘들어서 뺀 명소 대신 넣은 곳이면 그 명소 이름. */
  insteadOf?: string;
}

export const pickAt = ({ spot, place }: FirstPick): { lat: number; lng: number } => {
  const { lat, lng } = spot?.coords ?? place!;
  return { lat, lng };
};

/** 사진 위에 적는 AI 추천 순위. */
export function rankText({ spot, place, times }: FirstPick): string | null {
  if (times) return `AI가 ${times}번 추천`;
  const rank = spot ? [spot.genrank.category_label, spot.genrank.category_rank] as const : place?.rank;
  return rank ? `AI 추천 ${shortCategory(rank[0])} ${rank[1]}위` : null;
}

/** 전국 자료에서 고른 곳을 이 층수로 어떻게 가는지. */
const visitPlace = ({ climb, slope }: AreaPlace, limit: number): Visit =>
  climb ? judgeClimb(climb.floors, limit) : slope ? judgeSlope(slope, limit) : { kind: 'flat', goes: null };

type SpotPick = FirstPick & { spot: Spot };

/** 덜 걷는 길로 가도 오르막이 남거나, 남는지 확인하지 못한 곳. */
export const climbLeft = (spot: Spot) => spot.mobility.bypass_climb !== 'none';

export const isPicked = (p: { name: string; lat: number }, { place }: FirstPick) =>
  place !== undefined && p.name === place.name && p.lat === place.lat;

/** 대표 명소에서 이보다 멀면 하루에 함께 돌기 어렵다. */
const FAR_KM = 30;

const byAiRank = (a: SpotPick, b: SpotPick) => a.spot.ai_rank - b.spot.ai_rank;

const purposesOf = ({ spot, place }: FirstPick): Purpose[] => (spot ? purposesOfSpot(spot) : place ? purposesOfBf(place) : []);

/** 두 목록에서 번갈아 하나씩 붙인다. 한 화면에 같은 이유로 가는 곳이 몰리지 않게 고른다. */
function addFlats(order: FirstPick[], ...lists: FirstPick[][]): void {
  for (let turn = 0; lists.some((list) => list.length > 0); turn++) {
    const list = lists[turn % lists.length];
    if (list.length === 0) continue;
    const seen = order.slice(order.length - (order.length % PICK_COUNT)).flatMap(purposesOf);
    const fresh = list.findIndex((pick) => !sharesPurpose(seen, purposesOf(pick)));
    order.push(...list.splice(Math.max(fresh, 0), 1));
  }
}

/**
 * 이 층수로 갈 만한 곳을 권할 순서대로. 오를 수 있는 높은 곳이 먼저고, 전국 자료의 평지와 GenRank 평지를 번갈아 넣는다.
 * 대표 명소에서 먼 언덕은 하루에 함께 돌기 어려워 맨 뒤에 둔다.
 * 덜 걷는 길로 가도 오르막이 남는 곳도 뒤지만, 높이를 모르는 곳은 첫 화면 넷째 자리에 둔다.
 */
export function firstPicks(area: string, spots: Spot[], mode: CompanionMode, limit: number): FirstPick[] {
  const wheels = mode === 'wheelchair' || mode === 'stroller';
  const all = PICK_AREAS[area].spots.flatMap((n): SpotPick[] => {
    const spot = spots.find((s) => s.id === `spot-${n}`);
    return spot ? [{ id: spot.id, label: spot.name, spot, visit: judgeVisit(spot, limit) }] : [];
  });
  const nationwide = AREA_PLACES[area].map(
    (place): FirstPick => ({
      id: `${place.name}|${place.lat}`,
      label: place.label,
      place,
      visit: visitPlace(place, limit),
    })
  );
  const height = ({ spot, place }: FirstPick) => spot?.mobility.apartment_floors ?? place?.climb?.floors ?? 0;
  const anchor = spots.find((s) => s.id === `spot-${PICK_AREAS[area].steep}`)?.coords;
  const isFar = ({ spot, place }: FirstPick) => {
    const at = spot?.coords ?? place;
    return Boolean(anchor && at && haversineKm(anchor, at) > FAR_KM);
  };
  const allClimbs = wheels
    ? []
    : [...all, ...nationwide]
        .filter((pick) => height(pick) > 0 && (pick.visit.kind === 'walk' || pick.visit.kind === 'rest'))
        .sort((a, b) => height(b) - height(a));
  const climbs = allClimbs.filter((pick) => !isFar(pick));
  const ways = wheels || limit < 2 ? [] : all.filter(({ visit }) => visit.kind === 'way').sort(byAiRank);
  const easyWays = ways.filter(({ spot }) => !climbLeft(spot));
  const flats = all
    .filter(({ spot }) => spot.mobility.apartment_floors === 0 && (!wheels || evaluateSpotGradeForMode(spot, mode) === 'safe'))
    .sort(byAiRank);
  const order: FirstPick[] = [...climbs.slice(0, 2), ...easyWays];
  addFlats(order, nationwide.filter(({ place }) => !place?.climb), flats);
  order.splice(PICK_COUNT, 0, ...climbs.slice(2));
  const left = ways.filter(({ spot }) => climbLeft(spot));
  const unknown = left.filter(({ spot }) => spot.mobility.apartment_floors === null);
  order.splice(PICK_COUNT - 1, 0, ...unknown);
  return [...order, ...left.filter((pick) => !unknown.includes(pick)), ...allClimbs.filter(isFar)];
}

/** GenRank에서 AI가 추천한 곳 중 골라 둔 목록. 사진과 계단 자료가 있는 곳만 있다. 순위에 없는 곳은 우리가 센 추천 횟수를 함께 적는다. */
const AI_PICKS = aiPicksRaw as unknown as { week: string; areas: Record<string, (string | [string, number])[]> };
export const AI_WEEK = AI_PICKS.week;

/** AI 추천이 이보다 적은 지역은 비교해서 보여 주지 않는다. */
const MIN_AI = 3;

export interface AiSwap {
  /** AI가 추천한 곳과, 이 층수로는 걸어 오르기 힘든지. */
  ai: { pick: FirstPick; hard: boolean }[];
  /** 힘든 곳만 바꾼 결과. */
  ours: FirstPick[];
}

/** 걸어 올라야 제대로 보는 곳은 덜 걷는 길이 있어도 바꾼다. */
function isHard({ spot, visit }: FirstPick, limit: number): boolean {
  if (visit.kind === 'swap') return true;
  const floors = spot?.mobility.apartment_floors;
  return visit.kind === 'way' && Boolean(floors) && climbVerdict(floors!, limit) === 'hard';
}

/** AI가 추천한 곳에서 힘든 곳만 바꾼다. 바꿀 곳은 다음 순위에서 먼저 찾고, 없으면 pool의 평지부터 채운다. */
export function swapHard(area: string, spots: Spot[], limit: number, pool: FirstPick[]): AiSwap | null {
  const listed = (AI_PICKS.areas[area] ?? []).flatMap((entry): FirstPick[] => {
    const [key, times] = typeof entry === 'string' ? [entry] : entry;
    const spot = spots.find((s) => s.id === key);
    if (spot) return [{ id: spot.id, label: spot.name, spot, visit: judgeVisit(spot, limit), times }];
    const place = AREA_PLACES[area].find((p) => p.name === key);
    return place ? [{ id: `${place.name}|${place.lat}`, label: place.label, place, visit: visitPlace(place, limit), times }] : [];
  });
  if (listed.length < MIN_AI) return null;
  const top = listed.slice(0, PICK_COUNT);
  const used = new Set(top.map((p) => p.id));
  const flatFirst = [...pool.filter((p) => p.visit.kind === 'flat'), ...pool.filter((p) => p.visit.kind !== 'flat')];
  const spare = [...listed.slice(PICK_COUNT), ...flatFirst].filter((p) => !used.has(p.id) && !isHard(p, limit));
  const next = () => {
    const pick = spare.shift();
    if (pick) used.add(pick.id);
    return pick;
  };
  const ai = top.map((pick) => ({ pick, hard: isHard(pick, limit) }));
  const ours = ai.flatMap(({ pick, hard }) => {
    if (!hard) return [pick];
    const found = next();
    return found ? [{ ...found, insteadOf: pick.label }] : [];
  });
  while (ours.length < PICK_COUNT && spare.length) ours.push(next()!);
  return { ai, ours };
}

/** 목록을 4곳씩 넘긴다. 본 곳이 다시 나오지 않게, 마지막 쪽은 남은 곳만 보여 준다. */
export const pickPage = (pool: FirstPick[], start: number): FirstPick[] => pool.slice(start, start + PICK_COUNT);

/** 다음 쪽의 시작. 한 곳만 남으면 처음으로 돌아간다. */
export const nextPage = (pool: FirstPick[], start: number): number =>
  pool.length - (start + PICK_COUNT) > 1 ? start + PICK_COUNT : 0;

/** 걸어 오르기 힘들어 추천에서 뺀 명소. 고른 층수로 갈 만하면 없다. 이미 권한 곳이면 카드에 나오므로 빼 둔다. */
export function steepNote(area: string, spots: Spot[], picks: FirstPick[], limit: number): { spot: Spot; floors: number } | null {
  const spot = spots.find((s) => s.id === `spot-${PICK_AREAS[area].steep}`);
  if (!spot?.mobility.apartment_floors || limit < 1 || picks.some((p) => p.spot === spot)) return null;
  const floors = spot.mobility.apartment_floors;
  return climbVerdict(floors, limit) === 'hard' ? { spot, floors } : null;
}

/** 전국 자료는 출입구만 확인하므로 안쪽 계단까지 없다고 말하지 않는다. */
export function visitText({ visit: { kind, goes }, place }: FirstPick): string {
  if (place?.slope) return `완만 ${place.slope}층${goes && goes > 1 ? ', 쉬엄쉬엄' : ''}`;
  if (kind === 'flat') return place ? '입구 턱 없음' : '계단 없이 봐요';
  if (kind === 'way') return '덜 걷는 길로 가요';
  return goes && goes > 1 ? '쉬엄쉬엄 올라요' : '편하게 올라요';
}

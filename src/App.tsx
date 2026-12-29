import { FloorQuestion } from './components/FloorQuestion';
import { FirstPicks } from './components/FirstPicks';
import { StatusNotice } from './components/StatusNotice';
import { StairMentions, WeekRanks } from './components/WeekRanks';
import { climbLeft, PICK_AREAS, PICK_COUNT, type FirstPick, areaPlaceLabel, areaView, firstPicks, isPicked, nextPage, pickAt, pickPage, steepNote, swapHard } from './utils/firstPicks';
import { FacilityTags } from './components/FacilityTags';
import { DEFAULT_LIMIT, MAX_LIMIT, climbVerdict, limitText, parseLimit, readSavedLimit, saveLimit } from './utils/climb';
import { drawnFloors, floorsText } from './utils/floors';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, ExternalLink, Footprints, Map as MapIcon, MapPin, Search, Type, X } from 'lucide-react';
import spotsRaw from './data/spots.json';
import auditRaw from './data/audit.json';
import type { AuditData, CompanionMode, Spot } from './types';
import { SpotDetailModal } from './components/SpotDetailModal';
import { EvidenceSection } from './components/EvidenceSection';
import { shortCategory } from './utils/genrankLabel';
import { useSessionState } from './utils/sessionState';
import { useOffline } from './utils/useOffline';
import { PasteCheckerView } from './components/PasteCheckerModal';
import { MiniTerrainSvg } from './components/MiniTerrainSvg';
import { type ExploreFilter, SpotMapView } from './components/SpotMapView';
import { LeftOutBar, SearchWarningCard } from './components/HardPlaceNotices';
import {
  type FlatAlternative,
  type HardPlace,
  findFlatAlternatives,
  findSearchWarning,
  isHiddenBf,
  isHiddenSpot,
  listLeftOutFamous,
} from './utils/hiddenSpots';
import { purposesOfBf, purposesOfSpot } from './utils/purpose';
import {
  COURSE_PRESETS,
  MAX_COURSE_STOPS,
  type CoursePlace,
  bfToCoursePlace,
  spotToCoursePlace,
} from './utils/courseEngine';
import {
  type BfPlace,
  type ElevationResult,
  type LivePlaceResult,
  evaluateBfGradeForMode,
  evaluateSpotGradeForMode,
  fetchBatchElevations,
  getBfFloorBadge,
  getBfTerrainSummary,
  getBfVerdictReason,
  isOuting,
  loadBfPlaces,
  lookupLiveKoreanPlaces,
  matchesRegionFilter,
  normalizePlaceName,
  resolveBfElevation,
  searchBfPlaces,
} from './utils/bfPlaces';
import { formatWeek } from './utils/week';

/** 전국 자료가 오기 전에는 묶음 자리가 정해지지 않아 이름표를 띄우지 않는다. */
const NO_CLIMBS: never[] = [];
const NO_PLACES: CoursePlace[] = [];

const heightLabel = ({ spot, place }: FirstPick): string => {
  const floors = spot?.mobility.apartment_floors ?? place?.climb?.floors;
  return floors ? `${floors}층 높이` : '계단이 있어요';
};
const SPOTS = spotsRaw as Spot[];
const AUDIT = auditRaw as AuditData;

/** 코스 화면을 처음 열면 보이는 예시. 직접 고르면 비운다. */
const EXAMPLE_COURSE: CoursePlace[] = COURSE_PRESETS[0].spotIds
  .map((id) => SPOTS.find((s) => s.id === id))
  .filter((s): s is Spot => Boolean(s))
  .map(spotToCoursePlace);

const COMPANION_MODES: { id: CompanionMode; label: string }[] = [
  { id: 'knee', label: '무릎 약한 부모님' },
  { id: 'wheelchair', label: '휠체어 · 유모차' },
];

const VALID_MODES = new Set<CompanionMode>(['knee', 'wheelchair', 'stroller', 'short_walk']);
const REGIONS = ['전체', '서울', '경기', '강원', '경북', '부산·경남', '전라', '충청', '제주'];

function getModeScore(spot: Spot, mode: CompanionMode): number {
  if (mode === 'wheelchair' || mode === 'stroller') {
    return spot.scores.wheelchair * 0.65 + spot.scores.stroller * 0.35;
  }
  if (mode === 'knee' || mode === 'short_walk') return spot.scores.knee;
  return spot.genrank.score;
}

/** first는 층수 질문 다음에 뜨는 3곳, rank는 지도와 목록, paste는 코스. */
type Tab = 'first' | 'rank' | 'paste';

/** 뒤로가기로 되돌릴 화면. */
interface Screen {
  tab: Tab;
  view: 'grid' | 'map';
  spot: string | null;
  region: string;
  mapArea: string | null;
  area: string;
  pickStart: number;
  query: string;
}

function readInitialUrlState() {
  if (typeof window === 'undefined') {
    return {
      mode: 'knee' as CompanionMode,
      region: '전체',
      spot: null as Spot | null,
      tab: 'first' as Tab,
      view: 'map' as 'grid' | 'map',
      limit: DEFAULT_LIMIT,
      ask: false,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const m = params.get('mode') as CompanionMode | null;
  const r = params.get('region');
  const s = params.get('spot');
  const t = params.get('tab');
  const v = params.get('view');
  const normalizedMode: CompanionMode =
    m === 'stroller' ? 'wheelchair' : m === 'short_walk' ? 'knee' : m && VALID_MODES.has(m) ? m : 'knee';
  const initMode: CompanionMode = normalizedMode;
  const initRegion = r && REGIONS.includes(r) ? r : '전체';
  const initSpot = s ? SPOTS.find((sp) => sp.id === s || sp.name === s) || null : null;
  const initTab: Tab =
    t === 'paste' ? 'paste' : ['spot', 'view', 'region'].some((key) => params.has(key)) ? 'rank' : 'first';
  const initView: 'grid' | 'map' = v === 'grid' ? 'grid' : 'map';
  const linkedLimit = parseLimit(params.get('floors'));
  return {
    mode: initMode,
    region: initRegion,
    spot: initSpot,
    tab: initTab,
    view: initView,
    limit: linkedLimit ?? readSavedLimit() ?? DEFAULT_LIMIT,
    // 특정 장소나 화면으로 들어온 링크는 질문으로 가리지 않는다.
    ask: !['floors', 'spot', 'tab', 'view', 'mode', 'region'].some((key) => params.has(key)),
  };
}

/** 새로고침하거나 다른 사이트에서 돌아왔을 때, 보던 도시를 되찾는다. */
function readScreen(): Screen | null {
  const saved = typeof window === 'undefined' ? null : (window.history.state as Screen | null);
  return saved && saved.area in PICK_AREAS ? saved : null;
}

const NO_SWAPS: Record<string, CoursePlace> = {};
const NOTHING_KEPT = new Set<string>();

export default function App() {
  const initial = useMemo(() => readInitialUrlState(), []);
  const [reopened] = useState(readScreen);
  const [activeTab, setActiveTab] = useState<Tab>(initial.tab);
  const [area, setArea] = useState<string>(reopened?.area ?? Object.keys(PICK_AREAS)[0]);
  const [pickStart, setPickStart] = useState(reopened?.pickStart ?? 0);
  const [courseJump, setCourseJump] = useState(0);
  const [viewMode, setViewMode] = useState<'grid' | 'map'>(initial.view);
  const [mode, setMode] = useState<CompanionMode>(initial.mode);
  const [region, setRegion] = useState<string>(initial.region);
  /** 첫 화면에서 고른 도시. 지도를 그 도시에 맞춰 연다. */
  const [mapArea, setMapArea] = useState<string | null>(reopened?.mapArea ?? null);
  const [limit, setLimit] = useState<number>(initial.limit);
  // Wheels go by the entrance and the slope, not by the floor count.
  const terrainLimit = mode === 'wheelchair' ? undefined : limit;
  const onWheels = mode === 'wheelchair' || mode === 'stroller';
  /** 첫 화면에서 권하는 곳. */
  const { swapped, pool, picks } = useMemo(() => {
    const own = firstPicks(area, SPOTS, mode, limit);
    const swap = onWheels ? null : swapHard(area, SPOTS, limit, own);
    const seen = new Set([...(swap?.ours ?? []), ...(swap?.ai.map((a) => a.pick) ?? [])].map((p) => p.id));
    const all = [...(swap?.ours ?? []), ...own.filter((p) => !seen.has(p.id))];
    return { swapped: swap, pool: all, picks: pickPage(all, pickStart) };
  }, [area, mode, onWheels, limit, pickStart]);
  /** 첫 화면에서 지도를 열었으면 거기서 본 곳을 지도에도 띄운다. */
  const mapPicks = useMemo(() => {
    if (!mapArea || mapArea !== area || PICK_AREAS[mapArea].region !== region) return null;
    return { picks, hard: pickStart === 0 && swapped ? swapped.ai.filter((a) => a.hard).map((a) => a.pick) : [] };
  }, [mapArea, area, region, picks, pickStart, swapped]);
  const mapHome = useMemo(() => (mapPicks && mapArea ? areaView(mapArea, SPOTS, [...mapPicks.picks, ...mapPicks.hard]) : null), [mapArea, mapPicks]);
  const lastScreen = useRef<Screen | null>(null);
  const goingBack = useRef(false);
  const drawerPushed = useRef(false);
  const [asking, setAsking] = useState<boolean>(initial.ask);
  const [query, setQuery] = useState<string>('');
  const [largeText, setLargeText] = useState<boolean>(false);

  const [drawerSpot, setDrawerSpot] = useState<Spot | null>(initial.spot);
  const [returnToPaste, setReturnToPaste] = useState<boolean>(false);

  const [coursePlaces, setCoursePlaces] = useSessionState<CoursePlace[]>('stairs-course', EXAMPLE_COURSE);
  /** 첫 화면에서 힘든 곳 대신 넣은 곳. */
  const [firstSwaps, setFirstSwaps] = useSessionState<Record<string, CoursePlace>>('stairs-first-swaps', NO_SWAPS);
  /** 코스 화면에서 직접 바꾼 곳과, 힘들어도 그대로 두기로 한 곳. */
  const [manualSwaps, setManualSwaps] = useSessionState<Record<string, CoursePlace>>('stairs-manual-swaps', NO_SWAPS);
  const [keepOriginalUids, setKeepOriginalUids] = useSessionState<Set<string>>('stairs-kept', NOTHING_KEPT, (uids) => new Set(uids), (uids) => [...uids]);
  /** 층수를 올려 힘들지 않게 된 곳은 원래 장소로 되돌린다. */
  const courseSwaps = useMemo(
    () => Object.fromEntries(Object.entries(firstSwaps).filter(([uid]) => {
      const floors = coursePlaces.find((p) => p.uid === uid)?.floors;
      return !onWheels && (floors == null || climbVerdict(floors, limit) === 'hard');
    })),
    [firstSwaps, coursePlaces, limit, onWheels]
  );
  // 손대지 않은 예시는 방문자가 고른 곳으로 세지 않는다.
  const pickedPlaces = coursePlaces === EXAMPLE_COURSE ? NO_PLACES : coursePlaces;
  const coursePlaceUids = useMemo(
    () => new Set(pickedPlaces.map((p) => p.uid)),
    [pickedPlaces]
  );
  const handleToggleCoursePlace = (place: CoursePlace) => {
    setCoursePlaces((current) => {
      const prev = current === EXAMPLE_COURSE ? NO_PLACES : current;
      if (prev.some((p) => p.uid === place.uid)) {
        return prev.filter((p) => p.uid !== place.uid);
      }
      if (prev.length >= MAX_COURSE_STOPS) return prev;
      return [...prev, place];
    });
  };
  const [bfList, setBfList] = useState<BfPlace[]>([]);
  const [bfElevations, setBfElevations] = useState<Record<string, ElevationResult>>({});
  const [focusedBfPlace, setFocusedBfPlace] = useState<BfPlace | null>(null);
  const [listFilter, setListFilter] = useState<ExploreFilter>('all');
  const [listPageLimit, setListPageLimit] = useState<number>(24);
  const [, setLiveLookupQuery] = useState<string>('');
  const [liveResults, setLiveResults] = useState<LivePlaceResult[]>([]);
  const [liveLoading, setLiveLoading] = useState<boolean>(false);
  const [liveFailed, setLiveFailed] = useState<boolean>(false);
  const latestQuery = useRef(query);
  latestQuery.current = query;
  const [liveDone, setLiveDone] = useState<boolean>(false);

  // Lazy-load nationwide barrier-free places on mount so map & search reflect them immediately
  const [placesStatus, setPlacesStatus] = useState<'loading' | 'slow' | 'ready' | 'failed'>('loading');
  const [placesTry, setPlacesTry] = useState(0);
  const retryPlaces = () => setPlacesTry((n) => n + 1);
  const offline = useOffline();
  /** 추천한 곳을 눌렀는데 장소 자료가 늦거나 안 올 때의 안내. */
  const [waiting, setWaiting] = useState<'slow' | 'failed' | null>(null);
  const waitingFor = useRef<() => void>(() => {});
  useEffect(() => {
    let alive = true;
    // 다시 받기를 눌렀으면 바로 받는 중이라고 알린다.
    setPlacesStatus(placesTry > 0 ? 'slow' : 'loading');
    const slow = window.setTimeout(() => alive && setPlacesStatus('slow'), 3000);
    loadBfPlaces()
      .then((list) => {
        if (!alive) return;
        setBfList(list);
        setPlacesStatus('ready');
      })
      .catch(() => alive && setPlacesStatus('failed'))
      .finally(() => window.clearTimeout(slow));
    return () => {
      alive = false;
      window.clearTimeout(slow);
    };
  }, [placesTry]);

  /** 전국 장소를 기다려 다음 일을 한다. 늦으면 받는 중, 못 받으면 실패를 누른 버튼 위에 띄운다. */
  const withPlaces = async (next: (places: BfPlace[]) => void) => {
    waitingFor.current = () => withPlaces(next);
    const slow = window.setTimeout(() => setWaiting('slow'), 400);
    try {
      const places = await loadBfPlaces();
      setWaiting(null);
      setBfList(places);
      setPlacesStatus('ready');
      // 기다리는 사이 다른 화면으로 갔으면 끌고 가지 않는다.
      if (lastScreen.current?.tab === 'first') next(places);
    } catch {
      setWaiting('failed');
    } finally {
      window.clearTimeout(slow);
    }
  };

  useEffect(() => {
    document.body.classList.toggle('large-text', largeText);
  }, [largeText]);

  const scopedRankedSpots = useMemo(() => {
    const pool =
      region === '전체'
        ? [...SPOTS]
        : SPOTS.filter((s) => s.region === region || s.region.includes(region));

    const byAi = [...pool].sort((a, b) => a.ai_rank - b.ai_rank);
    const scopeAiRankMap = new Map<string, number>();
    byAi.forEach((sp, i) => scopeAiRankMap.set(sp.id, i + 1));

    const sorted = [...pool];
    sorted.sort((a, b) => {
      const diff = getModeScore(b, mode) - getModeScore(a, mode);
      if (diff !== 0) return diff;
      return a.ai_rank - b.ai_rank;
    });

    return sorted.map((spot, idx) => ({
      spot,
      scopeAiRank: scopeAiRankMap.get(spot.id) || spot.ai_rank,
      displayRank: idx + 1,
    }));
  }, [mode, region]);

  const filteredSpots = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return scopedRankedSpots;
    return scopedRankedSpots.filter(({ spot }) => {
      return (
        spot.name.toLowerCase().includes(q) ||
        (spot.aliases || []).some((a) => a.toLowerCase().includes(q)) ||
        spot.region.toLowerCase().includes(q) ||
        spot.mobility.terrain_tag.toLowerCase().includes(q)
      );
    });
  }, [scopedRankedSpots, query]);

  const coreAllNorms = useMemo(() => {
    const s = new Set<string>();
    SPOTS.forEach((spot) => {
      s.add(normalizePlaceName(spot.name));
      (spot.aliases || []).forEach((a) => s.add(normalizePlaceName(a)));
    });
    return s;
  }, []);

  const scopedBfPlaces = useMemo(() => {
    if (bfList.length === 0) return [];
    const q = query.trim();
    const base =
      q.length >= 1
        ? searchBfPlaces(q, bfList, coreAllNorms, region, 200)
        : bfList.filter((p) => p.described && !coreAllNorms.has(p.normName) && matchesRegionFilter(p.sido, region));

    if (q.length >= 1) return base;

    // Sort nationwide places to match selected companion mode
    const scorePlace = (p: BfPlace): number => {
      if (mode === 'wheelchair' || mode === 'stroller') {
        return (
          (p.isIndoor ? 45 : 0) +
          (p.flags.entrance ? 40 : -60) +
          (p.flags.wheelchair ? 35 : 0) +
          (p.flags.restroom ? 30 : 0) +
          (p.flags.parking ? 18 : 0) +
          (p.genrank ? 20 : 0)
        );
      }
      // knee: flat & safe first, balanced outdoor/indoor, then GenRank-recognized places
      const isSafe = p.flags.entrance && p.accessScore >= 3 ? 60 : 0;
      return isSafe + p.accessScore * 12 + (p.genrank ? 35 : 0) + (p.flags.parking ? 8 : 0);
    };

    return [...base].sort((a, b) => scorePlace(b) - scorePlace(a));
  }, [bfList, query, coreAllNorms, region, mode, limit]);

  // Hard climbs leave the default map and list; search and the fold-out bar still reach them.
  const shownSpots = useMemo(
    () => filteredSpots.filter(({ spot }) => !isHiddenSpot(spot, mode, limit)),
    [filteredSpots, mode, limit]
  );
  const shownBfPlaces = useMemo(
    () => scopedBfPlaces.filter((p) => !isHiddenBf(p, mode, bfElevations[p.id], limit) && (query.trim() !== '' || isOuting(p))),
    [scopedBfPlaces, query, mode, limit, bfElevations]
  );
  const searchWarning = useMemo(
    () => findSearchWarning(query, SPOTS, bfList, mode, bfElevations, limit),
    [query, bfList, mode, limit, bfElevations]
  );
  const leftOutPlaces = useMemo(
    () =>
      query.trim()
        ? []
        : listLeftOutFamous(scopedRankedSpots, scopedBfPlaces, SPOTS, bfList, mode, bfElevations, limit),
    [query, scopedRankedSpots, scopedBfPlaces, bfList, mode, limit, bfElevations]
  );

  // The warned place keeps exactly one pin so people can see where it is.
  const mapSpots = useMemo(() => {
    const warned = searchWarning?.spot;
    if (!warned || shownSpots.some(({ spot }) => spot.id === warned.id)) return shownSpots;
    return [...shownSpots, { spot: warned, scopeAiRank: warned.ai_rank, displayRank: shownSpots.length + 1 }];
  }, [shownSpots, searchWarning]);
  const mapBfPlaces = useMemo(
    () => (searchWarning?.bf ? [...shownBfPlaces, searchWarning.bf] : shownBfPlaces),
    [shownBfPlaces, searchWarning]
  );

  const mapClimbs = useMemo(
    () => {
      const chosen = mapPicks?.picks ?? [];
      const hardPicks = mapPicks?.hard ?? [];
      const isChosen = (at: { name: string; lat: number }) => [...chosen, ...hardPicks].some((p) => (p.spot ? p.spot.name === at.name : isPicked(at, p)));
      return [
      ...hardPicks.map((pick) => ({ spot: pick.spot, pick, name: pick.label, ...pickAt(pick), label: heightLabel(pick), tone: 'hard' as const })),
      ...chosen.map((pick) => ({ spot: pick.spot, pick, name: pick.label, ...pickAt(pick), label: pick.spot && pick.visit.kind === 'way' && climbLeft(pick.spot) ? '오르막 남음' : '', tone: 'pick' as const })),
      ...[...scopedRankedSpots].sort((a, b) => a.spot.ai_rank - b.spot.ai_rank).flatMap(({ spot }) => {
        const floors = spot.mobility.apartment_floors;
        if (!floors || spot.mobility.hike || isChosen({ name: spot.name, lat: spot.coords.lat })) return [];
        const verdict = mode === 'wheelchair' || mode === 'stroller' ? 'hard' : climbVerdict(floors, limit);
        return verdict === 'easy' ? [] : [{ spot, name: spot.name, ...spot.coords, label: `${floors}층 높이`, tone: verdict === 'hard' ? 'hard' as const : 'rest' as const }];
      }),
      // 전국 지도에는 대표 명소만 띄운다. 지역으로 들어가면 산과 언덕도 보인다.
      ...(region === '전체' ? [] : scopedBfPlaces)
        .filter((p) => p.climb && !p.climb.max && !isChosen(p) && isHiddenBf(p, mode, undefined, limit))
        .map((p) => ({ name: areaPlaceLabel(p) ?? p.name, lat: p.lat, lng: p.lng, label: `${p.climb!.floors}층 높이`, tone: 'hard' as const })),
      ];
    },
    [scopedRankedSpots, scopedBfPlaces, region, mode, limit, mapPicks]
  );

  // Reset pagination when filters change
  useEffect(() => {
    setListPageLimit(24);
  }, [region, query, mode, limit, listFilter]);

  type UnifiedListItem =
    | { kind: 'core'; id: string; spot: Spot; scopeAiRank: number; displayRank: number }
    | { kind: 'bf'; id: string; bf: BfPlace };

  const unifiedListItems = useMemo<UnifiedListItem[]>(() => {
    const q = query.trim().length >= 1;
    const corePool =
      listFilter === 'safe'
        ? shownSpots.filter(({ spot }) => evaluateSpotGradeForMode(spot, mode, limit) === 'safe')
        : shownSpots;

    const bfPool =
      listFilter === 'safe'
        ? shownBfPlaces.filter((p) => evaluateBfGradeForMode(p, mode, bfElevations[p.id], limit) === 'safe')
        : shownBfPlaces;

    const toCore = (x: { spot: Spot; scopeAiRank: number; displayRank: number }): UnifiedListItem => ({
      kind: 'core',
      id: x.spot.id,
      spot: x.spot,
      scopeAiRank: x.scopeAiRank,
      displayRank: x.displayRank,
    });
    const toBf = (bf: BfPlace): UnifiedListItem => ({ kind: 'bf', id: bf.id, bf });

    // Search or AI filter/mode: interleave AI-ranked or keep search relevance
    if (q) {
      return [...corePool.map(toCore), ...bfPool.map(toBf)];
    }

    // Comfort modes: group cleanly by safety tier so flat/safe places always come before steep spots
    const coreSafe: UnifiedListItem[] = [];
    const coreCaution: UnifiedListItem[] = [];
    for (const c of corePool) {
      const wrapped = toCore(c);
      const g = evaluateSpotGradeForMode(c.spot, mode, limit);
      if (g === 'safe') coreSafe.push(wrapped);
      else coreCaution.push(wrapped);
    }

    const bfSafe: UnifiedListItem[] = [];
    const bfOther: UnifiedListItem[] = [];
    for (const b of bfPool) {
      const wrapped = toBf(b);
      if (evaluateBfGradeForMode(b, mode, bfElevations[b.id], limit) === 'safe') bfSafe.push(wrapped);
      else bfOther.push(wrapped);
    }

    return [...coreSafe, ...bfSafe, ...coreCaution, ...bfOther];
  }, [shownSpots, shownBfPlaces, listFilter, mode, limit, query, bfElevations]);

  const visibleUnifiedItems = useMemo(
    () => unifiedListItems.slice(0, listPageLimit),
    [unifiedListItems, listPageLimit]
  );

  const visibleBfInList = useMemo(
    () =>
      visibleUnifiedItems
        .filter((x): x is { kind: 'bf'; id: string; bf: BfPlace } => x.kind === 'bf')
        .map((x) => x.bf),
    [visibleUnifiedItems]
  );

  // Results belong to the query they were asked for; typing clears them. The lookup itself only
  // runs on Enter or a button press, because the OpenStreetMap search service forbids autocomplete.
  useEffect(() => {
    setLiveLookupQuery('');
    setLiveResults([]);
    setLiveLoading(false);
    setLiveDone(false);
    setLiveFailed(false);
  }, [query]);

  const triggerManualLiveLookup = () => {
    const q = query.trim();
    if (q.length < 2 || liveLoading) return;
    setLiveLookupQuery(q);
    setLiveLoading(true);
    setLiveDone(false);
    setLiveFailed(false);
    const isCurrent = () => latestQuery.current.trim() === q;
    lookupLiveKoreanPlaces(q)
      .then((res) => {
        if (!isCurrent()) return;
        setLiveResults(res);
        setLiveDone(true);
      })
      .catch(() => {
        if (isCurrent()) setLiveFailed(true);
      })
      .finally(() => {
        if (isCurrent()) setLiveLoading(false);
      });
  };

  const bfSearchResults = useMemo(() => {
    if (viewMode !== 'map' || query.trim().length < 1) return [];
    return shownBfPlaces.slice(0, 8);
  }, [viewMode, query, shownBfPlaces]);

  // Fetch real-time Open-Meteo elevations only for outdoor places missing baked elevation
  useEffect(() => {
    const targets = viewMode === 'grid' ? visibleBfInList : bfSearchResults;
    const uncached = targets.filter((p) => !p.isIndoor && !p.heightUnknown && !p.elevation && !bfElevations[p.id]).slice(0, 12);
    if (uncached.length === 0) return;
    let alive = true;
    fetchBatchElevations(uncached).then((res) => {
      if (alive && Object.keys(res).length > 0) {
        setBfElevations((prev) => ({ ...prev, ...res }));
      }
    });
    return () => {
      alive = false;
    };
  }, [viewMode, visibleBfInList, bfSearchResults, bfElevations]);

  useEffect(() => {
    if (asking) return;
    saveLimit(limit);
    const url = new URL(window.location.href);
    url.searchParams.set('floors', String(limit));
    if (mode !== 'knee') url.searchParams.set('mode', mode);
    else url.searchParams.delete('mode');

    if (region !== '전체') url.searchParams.set('region', region);
    else url.searchParams.delete('region');

    if (activeTab === 'paste') url.searchParams.set('tab', 'paste');
    else url.searchParams.delete('tab');

    if (activeTab === 'rank') url.searchParams.set('view', viewMode);
    else url.searchParams.delete('view');

    if (drawerSpot) url.searchParams.set('spot', drawerSpot.id);
    else url.searchParams.delete('spot');

    // 화면이 바뀔 때마다 기록을 쌓아, 휴대폰 뒤로가기가 앱을 나가지 않고 앞 화면으로 돌아가게 한다.
    const now: Screen = { tab: activeTab, view: viewMode, spot: drawerSpot?.id ?? null, region, mapArea, area, pickStart, query };
    const last = lastScreen.current;
    lastScreen.current = now;
    const moved = last && (last.tab !== now.tab || last.view !== now.view || last.spot !== now.spot);
    if (goingBack.current || !moved) {
      goingBack.current = false;
      window.history.replaceState(now, '', url.toString());
    } else if (last.spot && !now.spot && last.tab === now.tab && last.view === now.view && drawerPushed.current) {
      // 장소 창을 닫으면 창을 열기 전 기록으로 돌아간다.
      drawerPushed.current = false;
      window.history.back();
    } else {
      drawerPushed.current = !last.spot && now.spot !== null;
      window.history.pushState(now, '', url.toString());
    }
  }, [asking, mode, limit, region, activeTab, viewMode, drawerSpot, mapArea, area, pickStart, query]);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const to = e.state as Screen | null;
      const last = lastScreen.current;
      if (!to?.tab || !last) return;
      drawerPushed.current = to.spot !== null;
      // 바뀐 것이 없으면 위 효과가 돌지 않으므로 표시를 남기지 않는다.
      goingBack.current = (Object.keys(to) as (keyof Screen)[]).some((key) => to[key] !== last[key]);
      setActiveTab(to.tab);
      setViewMode(to.view);
      setDrawerSpot(SPOTS.find((s) => s.id === to.spot) ?? null);
      setRegion(to.region);
      setMapArea(to.mapArea);
      setArea(to.area);
      setPickStart(to.pickStart);
      setQuery(to.query);
      if (to.tab !== last.tab) window.scrollTo(0, 0);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // The course is drawn first, then brought into view.
  useEffect(() => {
    if (courseJump > 0) document.getElementById('course-onepager')?.scrollIntoView();
  }, [courseJump]);

  const flatsNear = useMemo(() => {
    const found = new Map<string, FlatAlternative[]>();
    return (place: Spot | { name: string; lat: number; lng: number }, count: number): FlatAlternative[] => {
      const key = `${place.name}|${count}`;
      let list = found.get(key);
      if (!list) {
        const at = 'coords' in place ? place.coords : place;
        const purposes = 'coords' in place ? purposesOfSpot(place) : purposesOfBf({ name: place.name, cat: 'cat' in place ? String(place.cat) : '' });
        const origin = { lat: at.lat, lng: at.lng, norm: normalizePlaceName(place.name), purposes };
        list = findFlatAlternatives(origin, SPOTS, bfList, mode, bfElevations, count, limit);
        found.set(key, list);
      }
      return list;
    };
  }, [bfList, mode, bfElevations, limit]);

  const drawerAlts = drawerSpot ? flatsNear(drawerSpot, 2) : [];

  const openSpot = (spot: Spot, fromPaste = false) => {
    setReturnToPaste(fromPaste);
    setDrawerSpot(spot);
  };

  const openHardPlace = (place: HardPlace) => {
    if (place.spot) openSpot(place.spot);
    else setQuery(place.name);
  };
  const pickAlternative = (alt: FlatAlternative) => {
    if (alt.kind === 'core') {
      openSpot(alt.spot);
      return;
    }
    setQuery('');
    setListFilter('all');
    setRegion('전체');
    setActiveTab('rank');
    setViewMode('map');
    setFocusedBfPlace(alt.bf);
  };
  const warningCard = searchWarning && (
    <SearchWarningCard place={searchWarning} onOpenPlace={openHardPlace} onPickAlternative={pickAlternative} />
  );
  const leftOutBar = (
    <LeftOutBar
      places={leftOutPlaces}
      weekStart={AUDIT.week_start}
      onOpenPlace={openHardPlace}
      onPickAlternative={pickAlternative}
    />
  );

  const isMapView = activeTab === 'rank' && viewMode === 'map';

  if (asking) {
    const finish = (floors: number) => {
      setPickStart(0);
      setLimit(floors);
      setAsking(false);
      window.scrollTo(0, 0);
    };
    return (
      <FloorQuestion
        limit={limit}
        onChange={setLimit}
        onDone={() => finish(Math.max(1, limit))}
        onNoStairs={() => finish(0)}
      >
        <WeekRanks spots={SPOTS} audit={AUDIT} />
        <StairMentions />
      </FloorQuestion>
    );
  }

  return (
    <div className={`app-shell ${isMapView ? 'app-shell--map' : ''}`}>
      <header className={`topbar ${isMapView ? 'topbar--map' : ''}`}>
        <div className="topbar-inner">
          <button
            type="button"
            className="brand-group"
            onClick={() => {
              setActiveTab('first');
              setViewMode('map');
              setQuery('');
              setRegion('전체');
            }}
          >
            <Footprints size={17} strokeWidth={1.75} aria-hidden="true" />
            <span className="brand-title">AI는 계단을 몰라요</span>
          </button>

          <nav className="primary-nav" aria-label="주요 기능 전환">
            <button
              type="button"
              className={`nav-link ${activeTab === 'rank' && viewMode === 'map' ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('rank');
                setViewMode('map');
              }}
            >
              계단 지도
            </button>
            <button
              type="button"
              className={`nav-link ${activeTab === 'rank' && viewMode === 'grid' ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('rank');
                setViewMode('grid');
              }}
            >
              장소 목록
            </button>
            <button
              type="button"
              className={`nav-link ${activeTab === 'paste' ? 'active' : ''}`}
              onClick={() => setActiveTab('paste')}
            >
              코스 만들기
              {pickedPlaces.length > 0 && (
                <span className="nav-course-count num">{pickedPlaces.length}</span>
              )}
            </button>
          </nav>

          <button
            type="button"
            className={`text-toggle ${largeText ? 'active' : ''}`}
            aria-pressed={largeText}
            onClick={() => setLargeText((v) => !v)}
          >
            <Type size={14} strokeWidth={1.6} />
            {largeText ? '기본 글씨' : '큰 글씨'}
          </button>
        </div>
      </header>

      <div className="limit-bar" role="group" aria-label="부모님이 쉬지 않고 오르는 층수">
        <div className="limit-bar-in">
          {mode === 'wheelchair' ? (
            <>
              <p>휠체어·유모차로 갈 곳</p>
              <button type="button" className="limit-bar-text" onClick={() => setMode('knee')}>
                층수로 보기
              </button>
            </>
          ) : (
            <>
              <p aria-live="polite">{limitText(limit)}</p>
              <button type="button" onClick={() => setLimit(limit - 1)} disabled={limit <= 0} aria-label="한 층 내리기">
                <span>−</span>
              </button>
              <button type="button" onClick={() => setLimit(limit + 1)} disabled={limit >= MAX_LIMIT} aria-label="한 층 올리기">
                <span>+</span>
              </button>
            </>
          )}
        </div>
      </div>

      <main className={`page-container ${isMapView ? 'page-container--map' : activeTab === 'first' ? 'page-container--first' : ''}`}>
        {offline && (
          <StatusNotice kind="failed" title="인터넷이 끊겼어요">
            이미 받은 장소와 코스는 그대로 볼 수 있어요. 연결되면 이 안내는 사라져요.
          </StatusNotice>
        )}
        {placesStatus === 'slow' && waiting === null && (
          <StatusNotice kind="loading" title="전국 장소를 받는 중이에요">인터넷이 느리면 조금 걸려요.</StatusNotice>
        )}
        {placesStatus === 'failed' && !offline && waiting === null && (
          <StatusNotice kind="failed" title="전국 장소를 받지 못했어요" onRetry={retryPlaces}>
            인터넷 연결을 확인해 주세요. 대표 명소는 그대로 볼 수 있어요.
          </StatusNotice>
        )}
        {activeTab === 'first' && waiting === 'slow' && (
          <StatusNotice kind="loading" place="floating" title="전국 장소를 받는 중이에요">다 받으면 바로 이어져요.</StatusNotice>
        )}
        {activeTab === 'first' && waiting === 'failed' && (
          <StatusNotice kind="failed" place="floating" title="전국 장소를 받지 못했어요" onRetry={() => waitingFor.current()}>
            인터넷 연결을 확인하고 다시 눌러 주세요.
          </StatusNotice>
        )}
        {activeTab === 'first' ? (
          <FirstPicks
            area={area}
            picks={picks}
            mode={mode}
            ai={pickStart === 0 && swapped ? swapped.ai : null}
            steep={onWheels || swapped ? null : steepNote(area, SPOTS, picks, limit)}
            onOpenSteep={(spot) => openSpot(spot)}
            onChangeArea={(next) => {
              setArea(next);
              setPickStart(0);
            }}
            onMorePicks={pool.length > PICK_COUNT + 1 ? () => setPickStart((n) => nextPage(pool, n)) : undefined}
            onOpenPick={(pick) => {
              if (pick.spot) {
                openSpot(pick.spot);
                return;
              }
              withPlaces((places) => {
                // 힘든 곳은 지도에서 빠져 있어 검색으로 열어야 높이와 대신 갈 곳이 나온다.
                if (pick.visit.kind === 'swap') setQuery(pick.label);
                else setFocusedBfPlace(places.find((p) => isPicked(p, pick)) ?? null);
                setActiveTab('rank');
                setViewMode('map');
                window.scrollTo(0, 0);
              });
            }}
            onMakeCourse={() => withPlaces((bfPlaces) => {
              const toCourse = (pick: FirstPick): CoursePlace | null => {
                if (pick.spot) return spotToCoursePlace(pick.spot);
                const place = bfPlaces.find((p) => isPicked(p, pick));
                return place ? bfToCoursePlace(place) : null;
              };
              const swaps: Record<string, CoursePlace> = {};
              setCoursePlaces(
                picks.flatMap((pick) => {
                  const to = toCourse(pick);
                  const hard = pick.insteadOf && swapped?.ai.find((a) => a.pick.label === pick.insteadOf);
                  const from = hard ? toCourse(hard.pick) : null;
                  if (from && to) swaps[from.uid] = to;
                  return from ?? to ?? [];
                })
              );
              setFirstSwaps(swaps);
              setManualSwaps(NO_SWAPS);
              setKeepOriginalUids(NOTHING_KEPT);
              setActiveTab('paste');
              setCourseJump((n) => n + 1);
            })}
            onOpenMap={() => {
              setRegion(PICK_AREAS[area].region);
              setMapArea(area);
              setActiveTab('rank');
              setViewMode('map');
              window.scrollTo(0, 0);
            }}
          />
        ) : activeTab === 'paste' ? (
          <PasteCheckerView
            spots={SPOTS}
            samples={AUDIT.sample_paste_texts || []}
            mode={mode}
            limit={limit}
            onChangeMode={setMode}
            selectedPlaces={coursePlaces}
            isExample={coursePlaces === EXAMPLE_COURSE}
            onChangeSelectedPlaces={setCoursePlaces}
            onSelectSpot={(sp) => openSpot(sp, true)}
            firstSwaps={courseSwaps}
            onClearFirstSwaps={() => setFirstSwaps(NO_SWAPS)}
            manualSwaps={manualSwaps}
            setManualSwaps={setManualSwaps}
            keepOriginalUids={keepOriginalUids}
            setKeepOriginalUids={setKeepOriginalUids}
          />
        ) : (
          <>
            {!isMapView && (
              <>
                {/* Compact 2-Line App Intro — List View */}
                <section className="page-intro" aria-label="서비스 안내">
                  <h1 className="page-intro-title">유명한 곳 말고, 무릎이 편한 곳부터</h1>
                  <p className="page-intro-sub">
                    부모님과 떠나기 전, 계단과 경사부터 보고 고르세요
                  </p>
                </section>

                {/* Clean Editorial Control Bar — List View */}
                <section id="explore-stage" className="control-bar" aria-label="동행 조건 및 지역 필터">
                  <div className="control-top-row">
                    <div className="control-left-group">
                      <div className="mode-segment" role="tablist" aria-label="누구와 함께 가시나요">
                        {COMPANION_MODES.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            role="tab"
                            aria-selected={mode === m.id}
                            className={`segment-btn ${mode === m.id ? 'active' : ''}`}
                            onClick={() => setMode(m.id)}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>

                    </div>

                    <div className="search-wrap">
                      <Search size={15} strokeWidth={1.6} className="search-icon" aria-hidden="true" />
                      <input
                        type="search"
                        className="search-input"
                        placeholder="관광지·지역 검색 (남산, 두물머리, 화담숲…)"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={(e) => {
                          // isComposing: 한글 조합을 끝내는 엔터는 검색으로 치지 않는다.
                          if (e.key === 'Enter' && !e.nativeEvent.isComposing && filteredSpots.length === 0 && scopedBfPlaces.length === 0) {
                            triggerManualLiveLookup();
                          }
                        }}
                        aria-label="전국 여행지 검색"
                      />
                      {query && (
                        <button
                          type="button"
                          className="search-clear"
                          onClick={() => setQuery('')}
                          aria-label="검색어 지우기"
                        >
                          <X size={14} strokeWidth={1.6} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="control-bottom-row">
                    <div className="region-tabs" aria-label="지역 선택">
                      {REGIONS.map((r) => (
                        <button
                          key={r}
                          type="button"
                          className={`underline-tab ${region === r ? 'active' : ''}`}
                          onClick={() => setRegion(r)}
                        >
                          {r}
                        </button>
                      ))}
                    </div>

                  </div>
                </section>

              </>
            )}

            <section aria-label={viewMode === 'map' ? '추천 명소 인터랙티브 지도' : '전국 추천 명소 목록'}>
              {viewMode === 'grid' && (
                <div className="gallery-meta-row">
                  <div className="gallery-heading-group">
                    <h2 className="gallery-heading">
                      {`${region === '전체' ? '전국' : region} 걷기 편한 명소`}
                    </h2>
                    <span className="gallery-count num">
                      AI 순위는 GenRank.com {formatWeek(AUDIT.week_start)}
                    </span>
                  </div>
                </div>
              )}

              {viewMode === 'map' ? (
                <>
                  <SpotMapView
                    items={mapSpots}
                    bfPlaces={mapBfPlaces}
                    liveResults={liveResults}
                    liveLoading={liveLoading}
                    liveDone={liveDone}
                    liveFailed={liveFailed}
                    onLookupPlace={triggerManualLiveLookup}
                    mode={mode}
                    limit={limit}
                    region={region}
                    home={mapHome}
                    regions={REGIONS}
                    query={query}
                    activeFilter={listFilter}
                    climbs={bfList.length > 0 ? mapClimbs : NO_CLIMBS}
                    onOpenClimb={(climb) => {
                      if (climb.spot) openSpot(climb.spot);
                      else if (climb.tone === 'pick') setFocusedBfPlace(bfList.find((p) => p.name === climb.pick?.place?.name && p.lat === climb.lat) ?? null);
                      else setQuery(climb.name);
                    }}
                    searchWarning={warningCard}
                    warnedAt={searchWarning?.spot?.coords ?? searchWarning?.bf ?? null}
                    leftOutBar={leftOutBar}
                    onChangeFilter={setListFilter}
                    onChangeRegion={(r) => {
                      setMapArea(null);
                      setRegion(r);
                    }}
                    onChangeQuery={setQuery}
                    onChangeMode={setMode}
                    focusedBfPlace={focusedBfPlace}
                    onClearFocusedBfPlace={() => setFocusedBfPlace(null)}
                    onOpenSpot={(sp) => openSpot(sp)}
                    flatsNear={flatsNear}
                    onPickAlternative={pickAlternative}
                    coursePlaceUids={coursePlaceUids}
                    onToggleCoursePlace={handleToggleCoursePlace}
                    onOpenCourseTab={() => setActiveTab('paste')}
                  />

                  {filteredSpots.length === 0 && scopedBfPlaces.length === 0 && liveResults.length > 0 && (
                    <div className="live-lookup-section" aria-label="실시간 지형·경사 판정 결과" style={{ marginTop: 18 }}>
                      <div className="gallery-meta-row">
                        <div className="gallery-heading-group">
                          <h2 className="gallery-heading">“{query.trim()}” 실시간 경사 판정</h2>
                          <span className="gallery-count num">
                            공공 무장애 미등록 · 지형 고도 기준 {liveResults.length}곳 판정
                          </span>
                        </div>
                      </div>
                      <ol className="unified-place-grid">
                        {liveResults.map((lr) => {
                          const nearAlts = flatsNear(lr, 2);
                          const svgFloors = lr.elevation ? lr.elevation.estFloors : 3;
                          return (
                            <li key={lr.id} className="unified-place-item">
                              <article className="place-card">
                                <div className="place-card-top">
                                  <div className="place-card-badges">
                                    <span className={`grade-inline ${lr.grade} num`}>{lr.badgeLabel}</span>
                                    <span className="bf-flag no">공공 무장애 미등록</span>
                                  </div>
                                  <MiniTerrainSvg floors={svgFloors} grade={lr.grade} width={56} height={24} />
                                </div>
                                <div className="place-card-heading">
                                  <h3 className="place-card-name">{lr.name}</h3>
                                  <span className="place-card-loc">
                                    <MapPin size={11} strokeWidth={1.6} aria-hidden="true" />
                                    {lr.address}
                                  </span>
                                </div>
                                <p className={`place-verdict-line ${lr.grade} num`}>{lr.verdictReason}</p>
                                <p className="place-card-note num">
                                  {lr.categoryLabel}
                                  {lr.elevation
                                    ? ` · 야외 오르막 약 ${lr.elevation.estFloors}층 높이`
                                    : ''}
                                </p>
                                {nearAlts.length > 0 && (
                                  <div className="place-card-footer">
                                    <div className="bf-alt-row">
                                      <span className="paste-inline-alt">대신 갈 곳:</span>
                                      {nearAlts.map((alt) => (
                                        <button
                                          key={alt.id}
                                          type="button"
                                          className="bf-alt-chip num"
                                          onClick={() => pickAlternative(alt)}
                                        >
                                          {alt.name} ({Math.max(1, Math.round(alt.km))}km) <ArrowRight size={11} />
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </article>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  )}
                </>
              ) : filteredSpots.length === 0 && scopedBfPlaces.length === 0 ? (
                <div className="live-lookup-section" aria-label="실시간 지형·경사 판정 결과">
                  {liveLoading ? (
                    <StatusNotice kind="loading" place="page" title={`“${query.trim()}” 높이를 재고 있어요`}>
                      주변 땅 높이와 공공 무장애 자료를 확인해요. 몇 초 걸려요.
                    </StatusNotice>
                  ) : liveResults.length > 0 ? (
                    <div className="unified-list-wrap">
                      <div className="gallery-meta-row">
                        <div className="gallery-heading-group">
                          <h2 className="gallery-heading">“{query.trim()}” 실시간 경사 판정</h2>
                          <span className="gallery-count num">
                            공공 무장애 미등록 · 지형 고도 기준 {liveResults.length}곳 판정
                          </span>
                        </div>
                      </div>

                      <ol className="unified-place-grid">
                        {liveResults.map((lr) => {
                          const nearAlts = flatsNear(lr, 2);
                          const svgFloors = lr.elevation ? lr.elevation.estFloors : 3;
                          return (
                            <li key={lr.id} className="unified-place-item">
                              <article className="place-card">
                                <div className="place-card-top">
                                  <div className="place-card-badges">
                                    <span className={`grade-inline ${lr.grade} num`}>{lr.badgeLabel}</span>
                                    <span className="bf-flag no">공공 무장애 미등록</span>
                                  </div>
                                  <MiniTerrainSvg
                                    floors={svgFloors}
                                    grade={lr.grade}
                                    width={56}
                                    height={24}
                                  />
                                </div>

                                <div className="place-card-heading">
                                  <h3 className="place-card-name">{lr.name}</h3>
                                  <span className="place-card-loc">
                                    <MapPin size={11} strokeWidth={1.6} aria-hidden="true" />
                                    {lr.address}
                                  </span>
                                </div>

                                <p className={`place-verdict-line ${lr.grade} num`}>{lr.verdictReason}</p>

                                <p className="place-card-note num">
                                  {lr.categoryLabel}
                                  {lr.elevation
                                    ? ` · 야외 오르막 약 ${lr.elevation.estFloors}층 높이`
                                    : ''}
                                </p>

                                {nearAlts.length > 0 && (
                                  <div className="place-card-footer">
                                    <div className="bf-alt-row">
                                      <span className="paste-inline-alt">대신 갈 곳:</span>
                                      {nearAlts.map((alt) => (
                                        <button
                                          key={alt.id}
                                          type="button"
                                          className="bf-alt-chip num"
                                          onClick={() => pickAlternative(alt)}
                                        >
                                          {alt.name} ({Math.max(1, Math.round(alt.km))}km) <ArrowRight size={11} />
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </article>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  ) : (
                    <StatusNotice
                      kind={liveFailed ? 'failed' : 'empty'}
                      place="page"
                      title={
                        liveFailed
                          ? '지도 검색에 연결하지 못했어요'
                          : liveDone
                            ? `“${query.trim()}” 위치를 찾지 못했어요`
                            : query.trim()
                              ? `“${query.trim()}”은 목록에 없어요`
                              : '조건에 맞는 곳이 없어요'
                      }
                      actions={
                        <>
                          {!liveDone && query.trim().length >= 2 && (
                            <button type="button" onClick={triggerManualLiveLookup}>{liveFailed ? '다시 찾기' : '전국 지도에서 찾기'}</button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setQuery('');
                              setRegion('전체');
                            }}
                          >
                            전체 명소 보기
                          </button>
                        </>
                      }
                    >
                      {liveFailed
                        ? '인터넷 연결을 확인하고 다시 눌러 주세요.'
                        : liveDone
                          ? '동피랑 벽화마을, 도봉산처럼 정확한 이름으로 다시 검색해 보세요.'
                          : placesStatus !== 'ready'
                            ? '전국 장소를 아직 못 받아 대표 명소에서만 찾았어요.'
                            : query.trim() && '전국 지도에서 찾아 높이를 재 드릴게요.'}
                    </StatusNotice>
                  )}
                </div>
              ) : (
                      <div className="unified-list-wrap">
                        <div className="list-filter-bar" role="tablist" aria-label="목록 범위 필터">
                          <button
                            type="button"
                            role="tab"
                            aria-selected={listFilter === 'all'}
                            className={`list-filter-chip num ${listFilter === 'all' ? 'active' : ''}`}
                            onClick={() => setListFilter('all')}
                          >
                            전체
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={listFilter === 'safe'}
                            className={`list-filter-chip num ${listFilter === 'safe' ? 'active' : ''}`}
                            onClick={() => setListFilter('safe')}
                          >
                            <span className="legend-dot safe" />
                            {mode === 'wheelchair' ? '평지만' : '편한 곳'}
                          </button>
                        </div>

                        {warningCard}
                        {leftOutBar}

                        {unifiedListItems.length === 0 && !searchWarning && (
                          <StatusNotice
                            kind="empty"
                            title={listFilter === 'safe' ? '여기에는 편한 곳이 없어요' : '이 층수로 갈 만한 곳이 없어요'}
                            actions={
                              <button
                                type="button"
                                onClick={() => {
                                  if (listFilter === 'safe') setListFilter('all');
                                  else setRegion('전체');
                                }}
                              >
                                {listFilter === 'safe' ? '쉬엄쉬엄 갈 곳까지 보기' : '전국에서 보기'}
                              </button>
                            }
                          >
                            위에서 층수를 올리면 더 나올 수 있어요.
                          </StatusNotice>
                        )}
                        <ol className="unified-place-grid">
                          {visibleUnifiedItems.map((entry) => {
                            if (entry.kind === 'core') {
                              const { spot } = entry;
                              const highlights = (spot.visitkorea.highlights || [])
                                .filter((h) => !h.includes('항목'))
                                .slice(0, 3);
                              const spotGrade = evaluateSpotGradeForMode(spot, mode, limit);
                              const floorBadge =
                                spotGrade === 'trap'
                                  ? `비추천 · ${floorsText(spot.mobility)}`
                                  : floorsText(spot.mobility);
                              const coreAlts =
                                spotGrade !== 'safe'
                                  ? flatsNear(spot, 1)
                                  : [];

                              return (
                                <li key={entry.id} className="unified-place-item">
                                  <article
                                    className="place-card place-card-interactive"
                                    onClick={() => openSpot(spot)}
                                  >
                                    <div className="place-card-top">
                                      <div className="place-card-badges">
                                        <span className={`grade-inline ${spotGrade} num`}>
                                          {floorBadge}
                                        </span>
                                        {spot.genrank.category_rank <= 15 && (
                                          <span className="place-ai-badge num">{spot.genrank.category_label} {spot.genrank.category_rank}위</span>
                                        )}
                                      </div>
                                      <MiniTerrainSvg
                                        floors={drawnFloors(spot.mobility.apartment_floors, spot.mobility.grade)}
                                        grade={spotGrade}
                                        width={56}
                                        height={24}
                                      />
                                    </div>

                                    <div className="place-card-heading">
                                      <h3 className="place-card-name">{spot.name}</h3>
                                      <span className="place-card-loc">
                                        <MapPin size={11} strokeWidth={1.6} aria-hidden="true" />
                                        {spot.region}
                                      </span>
                                    </div>

                                    {spotGrade === 'trap' && (
                                      <p className="place-verdict-line trap num">
                                        {mode === 'wheelchair' ? '휠체어·유모차 진입 비추천' : '무릎 약한 부모님께 비추천'} · {floorsText(spot.mobility)}
                                      </p>
                                    )}

                                    <p className="place-card-note num">
                                      {spot.is_indoor ? '실내' : '야외'} · 도보 {spot.mobility.walk_min}분 ·{' '}
                                      {spot.mobility.stairs_note}
                                    </p>

                                    <div className="bf-flag-row">
                                      {spot.visitkorea.registered && highlights.length > 0 ? (
                                        highlights.map((h) => (
                                          <span key={h} className="bf-flag yes">
                                            {h}
                                          </span>
                                        ))
                                      ) : (
                                        <span className="bf-flag no">무장애 정보 미등록</span>
                                      )}
                                      {spot.mobility.can_bypass && spotGrade !== 'safe' && (
                                        <span className="bf-flag yes">덜 걷는 길 있음</span>
                                      )}
                                    </div>

                                    <div className="place-card-footer">
                                      {coreAlts.length > 0 ? (
                                        <button
                                          type="button"
                                          className="bf-alt-chip num"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            pickAlternative(coreAlts[0]);
                                          }}
                                        >
                                          대신 {coreAlts[0].name} <ArrowRight size={11} />
                                        </button>
                                      ) : (
                                        <span />
                                      )}
                                      <button
                                        type="button"
                                        className="place-detail-btn"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openSpot(spot);
                                        }}
                                      >
                                        단면도 · 사진 보기 <ArrowRight size={12} />
                                      </button>
                                    </div>
                                  </article>
                                </li>
                              );
                            }

                            const bf = entry.bf;
                            const elev = resolveBfElevation(bf, bfElevations[bf.id]);
                            const grade = evaluateBfGradeForMode(bf, mode, elev, limit);
                            const verdictReason = getBfVerdictReason(bf, elev, terrainLimit);
                            const nearAlts =
                              grade !== 'safe' ? flatsNear(bf, 1) : [];
                            const floorBadge = getBfFloorBadge(bf, elev, terrainLimit);
                            const terrainSummary = getBfTerrainSummary(bf, elev, terrainLimit);
                            const svgFloors = bf.isIndoor
                              ? 0
                              : elev
                                ? elev.estFloors
                                : grade === 'safe'
                                  ? 0
                                  : grade === 'trap'
                                    ? 8
                                    : 3;

                            return (
                              <li key={entry.id} className="unified-place-item">
                                <article className="place-card">
                                  <div className="place-card-top">
                                    <div className="place-card-badges">
                                      <span className={`grade-inline ${grade} num`}>{floorBadge}</span>
                                      {bf.genrank && (
                                        <a
                                          href={bf.genrank.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="bf-gr-badge num"
                                        >
                                          AI {shortCategory(bf.genrank.category)} {bf.genrank.rank}위 <ExternalLink size={10} />
                                        </a>
                                      )}
                                    </div>
                                    <MiniTerrainSvg
                                      floors={svgFloors}
                                      grade={grade}
                                      width={56}
                                      height={24}
                                    />
                                  </div>

                                  <div className="place-card-heading">
                                    <h3 className="place-card-name">{bf.name}</h3>
                                    <span className="place-card-loc">
                                      <MapPin size={11} strokeWidth={1.6} aria-hidden="true" />
                                      {bf.loc}
                                    </span>
                                  </div>

                                  {verdictReason && grade === 'trap' && (
                                    <p className="place-verdict-line trap num">{verdictReason}</p>
                                  )}

                                  <p className="place-card-note num">
                                    {bf.cat} · {terrainSummary}
                                  </p>

                                  <FacilityTags flags={bf.flags} />

                                  <div className="place-card-footer">
                                    {nearAlts.length > 0 ? (
                                      <button
                                        type="button"
                                        className="bf-alt-chip num"
                                        onClick={() => pickAlternative(nearAlts[0])}
                                      >
                                        {grade === 'trap' ? '대신 갈 곳: ' : '가까운 곳: '}
                                        {nearAlts[0].name} ({Math.max(1, Math.round(nearAlts[0].km))}km){' '}
                                        <ArrowRight size={11} />
                                      </button>
                                    ) : (
                                      <span />
                                    )}
                                    <button
                                      type="button"
                                      className="bf-map-jump-btn"
                                      onClick={() => {
                                        setViewMode('map');
                                        setFocusedBfPlace(bf);
                                        document
                                          .getElementById('explore-stage')
                                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                      }}
                                    >
                                      <MapIcon size={11} strokeWidth={1.7} aria-hidden="true" />
                                      지도 위치
                                    </button>
                                  </div>
                                </article>
                              </li>
                            );
                          })}
                        </ol>

                        {query.trim().length >= 2 && (
                          <div className="live-lookup-bar">
                            {liveResults.length === 0 ? (
                              <button
                                type="button"
                                className="live-lookup-trigger"
                                onClick={triggerManualLiveLookup}
                                disabled={liveLoading}
                              >
                                {liveLoading
                                  ? `“${query.trim()}” 지형 고도를 측정하는 중…`
                                  : `찾는 곳이 없나요? “${query.trim()}” 실시간 지형·경사 판정하기`}
                              </button>
                            ) : (
                              <div className="live-inline-results">
                                <p className="live-inline-head num">
                                  “{query.trim()}” 실시간 지형 판정 (공공 무장애 미등록)
                                </p>
                                <ol className="unified-place-grid">
                                  {liveResults.map((lr) => {
                                    const nearAlts = flatsNear(lr, 1);
                                    return (
                                      <li key={lr.id} className="unified-place-item">
                                        <article className="place-card">
                                          <div className="place-card-top">
                                            <div className="place-card-badges">
                                              <span className={`grade-inline ${lr.grade} num`}>
                                                {lr.badgeLabel}
                                              </span>
                                              <span className="bf-flag no">공공 무장애 미등록</span>
                                            </div>
                                            <MiniTerrainSvg
                                              floors={lr.elevation ? lr.elevation.estFloors : 3}
                                              grade={lr.grade}
                                              width={56}
                                              height={24}
                                            />
                                          </div>
                                          <div className="place-card-heading">
                                            <h3 className="place-card-name">{lr.name}</h3>
                                            <span className="place-card-loc">
                                              <MapPin size={11} strokeWidth={1.6} aria-hidden="true" />
                                              {lr.address}
                                            </span>
                                          </div>
                                          <p className={`place-verdict-line ${lr.grade} num`}>
                                            {lr.verdictReason}
                                          </p>
                                          {nearAlts.length > 0 && (
                                            <div className="place-card-footer">
                                              <button
                                                type="button"
                                                className="bf-alt-chip num"
                                                onClick={() => pickAlternative(nearAlts[0])}
                                              >
                                                대신 갈 곳: {nearAlts[0].name} (
                                                {Math.max(1, Math.round(nearAlts[0].km))}km) <ArrowRight size={11} />
                                              </button>
                                            </div>
                                          )}
                                        </article>
                                      </li>
                                    );
                                  })}
                                </ol>
                              </div>
                            )}
                          </div>
                        )}

                        {unifiedListItems.length > visibleUnifiedItems.length && (
                          <div className="bf-load-more-wrap">
                            <button
                              type="button"
                              className="bf-load-more-btn num"
                              onClick={() => setListPageLimit((n) => n + 24)}
                            >
                              장소 24곳 더 보기 (남은{' '}
                              {(unifiedListItems.length - visibleUnifiedItems.length).toLocaleString()}곳)
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </section>

                {bfSearchResults.length > 0 && (
                  <section className="bf-search-section" aria-label="전국 공공 배리어프리 DB 검색 결과">
                    <div className="gallery-meta-row">
                      <div className="gallery-heading-group">
                        <h2 className="gallery-heading">전국 무장애 검색 결과</h2>
                        <span className="gallery-count num">
                          “{query.trim()}” 일치 {bfSearchResults.length}곳 · 지형 고도 반영
                        </span>
                      </div>
                    </div>

                    <div className="bf-search-grid">
                      {bfSearchResults.map((bf) => {
                        const elev = resolveBfElevation(bf, bfElevations[bf.id]);
                        const grade = evaluateBfGradeForMode(bf, mode, elev, limit);
                        const nearAlts = flatsNear(bf, 2);
                        const gradeLabel = getBfFloorBadge(bf, elev, terrainLimit);
                        const terrainSummary = getBfTerrainSummary(bf, elev, terrainLimit);
                        return (
                          <article key={bf.id} className="paste-bf-card bf-search-card">
                            <div className="paste-spot-head">
                              <span className={`grade-inline ${grade} num`}>{gradeLabel}</span>
                              <strong className="paste-spot-name">{bf.name}</strong>
                              <span className="paste-spot-region">
                                <MapPin size={11} strokeWidth={1.6} aria-hidden="true" /> {bf.loc}
                              </span>
                              <button
                                type="button"
                                className="bf-map-jump-btn"
                                onClick={() => {
                                  setViewMode('map');
                                  setFocusedBfPlace(bf);
                                  document
                                    .getElementById('explore-stage')
                                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                }}
                              >
                                <MapIcon size={11} strokeWidth={1.7} aria-hidden="true" />
                                지도 위치
                              </button>
                              {bf.genrank && (
                                <a
                                  href={bf.genrank.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="bf-gr-badge num"
                                >
                                  AI {shortCategory(bf.genrank.category)} {bf.genrank.rank}위 <ExternalLink size={10} />
                                </a>
                              )}
                            </div>

                            <p className="paste-spot-meta num">
                              {bf.cat} · {terrainSummary}
                            </p>

                            <FacilityTags flags={bf.flags} />

                            {nearAlts.length > 0 && (
                              <div className="bf-alt-row">
                                <span className="paste-inline-alt">가까운 곳:</span>
                                {nearAlts.map((alt) => (
                                  <button
                                    key={alt.id}
                                    type="button"
                                    className="bf-alt-chip num"
                                    onClick={() => pickAlternative(alt)}
                                  >
                                    {alt.name} ({Math.max(1, Math.round(alt.km))}km) <ArrowRight size={11} />
                                  </button>
                                ))}
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  </section>
                )}
          </>
        )}

        <div className={isMapView || activeTab === 'first' ? 'map-below-container' : undefined}>
          <EvidenceSection audit={AUDIT} />
        </div>
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <div className="footer-sources">
            <strong>출처: GenRank.com</strong> {formatWeek(AUDIT.week_start)} (
            <a
              href="https://www.genrank.com/ko-kr/c/places-travel-attractions"
              target="_blank"
              rel="noopener noreferrer"
            >
              관광 명소 지수
            </a>
            {' · '}
            <a
              href="https://www.genrank.com/ko-kr/c/places-cultural"
              target="_blank"
              rel="noopener noreferrer"
            >
              문화·박물관
            </a>
            {' · '}
            <a
              href="https://www.genrank.com/ko-kr/q/attractions-families-ko"
              target="_blank"
              rel="noopener noreferrer"
            >
              가족 명소 AI 답변
            </a>
            ) ·{' '}
            <a href="https://www.data.go.kr/data/15101897/openapi.do" target="_blank" rel="noopener noreferrer">
              한국관광공사 무장애 여행
            </a>
            {' · '}
            <a
              href="https://www.data.go.kr/data/15111386/fileData.do"
              target="_blank"
              rel="noopener noreferrer"
            >
              한국문화정보원 전국 배리어프리 문화예술관광지(2022년 11월 자료)
            </a>
            {' · '}Open-Meteo 지형 고도 · 사진·설명: 한국관광공사(공공누리), Wikimedia Commons, 위키백과(CC)
          </div>
          <a className="footer-places" href="./place/">
            명소 {SPOTS.length}곳 계단 높이
          </a>
        </div>
      </footer>

      {drawerSpot && (
        <SpotDetailModal
          spot={drawerSpot}
          mode={mode}
          limit={limit}
          alternatives={drawerAlts}
          onPickAlternative={(alt) => {
            if (alt.kind === 'bf') setDrawerSpot(null);
            pickAlternative(alt);
          }}
          onClose={() => {
            setDrawerSpot(null);
            setReturnToPaste(false);
          }}
          onBackToPaste={
            returnToPaste
              ? () => {
                  setDrawerSpot(null);
                  setReturnToPaste(false);
                  setActiveTab('paste');
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

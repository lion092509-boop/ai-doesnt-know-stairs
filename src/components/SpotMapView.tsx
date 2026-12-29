import { shortCategory } from '../utils/genrankLabel';
import { photoUrl } from './FirstPicks';
import { FacilityTags } from './FacilityTags';
import { StatusNotice } from './StatusNotice';
import { PlacePhoto, PlaceSource, PlaceText } from './PlaceMediaView';
import { loadPlaceMedia, mediaKey, type PlaceMedia } from '../utils/placeMedia';
import { PhotoCreditLine } from './PhotoCreditLine';
import { placeIntro } from '../utils/placeIntro';
import { photoAlt } from '../utils/photoCredits';
import { floorsText } from '../utils/floors';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  List,
  LocateFixed,
  MapPin,
  Maximize2,
  Navigation,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { CompanionMode, Spot } from '../types';
import { MAX_COURSE_STOPS, type CoursePlace, bfToCoursePlace, spotToCoursePlace } from '../utils/courseEngine';
import { getSpotPhotoUrl } from './SpotDetailModal';
import { MiniTerrainSvg } from './MiniTerrainSvg';
import {
  type BfPlace,
  type ElevationResult,
  type LivePlaceResult,
  evaluateBfGradeForMode,
  evaluateSpotGradeForMode,
  fetchBatchElevations,
  getBfFloorBadge,
  getBfShortPinBadge,
  getBfVerdictReason,
  resolveBfElevation,
  normalizePlaceName,
} from '../utils/bfPlaces';
import type { FlatAlternative } from '../utils/hiddenSpots';
import { type FirstPick, visitText } from '../utils/firstPicks';
import { formatWeek } from '../utils/week';

export type ExploreFilter = 'all' | 'safe';

export interface RankedSpotItem {
  spot: Spot;
  scopeAiRank: number;
  displayRank: number;
}

interface SpotMapViewProps {
  items: RankedSpotItem[];
  bfPlaces: BfPlace[];
  liveResults?: LivePlaceResult[];
  liveLoading?: boolean;
  liveDone?: boolean;
  liveFailed?: boolean;
  onLookupPlace: () => void;
  mode: CompanionMode;
  /** How many floors the companion climbs without a rest. */
  limit: number;
  region: string;
  /** 첫 화면에서 고른 도시. 있으면 지도를 이 자리에 맞춰 연다. */
  home: { name: string; at: [number, number][] } | null;
  regions: readonly string[];
  query: string;
  activeFilter: ExploreFilter;
  /** 층수에 근거가 있는 힘든 명소. 묶지 않고 지도에 늘 띄운다. */
  climbs: MapClimb[];
  onOpenClimb: (climb: MapClimb) => void;
  searchWarning?: ReactNode;
  warnedAt?: { lat: number; lng: number } | null;
  leftOutBar?: ReactNode;
  onChangeFilter: (next: ExploreFilter) => void;
  onChangeRegion: (next: string) => void;
  onChangeQuery: (next: string) => void;
  onChangeMode: (next: CompanionMode) => void;
  focusedBfPlace?: BfPlace | null;
  onClearFocusedBfPlace?: () => void;
  onOpenSpot: (spot: Spot) => void;
  /** Flat places near this one, from the whole nationwide record. */
  flatsNear: (place: Spot | { name: string; lat: number; lng: number }, count: number) => FlatAlternative[];
  onPickAlternative: (alt: FlatAlternative) => void;
  coursePlaceUids?: Set<string>;
  onToggleCoursePlace?: (place: CoursePlace) => void;
  onOpenCourseTab?: () => void;
}

type MapEntry =
  | {
      kind: 'core';
      id: string;
      name: string;
      lat: number;
      lng: number;
      grade: 'safe' | 'caution' | 'trap';
      sido: string;
      areaLabel: string;
      item: RankedSpotItem;
    }
  | {
      kind: 'bf';
      id: string;
      name: string;
      lat: number;
      lng: number;
      grade: 'safe' | 'caution' | 'trap';
      sido: string;
      areaLabel: string;
      bf: BfPlace;
    }
  | {
      kind: 'live';
      id: string;
      name: string;
      lat: number;
      lng: number;
      grade: 'safe' | 'caution' | 'trap';
      sido: string;
      areaLabel: string;
      live: LivePlaceResult;
    };

interface UnifiedCluster {
  id: string;
  lat: number;
  lng: number;
  label: string;
  entries: MapEntry[];
  safeCount: number;
  trapCount: number;
  coreCount: number;
  isMacro: boolean;
}

interface MapLabelItem {
  name: string;
  lat: number;
  lng: number;
  level: 'city' | 'gu' | 'water';
}

/** 시·군·구 경계(통계청 센서스용 행정구역경계 2018, github.com/southkorea/southkorea-maps)를 간단하게 줄인 것. 배경 지도를 못 받아도 보인다. */
interface KoreaMap {
  land: GeoJSON.FeatureCollection;
  hanRiver: [number, number][];
  labels: MapLabelItem[];
}
const loadKoreaMap = (): Promise<KoreaMap> =>
  import('../data/koreaMap.json').then((mod) => (mod.default || mod) as unknown as KoreaMap);

const TILE_PROVIDERS = [
  {
    url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
    subdomains: 'abc',
    attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">&copy; OpenStreetMap 기여자</a> · 지도 모양 HOT · 서버 OSM France',
    maxZoom: 19,
  },
  {
    url: 'https://tile.openstreetmap.de/{z}/{x}/{y}.png',
    subdomains: 'a',
    attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">&copy; OpenStreetMap 기여자</a>',
    maxZoom: 18,
  },
];

function getCoreFloorBadge(spot: Spot, grade: Spot['mobility']['grade']): string {
  const text = floorsText(spot.mobility);
  return grade === 'trap' ? `비추천 · ${text}` : text;
}

function shortSpotName(name: string): string {
  const map: Record<string, string> = {
    '국립중앙박물관': '중앙박물관',
    '국립현대미술관 서울': '현대미술관',
    '국립과천과학관': '과천과학관',
    '국립경주박물관': '경주박물관',
    '국립민속박물관': '민속박물관',
    '국립제주박물관': '제주박물관',
    '국립해양박물관': '해양박물관',
    '국립세종수목원': '세종수목원',
    '서울시립미술관 본관': '서울시립미술관',
    '해운대 동백섬·해변': '해운대·동백섬',
    '롯데월드 어드벤처': '롯데월드',
    '코엑스 아쿠아리움': '코엑스아쿠아',
    '아쿠아플라넷 제주': '아쿠아플라넷',
    '설악산 국립공원': '설악산',
    '한라산 국립공원': '한라산',
    '한려해상 국립공원': '한려해상',
    '태안해안국립공원': '태안해안',
    '북촌 한옥마을': '북촌한옥마을',
    '전주 한옥마을': '전주한옥마을',
    '안동 하회마을': '하회마을',
    '부산 태종대': '태종대',
  };
  if (map[name]) return map[name];
  return name.length > 8 ? `${name.slice(0, 8)}…` : name;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getMacroRegion(sido: string): { key: string; label: string } {
  const s = (sido || '').trim();
  if (s.includes('서울') || s.includes('경기') || s.includes('인천')) {
    return { key: 'metro', label: '수도권' };
  }
  if (s.includes('강원')) return { key: 'gangwon', label: '강원' };
  if (s.includes('충청') || s.includes('충북') || s.includes('충남') || s.includes('대전') || s.includes('세종')) {
    return { key: 'chungcheong', label: '충청' };
  }
  if (s.includes('전라') || s.includes('전북') || s.includes('전남') || s.includes('광주')) {
    return { key: 'honam', label: '호남' };
  }
  if (s.includes('경북') || s.includes('경상북') || s.includes('대구')) {
    return { key: 'gyeongbuk', label: '대구·경북' };
  }
  if (s.includes('부산') || s.includes('울산') || s.includes('경남') || s.includes('경상남')) {
    return { key: 'gyeongnam', label: '부산·경남' };
  }
  if (s.includes('제주')) return { key: 'jeju', label: '제주' };
  return { key: 'etc', label: '기타' };
}

function extractAreaLabel(loc: string, fallback: string): string {
  const parts = (loc || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return parts[1];
  if (parts.length === 1) return parts[0];
  return fallback;
}

function pickTopAreaLabel(entries: MapEntry[]): string {
  const counts = new Map<string, number>();
  for (let i = 0; i < entries.length; i++) {
    const lbl = entries[i].areaLabel;
    if (!lbl) continue;
    counts.set(lbl, (counts.get(lbl) || 0) + 1);
  }
  let best = '';
  let bestCount = 0;
  counts.forEach((c, k) => {
    if (c > bestCount) {
      bestCount = c;
      best = k;
    }
  });
  return best.length > 5 ? best.slice(0, 5) : best;
}

function createCorePinIcon(spot: Spot, gradeClass: MapEntry['grade'], isHighlighted: boolean): L.DivIcon {
  const floors = spot.mobility.apartment_floors;
  const shortName = escapeHtml(shortSpotName(spot.name));
  const floorLabel = spot.is_indoor && floors === 0 ? '실내' : floors === 0 ? '평지' : floors === null ? (spot.mobility.grade === 'safe' ? '완만' : '계단') : `${floors}층`;
  const activeClass = isHighlighted ? 'is-active' : '';
  return L.divIcon({
    className: 'stairs-pin-wrapper',
    html: `<div class="stairs-pin ${gradeClass} ${activeClass}"><span class="pin-name">${shortName}</span><span class="pin-floor num">${floorLabel}</span></div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function createBfPinIcon(
  bf: BfPlace,
  grade: 'safe' | 'caution' | 'trap',
  isSelected: boolean,
  elev?: ElevationResult
): L.DivIcon {
  const shortName = escapeHtml(bf.name.length > 8 ? `${bf.name.slice(0, 8)}…` : bf.name);
  const shortBadge = getBfShortPinBadge(bf, elev);
  if (isSelected) {
    return L.divIcon({
      className: 'stairs-pin-wrapper',
      html: `<div class="stairs-pin ${grade} is-active"><span class="pin-name">${shortName}</span><span class="pin-floor num">${escapeHtml(shortBadge)}</span></div>`,
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });
  }
  const grBadge = bf.genrank ? `<span class="bf-pin-ai">AI</span>` : '';
  return L.divIcon({
    className: 'stairs-pin-wrapper',
    html: `<div class="bf-chip-pin ${grade}"><i class="bf-pin-dot ${grade}"></i><span class="bf-pin-name">${shortName}</span><span class="bf-pin-floor num">${escapeHtml(shortBadge)}</span>${grBadge}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function createLivePinIcon(lr: LivePlaceResult, isSelected: boolean): L.DivIcon {
  const shortName = escapeHtml(lr.name.length > 9 ? `${lr.name.slice(0, 9)}…` : lr.name);
  const badge = lr.elevation
    ? lr.elevation.estFloors === 0
      ? '0층'
      : `약 ${lr.elevation.estFloors}층`
    : '미등록';
  const activeClass = isSelected ? 'is-active' : '';
  return L.divIcon({
    className: 'stairs-pin-wrapper',
    html: `<div class="stairs-pin ${lr.grade} ${activeClass}"><span class="pin-name">${shortName}</span><span class="pin-floor num">${badge}</span></div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

const clusterSize = (total: number) => (total >= 150 ? 64 : total >= 40 ? 60 : total >= 10 ? 54 : 44);

/** 동그라미끼리 겹치면 지역 이름과 숫자가 가려지므로 하나로 합친다. */
function mergeOverlaps(map: L.Map, clusters: UnifiedCluster[]): UnifiedCluster[] {
  const singles = clusters.filter((c) => c.entries.length === 1);
  const groups = clusters.filter((c) => c.entries.length > 1).sort((a, b) => b.entries.length - a.entries.length);
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      const [a, b] = [groups[i], groups[j]];
      const gap = map.latLngToContainerPoint([a.lat, a.lng]).distanceTo(map.latLngToContainerPoint([b.lat, b.lng]));
      if (gap >= (clusterSize(a.entries.length) + clusterSize(b.entries.length)) / 2 - 2) continue;
      const [n, m] = [a.entries.length, b.entries.length];
      const entries = [...a.entries, ...b.entries];
      groups[i] = {
        ...a,
        id: `${a.id}+${b.id}`,
        lat: (a.lat * n + b.lat * m) / (n + m),
        lng: (a.lng * n + b.lng * m) / (n + m),
        label: pickTopAreaLabel(entries),
        entries,
        safeCount: a.safeCount + b.safeCount,
        trapCount: a.trapCount + b.trapCount,
        coreCount: a.coreCount + b.coreCount,
      };
      groups.splice(j, 1);
      // 합친 동그라미는 자리가 바뀌므로 처음부터 다시 견준다.
      i = -1;
      break;
    }
  }
  return [...singles, ...groups];
}

function createUnifiedClusterIcon(cluster: UnifiedCluster): L.DivIcon {
  const total = cluster.entries.length;
  const safeRatio = total > 0 ? Math.round((cluster.safeCount / total) * 100) : 0;
  const toneClass =
    cluster.safeCount >= total * 0.45
      ? 'safe'
      : cluster.trapCount > cluster.safeCount
        ? 'trap'
        : 'caution';

  const ringColor =
    toneClass === 'safe' ? '#1d6b45' : toneClass === 'trap' ? '#b93829' : '#c47b1a';

  if (cluster.isMacro) {
    const size = total >= 1500 ? 74 : total >= 700 ? 68 : total >= 300 ? 62 : 56;
    const countText = cluster.safeCount.toLocaleString();
    const labelHtml = cluster.label ? `<span class="macro-label">${escapeHtml(cluster.label)}</span>` : '';
    const subHtml = '<span class="macro-sub">편한 곳</span>';
    return L.divIcon({
      className: 'stairs-pin-wrapper',
      html: `<div class="macro-cluster-pin ${toneClass}" style="width:${size}px;height:${size}px;background:conic-gradient(${ringColor} ${Math.max(safeRatio, 14)}%, #e5e2d8 0)"><div class="macro-cluster-inner">${labelHtml}<strong class="macro-count num">${countText}</strong>${subHtml}</div></div>`,
      iconSize: [0, 0],
      iconAnchor: [0, 0],
    });
  }

  const size = clusterSize(total);
  const showLabel = cluster.label && (total >= 10 || (total >= 5 && cluster.label.length <= 3));
  return L.divIcon({
    className: 'stairs-pin-wrapper',
    html: `<div class="cluster-pin ${toneClass} num" style="width:${size}px;height:${size}px">${showLabel ? `<span class="cluster-area">${escapeHtml(cluster.label)}</span>` : ''}<strong class="cluster-count">${total.toLocaleString()}<small>곳</small></strong></div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

const entryKey = (e: MapEntry) => `${e.kind}:${e.kind === 'core' ? e.item.spot.id : e.kind === 'bf' ? e.bf.id : e.id}`;

/** 이름표를 펼치면 다른 핀과 겹치는 곳에 쓰는 점. */
function createDotIcon(grade: MapEntry['grade']): L.DivIcon {
  return L.divIcon({
    className: 'stairs-pin-wrapper',
    html: `<div class="map-dot-pin ${grade}"></div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

/** 이름표가 묶음이나 먼저 놓인 이름표와 겹치는 곳. 고른 곳, AI 순위가 있는 곳 순서로 이름표 자리를 준다. */
/** 걸어서 오르기 힘든 명소. 쉬는 횟수를 셀 수 없으면 층수를 적는다. */
export interface MapClimb {
  name: string;
  lat: number;
  lng: number;
  label: string;
  /** hard 힘든 곳, rest 쉬엄쉬엄 갈 곳, pick 첫 화면에서 권한 곳. */
  tone: 'hard' | 'rest' | 'pick';
  pick?: FirstPick;
  /** GenRank 명소면 spot이 있다. 없으면 전국 자료의 산이나 언덕이다. */
  spot?: Spot;
}

/** 첫 화면에서 권한 곳은 이름을 끝까지 적는다. */
const climbName = ({ name, tone }: MapClimb): string => (tone === 'pick' && name.length <= 12 ? name : shortSpotName(name));

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const hits = (a: Box, b: Box) => Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;

interface PlacedClimb {
  climb: MapClimb;
  label: Box | null;
  dx: number;
  dy: number;
  /** 점이 묶음 위에 놓여 숫자를 가리는지. */
  covered: boolean;
}

/** 이름표를 묶음과 다른 명소의 점을 피해 가장 가까운 자리에 놓는다. 자리가 없으면 점만 찍는다. */
function placeClimbs(map: L.Map, climbs: MapClimb[], all: UnifiedCluster[], big = false): PlacedClimb[] {
  // 권한 곳이 있으면 그 이름표가 먼저 자리를 잡고, 묶음이 비켜 준다(stepAside).
  const clusters = climbs.some((c) => c.tone === 'pick') ? [] : all;
  const size = map.getSize();
  const taken: Box[] = clusters
    .filter((c) => c.entries.length > 1)
    .map((c) => {
      const { x, y } = map.latLngToContainerPoint([c.lat, c.lng]);
      const side = c.isMacro ? 70 : 54;
      return { x, y, w: side, h: side };
    });
  // 확대 버튼과 오른쪽 위 버튼 자리
  taken.push({ x: 28, y: 44, w: 56, h: 88 }, { x: size.x - 45, y: 44, w: 90, h: 100 });
  // 폰에서 아래 가운데에 뜨는 목록 버튼 자리
  if (size.x < 900) taken.push({ x: size.x / 2, y: size.y - 36, w: 172, h: 60 });
  const circles = clusters.filter((c) => c.entries.length > 1).length;
  // 지역 묶음이 뜬 넓은 지도에서는 이름표가 멀면 다른 지역의 명소처럼 읽힌다.
  const regions = taken.slice(0, circles).filter((t) => t.w === 70);
  const gaps = [0, 24, 48, 76, 104, 136, 170, 210].filter((gap) => regions.length === 0 || gap <= 76);
  const points = climbs.map(({ lat, lng }) => map.latLngToContainerPoint([lat, lng]));
  return climbs.map((climb, i) => {
    const at = points[i];
    const w = climbName(climb).length * (big ? 16 : 13) + climb.label.length * (big ? 12 : 9) + 26;
    const h = big ? 36 : 30;
    const dot = { x: at.x, y: at.y, w: 8, h: 8 };
    const covered = taken.slice(0, circles).some((t) => hits(t, dot));
    const others = regions.filter((t) => !hits(t, dot));
    const crosses = (dx: number, dy: number) =>
      [0.2, 0.4, 0.6, 0.8].some((k) => others.some((t) => hits(t, { x: at.x + dx * k, y: at.y + dy * k, w: 4, h: 4 })));
    const dots = points.filter((_, j) => j !== i).map(({ x, y }) => ({ x, y, w: 20, h: 20 }));
    if (at.x >= 0 && at.y >= 0 && at.x <= size.x && at.y <= size.y) {
      // 이름표가 점에서 멀면 다른 곳의 이름처럼 읽힌다. 그 지역에서 AI가 가장 많이 추천한 곳만 멀어도 붙인다.
      for (const gap of i === 0 || climb.tone === 'pick' ? gaps : gaps.filter((g) => g <= 76)) {
        for (const [sx, sy] of [[0, -1], [1, 0], [-1, 0], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]]) {
          if (regions.length > 0 && sx !== 0 && gap > 24) continue;
          const dx = sx * (w / 2 + 10 + gap);
          const dy = sy * (h / 2 + 8 + gap);
          const box = { x: at.x + dx, y: at.y + dy, w: w + 4, h: h + 4 };
          const inside = box.x - w / 2 > 4 && box.x + w / 2 < size.x - 4 && box.y - h > 0 && box.y + h < size.y - 8;
          if (inside && !crosses(dx, dy) && ![...taken, ...dots].some((t) => hits(t, box))) {
            taken.push(box);
            return { climb, label: box, dx, dy, covered };
          }
        }
      }
    }
    return { climb, label: null, dx: 0, dy: 0, covered };
  });
}

function createClimbIcon(climb: MapClimb, { dx, dy, label: box, covered }: PlacedClimb, part: 'line' | 'label'): L.DivIcon {
  const { label, tone } = climb;
  const line = `<i class="climb-line" style="width:${Math.hypot(dx, dy)}px;transform:rotate(${Math.atan2(dy, dx)}rad)"></i>`;
  const text = `<span class="climb-pin" style="left:${dx}px;top:${dy}px">${escapeHtml(climbName(climb))}${label && ` <b class="num">${escapeHtml(label)}</b>`}</span>`;
  const dot = '<i class="climb-dot"></i>';
  return L.divIcon({
    className: `climb-wrap ${tone}`,
    html: part === 'line' ? line + dot : `${covered ? '' : dot}${box ? text : ''}`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

/** 묶음의 자리는 여러 곳의 가운데일 뿐이라, 이름표와 겹치면 가까운 빈자리로 비켜 놓는다. */
function stepAside(map: L.Map, clusters: UnifiedCluster[], placed: PlacedClimb[]): UnifiedCluster[] {
  const taken: Box[] = placed.flatMap(({ climb, label }) => {
    const { x, y } = map.latLngToContainerPoint([climb.lat, climb.lng]);
    return [{ x, y, w: 14, h: 14 }, ...(label ? [label] : [])];
  });
  return clusters.map((cluster) => {
    if (cluster.entries.length === 1) return cluster;
    const at = map.latLngToContainerPoint([cluster.lat, cluster.lng]);
    const side = clusterSize(cluster.entries.length) + 4;
    for (let away = 0; away <= 144; away += 12) {
      for (let turn = 0; turn < 16; turn++) {
        const angle = (turn * Math.PI) / 8;
        const box = { x: at.x + Math.cos(angle) * away, y: at.y + Math.sin(angle) * away, w: side, h: side };
        if (taken.some((t) => hits(t, box))) continue;
        taken.push(box);
        if (away === 0) return cluster;
        const { lat, lng } = map.containerPointToLatLng([box.x, box.y]);
        return { ...cluster, lat, lng };
      }
    }
    return cluster;
  });
}

/** 이름표 대신 점만 찍을 곳. dotsOnly면 권한 곳의 이름만 읽히도록 나머지는 모두 점으로 둔다. */
function findCrowded(map: L.Map, clusters: UnifiedCluster[], selectedKey: string | null, labels: Box[], dotsOnly: boolean): Set<string> {
  const taken: Box[] = [...labels];
  const singles: MapEntry[] = [];
  clusters.forEach((cluster) => {
    if (cluster.entries.length === 1) {
      singles.push(cluster.entries[0]);
      return;
    }
    const { x, y } = map.latLngToContainerPoint([cluster.lat, cluster.lng]);
    taken.push({ x, y, w: 50, h: 50 });
  });
  const rank = (e: MapEntry) => (entryKey(e) === selectedKey ? 0 : e.kind === 'core' ? 1 : e.kind === 'live' ? 1 : e.bf.genrank ? 2 : 3);
  const crowded = new Set<string>();
  singles
    .sort((a, b) => rank(a) - rank(b))
    .forEach((e) => {
      const { x, y } = map.latLngToContainerPoint([e.lat, e.lng]);
      const box = { x, y: y - 14, w: Math.min(e.name.length, 9) * 12 + 60, h: 30 };
      const hit = taken.some((t) => hits(t, box));
      if ((hit || dotsOnly) && entryKey(e) !== selectedKey) {
        crowded.add(entryKey(e));
        taken.push({ x, y, w: 18, h: 18 });
      } else {
        taken.push(box);
      }
    });
  return crowded;
}

function buildUnifiedClusters(
  map: L.Map,
  entries: MapEntry[],
  selectedKey: string | null,
  isSearch: boolean
): UnifiedCluster[] {
  if (entries.length === 0) return [];

  const zoom = map.getZoom();
  const mapWidth = map.getSize().x;
  const isNarrow = mapWidth < 560;

  // 1) National overview (zoom <= 8, not searching, full nationwide set > 180):
  //    Group cleanly into 7 Korean macro-regions so 0 overlapping dots ever appear!
  if (!isSearch && zoom <= 8 && entries.length > 180) {
    const byMacro = new Map<string, { label: string; entries: MapEntry[] }>();
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const m = getMacroRegion(e.sido);
      const bucket = byMacro.get(m.key);
      if (bucket) bucket.entries.push(e);
      else byMacro.set(m.key, { label: m.label, entries: [e] });
    }

    const result: UnifiedCluster[] = [];
    // 한 지역만 고른 지도에서는 동그라미 하나로 뭉치지 않고 시·군으로 나눈다.
    if (byMacro.size > 1) byMacro.forEach((group, key) => {
      const n = group.entries.length;
      let latSum = 0;
      let lngSum = 0;
      let safeCount = 0;
      let trapCount = 0;
      let coreCount = 0;
      for (let i = 0; i < n; i++) {
        const e = group.entries[i];
        latSum += e.lat;
        lngSum += e.lng;
        if (e.grade === 'safe') safeCount += 1;
        if (e.grade === 'trap') trapCount += 1;
        if (e.kind === 'core') coreCount += 1;
      }
      result.push({
        id: `macro-${key}`,
        lat: latSum / n,
        lng: lngSum / n,
        label: group.label,
        entries: group.entries,
        safeCount,
        trapCount,
        coreCount,
        isMacro: true,
      });
    });
    if (result.length > 0) return result;
  }

  // 2) Viewport filter for mid/high zoom so clustering always runs in ~1-2ms
  const bounds = map.getBounds().pad(0.18);
  const north = bounds.getNorth();
  const south = bounds.getSouth();
  const east = bounds.getEast();
  const west = bounds.getWest();

  const inView: MapEntry[] = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const key = `${e.kind}:${e.id}`;
    if (key === selectedKey || (e.lat >= south && e.lat <= north && e.lng >= west && e.lng <= east)) {
      inView.push(e);
    }
  }

  if (inView.length === 0) return [];

  // 3) At very high zoom (>= 16) or small search result set (<= 10), show every pin individually
  if (zoom >= 16 || (isSearch && inView.length <= 10)) {
    return inView.map((e) => ({
      id: `${e.kind}:${e.id}`,
      lat: e.lat,
      lng: e.lng,
      label: e.areaLabel,
      entries: [e],
      safeCount: e.grade === 'safe' ? 1 : 0,
      trapCount: e.grade === 'trap' ? 1 : 0,
      coreCount: e.kind === 'core' ? 1 : 0,
      isMacro: false,
    }));
  }

  // 4) Dynamic screen-pixel grid clustering:
  //    Zoom 9-11 -> spacious district clusters (76-86px)
  //    Zoom 12-13 -> individual pins + tight anti-overlap clusters (56-64px)
  //    Zoom 14-15 -> near-individual pins (40px)
  const cellPx = zoom <= 10
      ? isNarrow
        ? 74
        : 84
      : zoom <= 11
        ? isNarrow
          ? 68
          : 78
        : zoom <= 13
          ? isNarrow
            ? 60
            : 68
          : 44;

  const grid = new Map<string, MapEntry[]>();
  const pinnedSingles: MapEntry[] = [];

  for (let i = 0; i < inView.length; i++) {
    const e = inView[i];
    const entryKey = `${e.kind}:${e.id}`;
    if (entryKey === selectedKey) {
      pinnedSingles.push(e);
      continue;
    }
    const pt = map.latLngToContainerPoint([e.lat, e.lng]);
    const gx = Math.floor(pt.x / cellPx);
    const gy = Math.floor(pt.y / cellPx);
    const cellKey = `${gx}:${gy}`;
    const cell = grid.get(cellKey);
    if (cell) cell.push(e);
    else grid.set(cellKey, [e]);
  }

  const clusters: UnifiedCluster[] = [];

  for (const e of pinnedSingles) {
    clusters.push({
      id: `${e.kind}:${e.id}`,
      lat: e.lat,
      lng: e.lng,
      label: e.areaLabel,
      entries: [e],
      safeCount: e.grade === 'safe' ? 1 : 0,
      trapCount: e.grade === 'trap' ? 1 : 0,
      coreCount: e.kind === 'core' ? 1 : 0,
      isMacro: false,
    });
  }

  grid.forEach((cellEntries, cellKey) => {
    const n = cellEntries.length;
    if (n === 1) {
      const e = cellEntries[0];
      clusters.push({
        id: `${e.kind}:${e.id}`,
        lat: e.lat,
        lng: e.lng,
        label: e.areaLabel,
        entries: [e],
        safeCount: e.grade === 'safe' ? 1 : 0,
        trapCount: e.grade === 'trap' ? 1 : 0,
        coreCount: e.kind === 'core' ? 1 : 0,
        isMacro: false,
      });
      return;
    }

    // At neighborhood zoom (12+) if a cell has a core spot and only 2-3 total entries,
    // keep cluster compact; otherwise compute clean centroid cluster
    let latSum = 0;
    let lngSum = 0;
    let safeCount = 0;
    let trapCount = 0;
    let coreCount = 0;
    for (let i = 0; i < n; i++) {
      const e = cellEntries[i];
      latSum += e.lat;
      lngSum += e.lng;
      if (e.grade === 'safe') safeCount += 1;
      if (e.grade === 'trap') trapCount += 1;
      if (e.kind === 'core') coreCount += 1;
    }

    clusters.push({
      id: `grid-${cellKey}-${n}`,
      lat: latSum / n,
      lng: lngSum / n,
      label: pickTopAreaLabel(cellEntries),
      entries: cellEntries,
      safeCount,
      trapCount,
      coreCount,
      isMacro: false,
    });
  });

  return mergeOverlaps(map, clusters);
}

export function SpotMapView({
  items,
  bfPlaces,
  liveResults = [],
  liveLoading = false,
  liveDone = false,
  liveFailed = false,
  onLookupPlace,
  mode,
  limit,
  region,
  home,
  regions,
  query,
  activeFilter,
  climbs,
  onOpenClimb,
  searchWarning,
  warnedAt = null,
  leftOutBar,
  onChangeFilter,
  onChangeRegion,
  onChangeQuery,
  onChangeMode,
  focusedBfPlace,
  onClearFocusedBfPlace,
  onOpenSpot,
  flatsNear,
  onPickAlternative,
  coursePlaceUids,
  onToggleCoursePlace,
  onOpenCourseTab,
}: SpotMapViewProps) {
  // Wheels go by the entrance and the slope, not by the floor count.
  const terrainLimit = mode === 'wheelchair' ? undefined : limit;
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const baseLabelGroupRef = useRef<L.LayerGroup | null>(null);
  const userLocGroupRef = useRef<L.LayerGroup | null>(null);
  const listCardRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const providerIdxRef = useRef<number>(0);
  const focusedAtRef = useRef<number>(0);

  const [tilesReady, setTilesReady] = useState<boolean>(false);
  /** 도로 지도를 주는 서버가 모두 막혔을 때 true. 그동안은 시·군·구 경계만 보인다. */
  const [tilesFailed, setTilesFailed] = useState<boolean>(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedBfPlace, setSelectedBfPlace] = useState<BfPlace | null>(null);
  const [selectedLive, setSelectedLive] = useState<LivePlaceResult | null>(null);
  const [bfElevations, setBfElevations] = useState<Record<string, ElevationResult>>({});
  const [zoomTick, setZoomTick] = useState<number>(0);
  const [currentZoom, setCurrentZoom] = useState<number>(7);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState<boolean>(false);
  const [locating, setLocating] = useState<boolean>(false);
  const [locToast, setLocToast] = useState<string | null>(null);
  const [mapLabels, setMapLabels] = useState<MapLabelItem[]>([]);
  const [viewBounds, setViewBounds] = useState<{
    north: number;
    south: number;
    east: number;
    west: number;
  } | null>(null);

  // Close search quick-region popover when clicking outside
  useEffect(() => {
    if (!searchOpen) return;
    const onDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [searchOpen]);

  // Auto-hide location status toast
  useEffect(() => {
    if (!locToast) return;
    const t = window.setTimeout(() => setLocToast(null), 3600);
    return () => window.clearTimeout(t);
  }, [locToast]);

  const handleLocateMe = useCallback(() => {
    if (locating) return;
    if (!('geolocation' in navigator)) {
      setLocToast('이 브라우저에서는 위치 확인을 지원하지 않아요');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;
        const map = mapRef.current;
        if (!map) return;
        if (!userLocGroupRef.current) {
          userLocGroupRef.current = L.layerGroup().addTo(map);
        }
        userLocGroupRef.current.clearLayers();
        L.circle([latitude, longitude], {
          radius: 450,
          color: '#2563eb',
          weight: 1,
          fillColor: '#3b82f6',
          fillOpacity: 0.14,
          interactive: false,
        }).addTo(userLocGroupRef.current);
        L.circleMarker([latitude, longitude], {
          radius: 7,
          color: '#ffffff',
          weight: 2.5,
          fillColor: '#2563eb',
          fillOpacity: 1,
          interactive: false,
        }).addTo(userLocGroupRef.current);
        onChangeRegion('전체');
        map.flyTo([latitude, longitude], 13, { animate: true, duration: 0.6 });
        setLocToast('현재 위치 주변 평지 명소를 불러왔어요');
      },
      () => {
        setLocating(false);
        setLocToast('위치 권한을 허용하면 내 주변 평지를 바로 볼 수 있어요');
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  }, [locating, onChangeRegion]);

  const isSearchActive = query.trim().length >= 2;

  const visibleItems = useMemo(() => {
    if (activeFilter === 'safe') return items.filter((it) => evaluateSpotGradeForMode(it.spot, mode, limit) === 'safe');
    return items;
  }, [items, activeFilter, mode, limit]);

  const visibleBfPlaces = useMemo(() => {
    if (activeFilter === 'safe') return bfPlaces.filter((p) => evaluateBfGradeForMode(p, mode, bfElevations[p.id], limit) === 'safe');
    return bfPlaces;
  }, [bfPlaces, activeFilter, bfElevations, mode, limit]);

  // 첫 화면에서 넘어오면 거기서 본 곳만 크게 보여 준다. 나머지 장소는 '전체'를 눌러야 나온다.
  const [everyPlace, setEveryPlace] = useState<boolean>(false);
  useEffect(() => setEveryPlace(false), [home?.name]);
  const picksOnly = home !== null && !everyPlace && activeFilter === 'all' && !query.trim() && climbs.some((c) => c.tone === 'pick');
  const shownClimbs = useMemo(
    () => (query.trim() || activeFilter === 'safe' ? [] : picksOnly ? climbs.filter((c) => c.pick) : climbs),
    [climbs, query, activeFilter, picksOnly]
  );

  const unifiedEntries = useMemo<MapEntry[]>(() => {
    const list: MapEntry[] = [];
    if (picksOnly) return list;
    for (let i = 0; i < visibleItems.length; i++) {
      const it = visibleItems[i];
      if (shownClimbs.some(({ spot }) => spot?.id === it.spot.id)) continue;
      list.push({
        kind: 'core',
        id: it.spot.id,
        name: it.spot.name,
        lat: it.spot.coords.lat,
        lng: it.spot.coords.lng,
        grade: evaluateSpotGradeForMode(it.spot, mode, limit),
        sido: it.spot.region,
        areaLabel: it.spot.region,
        item: it,
      });
    }
    for (let i = 0; i < visibleBfPlaces.length; i++) {
      const bf = visibleBfPlaces[i];
      if (bf.id !== selectedBfPlace?.id && shownClimbs.some(({ pick, lat }) => pick?.place?.name === bf.name && lat === bf.lat)) continue;
      list.push({
        kind: 'bf',
        id: bf.id,
        name: bf.name,
        lat: bf.lat,
        lng: bf.lng,
        grade: evaluateBfGradeForMode(bf, mode, bfElevations[bf.id], limit),
        sido: bf.sido,
        areaLabel: extractAreaLabel(bf.loc, bf.sido),
        bf,
      });
    }
    if (liveResults.length > 0 && visibleItems.length === 0 && visibleBfPlaces.length === 0) {
      for (let i = 0; i < liveResults.length; i++) {
        const lr = liveResults[i];
        list.push({
          kind: 'live',
          id: lr.id,
          name: lr.name,
          lat: lr.lat,
          lng: lr.lng,
          grade: lr.grade,
          sido: lr.address,
          areaLabel: extractAreaLabel(lr.address, lr.name),
          live: lr,
        });
      }
    }
    return list;
  }, [visibleItems, visibleBfPlaces, bfElevations, liveResults, mode, limit, shownClimbs, selectedBfPlace, picksOnly]);

  const isNationalOverview = currentZoom <= 8 && !isSearchActive && region === '전체';

  // Viewport-synced unified sidebar entries (no artificial 48-spot divider!)
  const viewportEntries = useMemo(() => {
    const pool =
      isNationalOverview || !viewBounds
        ? unifiedEntries
        : unifiedEntries.filter(
            (e) =>
              e.lat >= viewBounds.south &&
              e.lat <= viewBounds.north &&
              e.lng >= viewBounds.west &&
              e.lng <= viewBounds.east
          );

    const gradeRank = { safe: 0, caution: 1, trap: 2 };
    const getAiRank = (e: MapEntry): number => {
      if (e.kind === 'core') return e.item.scopeAiRank;
      if (e.kind === 'bf' && e.bf.genrank) return e.bf.genrank.rank;
      return 9999;
    };
    const hasAi = (e: MapEntry): number =>
      e.kind === 'core' || (e.kind === 'bf' && e.bf.genrank !== null) ? 1 : 0;
    const getAccess = (e: MapEntry): number => {
      if (e.kind === 'core') return e.item.spot.visitkorea.registered ? 4 : 1;
      if (e.kind === 'bf') return e.bf.accessScore;
      return 0;
    };

    return [...pool].sort((a, b) => {
      const gd = gradeRank[a.grade] - gradeRank[b.grade];
      if (gd !== 0) return gd;
      if (mode === 'wheelchair' || mode === 'stroller') {
        const isIndoor = (e: MapEntry): number =>
          e.kind === 'core' ? (e.item.spot.is_indoor ? 1 : 0) : e.kind === 'bf' ? (e.bf.isIndoor ? 1 : 0) : 0;
        const indoorDiff = isIndoor(b) - isIndoor(a);
        if (indoorDiff !== 0) return indoorDiff;
      }
      const aiDiff = hasAi(b) - hasAi(a);
      if (aiDiff !== 0) return aiDiff;
      if (hasAi(a) && hasAi(b)) {
        const rd = getAiRank(a) - getAiRank(b);
        if (rd !== 0) return rd;
      }
      const accDiff = getAccess(b) - getAccess(a);
      if (accDiff !== 0) return accDiff;
      return a.name.localeCompare(b.name, 'ko');
    });
  }, [unifiedEntries, viewBounds, isNationalOverview, activeFilter, mode, limit, bfElevations]);

  const visibleSidebarEntries = useMemo(
    () => viewportEntries.slice(0, 40),
    [viewportEntries]
  );

  const selectedItem = useMemo(
    () => visibleItems.find((it) => it.spot.id === selectedId) || null,
    [visibleItems, selectedId]
  );

  const selectedGrade = selectedItem ? evaluateSpotGradeForMode(selectedItem.spot, mode, limit) : 'safe';

  const nearestFlatAlt = useMemo(() => {
    if (!selectedItem || evaluateSpotGradeForMode(selectedItem.spot, mode, limit) === 'safe') return null;
    return flatsNear(selectedItem.spot, 1)[0] ?? null;
  }, [selectedItem, flatsNear, mode, limit]);

  const nearestFlatForBf = useMemo(() => {
    if (!selectedBfPlace) return null;
    const elev = resolveBfElevation(selectedBfPlace, bfElevations[selectedBfPlace.id]);
    if (evaluateBfGradeForMode(selectedBfPlace, mode, elev, limit) === 'safe') return null;
    return flatsNear(selectedBfPlace, 1)[0] ?? null;
  }, [selectedBfPlace, bfElevations, flatsNear, mode, limit]);

  /** 사진과 설명 자료. 아직 받는 중이면 null, 못 받았으면 'failed'. */
  const [mediaTable, setMediaTable] = useState<Record<string, PlaceMedia> | 'failed' | null>(null);
  const [mediaTry, setMediaTry] = useState(0);
  useEffect(() => {
    let alive = true;
    setMediaTable(null);
    loadPlaceMedia()
      .then((table) => alive && setMediaTable(table))
      .catch(() => alive && setMediaTable('failed'));
    return () => {
      alive = false;
    };
  }, [mediaTry]);
  const selectedMedia = selectedBfPlace && mediaTable && mediaTable !== 'failed' ? mediaTable[mediaKey(selectedBfPlace)] : undefined;

  const nearestFlatForLive = useMemo(() => {
    if (!selectedLive) return null;
    return flatsNear(selectedLive, 1)[0] ?? null;
  }, [selectedLive, flatsNear]);

  const hasWarning = Boolean(searchWarning);
  // 이름을 끝까지 정확히 적으면 핀을 누르지 않아도 그 장소의 카드를 연다.
  useEffect(() => {
    const name = normalizePlaceName(query);
    if (name.length < 2 || hasWarning) return;
    const spot = visibleItems.find((it) => [it.spot.name, ...(it.spot.aliases ?? [])].some((n) => normalizePlaceName(n) === name))?.spot;
    const same = spot ? [] : visibleBfPlaces.filter((p) => p.normName === name);
    if (!spot && same.length !== 1) return;
    setSelectedLive(null);
    setSelectedId(spot?.id ?? null);
    setSelectedBfPlace(spot ? null : same[0]);
  }, [query, hasWarning, visibleItems, visibleBfPlaces]);

  // Auto-select & fly to live lookup result when unregistered place is searched
  useEffect(() => {
    if (liveResults.length > 0 && visibleItems.length === 0 && visibleBfPlaces.length === 0) {
      setSelectedId(null);
      setSelectedBfPlace(null);
      setSelectedLive(liveResults[0]);
    } else if (liveResults.length === 0) {
      setSelectedLive(null);
    }
  }, [liveResults, visibleItems.length, visibleBfPlaces.length]);

  // Fetch live Open-Meteo elevation only if outdoor place has no baked elevation
  useEffect(() => {
    if (!selectedBfPlace || selectedBfPlace.isIndoor || selectedBfPlace.heightUnknown || selectedBfPlace.elevation || bfElevations[selectedBfPlace.id]) {
      return;
    }
    let alive = true;
    fetchBatchElevations([selectedBfPlace]).then((res) => {
      if (alive && Object.keys(res).length > 0) {
        setBfElevations((prev) => ({ ...prev, ...res }));
      }
    });
    return () => {
      alive = false;
    };
  }, [selectedBfPlace, bfElevations]);

  // React to external focus request (e.g., user clicks a nationwide search card in App.tsx)
  useEffect(() => {
    if (!focusedBfPlace) return;
    setSelectedId(null);
    setSelectedBfPlace(focusedBfPlace);
    focusedAtRef.current = Date.now();
    const map = mapRef.current;
    if (map) {
      map.setView([focusedBfPlace.lat, focusedBfPlace.lng], Math.max(map.getZoom(), 14), {
        animate: true,
        duration: 0.45,
      });
    }
    onClearFocusedBfPlace?.();
  }, [focusedBfPlace, activeFilter, onChangeFilter, onClearFocusedBfPlace]);

  // 지금 고른 곳을 다시 읽어서 판단한다. 같은 순간에 검색이 새로 연 카드를 닫지 않게 하려는 것이다.
  useEffect(() => {
    setSelectedId((id) => (id && !visibleItems.some((it) => it.spot.id === id) ? null : id));
  }, [visibleItems, selectedId]);

  useEffect(() => {
    setSelectedBfPlace((place) => (place && !visibleBfPlaces.some((p) => p.id === place.id) ? null : place));
  }, [visibleBfPlaces, selectedBfPlace]);

  const attachTileLayer = useCallback((map: L.Map, idx: number) => {
    const provider = TILE_PROVIDERS[idx];
    if (!provider) {
      setTilesReady(false);
      return;
    }
    let loadedCount = 0;
    let errorCount = 0;
    let revealed = false;
    let gaveUp = false;
    const tileLayer = L.tileLayer(provider.url, {
      subdomains: provider.subdomains,
      maxZoom: provider.maxZoom,
      attribution: provider.attribution,
      opacity: 0,
    });

    tileLayer.on('tileload', () => {
      loadedCount += 1;
      if (!revealed && loadedCount >= 4) {
        revealed = true;
        tileLayer.setOpacity(1);
        setTilesReady(true);
      }
    });

    tileLayer.on('load', () => {
      if (!revealed && loadedCount >= 2 && errorCount === 0) {
        revealed = true;
        tileLayer.setOpacity(1);
        setTilesReady(true);
      }
    });

    const useNext = () => {
      if (gaveUp || loadedCount >= 2 || providerIdxRef.current !== idx || mapRef.current !== map) return;
      gaveUp = true;
      map.removeLayer(tileLayer);
      setTilesReady(false);
      if (idx + 1 < TILE_PROVIDERS.length) {
        providerIdxRef.current = idx + 1;
        attachTileLayer(map, idx + 1);
      } else {
        setTilesFailed(true);
      }
    };
    tileLayer.on('tileerror', (event: L.TileErrorEvent) => {
      errorCount += 1;
      if (errorCount >= 3) useNext();
      // 몇 장만 못 받으면 지도에 빈칸이 남으므로, 그 조각만 세 번까지 다시 받는다.
      const tile = event.tile as HTMLImageElement;
      const tries = Number(tile.dataset.tries ?? 0);
      if (tries >= 3) return;
      tile.dataset.tries = String(tries + 1);
      const src = tile.src;
      window.setTimeout(() => {
        if (!tile.isConnected) return;
        tile.src = '';
        tile.src = src;
      }, 2000 * (tries + 1));
    });
    // 답이 없는 서버는 오류도 내지 않으므로, 오래 기다리게 하지 않고 다음 서버로 넘어간다.
    window.setTimeout(useNext, idx + 1 < TILE_PROVIDERS.length ? 6000 : 15000);

    tileLayer.addTo(map);
  }, []);

  // Initialize Leaflet map with guaranteed built-in Korea/Seoul vector base + progressive tile overlay
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: [36.15, 127.85],
      zoom: 7,
      minZoom: 6,
      zoomSnap: 0.25,
      maxZoom: 17,
      zoomControl: false,
      scrollWheelZoom: true,
      attributionControl: true,
    });

    const vectorPane = map.createPane('koreaVectorPane');
    vectorPane.style.zIndex = '150';
    vectorPane.style.pointerEvents = 'none';

    const labelPane = map.createPane('koreaLabelPane');
    labelPane.style.zIndex = '180';
    labelPane.style.pointerEvents = 'none';

    const vectorRenderer = L.svg({ pane: 'koreaVectorPane' });

    loadKoreaMap().then((korea) => {
      if (mapRef.current !== map) return;
      L.geoJSON(korea.land, {
        pane: 'koreaVectorPane',
        interactive: false,
        style: () => ({
          renderer: vectorRenderer,
          fillColor: '#fcfbf7',
          fillOpacity: 1,
          color: '#b9c2c8',
          weight: 1,
        }),
      }).addTo(map);
      L.polyline(korea.hanRiver, {
        pane: 'koreaVectorPane',
        renderer: vectorRenderer,
        interactive: false,
        color: '#8ec2de',
        weight: 8,
        opacity: 0.92,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(map);
      setMapLabels(korea.labels);
    });

    const baseLabelGroup = L.layerGroup().addTo(map);
    baseLabelGroupRef.current = baseLabelGroup;

    providerIdxRef.current = 0;
    setTilesReady(false);
    attachTileLayer(map, 0);

    L.control.zoom({ position: 'topleft' }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    layerGroupRef.current = layerGroup;

    map.on('click', () => {
      setSelectedId(null);
      setSelectedBfPlace(null);
      setSelectedLive(null);
    });

    map.on('zoomend moveend', () => {
      setCurrentZoom(map.getZoom());
      const b = map.getBounds();
      setViewBounds({
        north: b.getNorth(),
        south: b.getSouth(),
        east: b.getEast(),
        west: b.getWest(),
      });
      setZoomTick((t) => t + 1);
    });

    mapRef.current = map;

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
      setZoomTick((t) => t + 1);
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      baseLabelGroupRef.current = null;
    };
  }, [attachTileLayer]);

  const fitHome = useCallback(() => {
    if (!home) return;
    mapRef.current?.fitBounds(L.latLngBounds(home.at), { paddingTopLeft: [56, 64], paddingBottomRight: [56, 84], maxZoom: 12, animate: false });
  }, [home]);

  const fitAllVisible = useCallback(() => {
    // 움직이는 동안에는 Leaflet이 다음 이동을 무시해서, 자료가 늦게 오면 엉뚱한 곳에 멈춘다. 그래서 바로 옮긴다.
    const map = mapRef.current;
    if (!map) return;

    if (!isSearchActive && region === '전체') {
      map.fitBounds(
        [
          [33.15, 126.05],
          [38.55, 129.55],
        ],
        {
          paddingTopLeft: [16, 16],
          paddingBottomRight: [16, map.getSize().x < 560 ? 64 : 16],
          maxZoom: 8,
          animate: false,
        }
      );
      return;
    }

    if (warnedAt) {
      // Place the warned pin clear of the card: below it on phones, right of it on desktop.
      const zoom = 13;
      const size = map.getSize();
      const shift = size.x < 560 ? L.point(0, -size.y * 0.24) : L.point(-Math.min(size.x * 0.16, 200), 0);
      const center = map.unproject(map.project([warnedAt.lat, warnedAt.lng], zoom).add(shift), zoom);
      map.setView(center, zoom, { animate: false });
      return;
    }

    if (home && !isSearchActive) {
      fitHome();
      return;
    }

    if (!isSearchActive && visibleBfPlaces.length > 20) {
      // 대표 명소만 맞추면 제주 서쪽이나 경남처럼 명소가 적은 쪽이 잘린다. 울릉도처럼 멀리 떨어진 몇 곳은 뺀다.
      const places = [...visibleBfPlaces, ...visibleItems.map(({ spot }) => spot.coords)];
      const range = (values: number[]) => {
        const sorted = [...values].sort((x, y) => x - y);
        const cut = Math.floor(sorted.length * 0.02);
        return [sorted[cut], sorted[sorted.length - 1 - cut]];
      };
      const [south, north] = range(places.map((p) => p.lat));
      const [west, east] = range(places.map((p) => p.lng));
      map.fitBounds([[south, west], [north, east]], {
        paddingTopLeft: [28, 28],
        paddingBottomRight: [28, map.getSize().x < 560 ? 64 : 28],
        maxZoom: 12,
        animate: false,
      });
      return;
    }

    const coords: [number, number][] = [];
    if (visibleItems.length > 0) {
      visibleItems.forEach(({ spot }) => coords.push([spot.coords.lat, spot.coords.lng]));
    }
    if (
      (visibleItems.length === 0 || isSearchActive) &&
      visibleBfPlaces.length > 0
    ) {
      visibleBfPlaces.slice(0, 80).forEach((p) => coords.push([p.lat, p.lng]));
    }
    if (coords.length === 0 && liveResults.length > 0) {
      liveResults.forEach((lr) => coords.push([lr.lat, lr.lng]));
    }

    if (coords.length === 0) return;
    if (coords.length === 1) {
      map.setView(coords[0], 14, { animate: false });
      return;
    }
    const bounds = L.latLngBounds(coords);
    map.fitBounds(bounds, {
      padding: [48, 48],
      maxZoom: 13,
      animate: false,
    });
  }, [visibleItems, visibleBfPlaces, liveResults, isSearchActive, region, warnedAt, home]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const map = mapRef.current;
      if (!map) return;
      map.invalidateSize({ animate: false });
      // Clearing the search to focus one place must not zoom back out to the whole country.
      if (Date.now() - focusedAtRef.current > 600) fitAllVisible();
      const b = map.getBounds();
      setViewBounds({
        north: b.getNorth(),
        south: b.getSouth(),
        east: b.getEast(),
        west: b.getWest(),
      });
      setZoomTick((t) => t + 1);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [region, query, visibleItems.length, liveResults.length, activeFilter, fitAllVisible]);

  // Update vector map place labels based on zoom level (always show city names when external tiles haven't loaded)
  useEffect(() => {
    const map = mapRef.current;
    const labelGroup = baseLabelGroupRef.current;
    if (!map || !labelGroup) return;

    labelGroup.clearLayers();
    const zoom = map.getZoom();
    // 배경 지도에 이미 지명이 있다.
    if (tilesReady) return;
    const taken = picksOnly
      ? placeClimbs(map, shownClimbs, [], true).flatMap(({ climb, label }) => {
          const { x, y } = map.latLngToContainerPoint([climb.lat, climb.lng]);
          return [{ x, y, w: 16, h: 16 }, ...(label ? [label] : [])];
        })
      : [];

    mapLabels.forEach((lbl) => {
      if (lbl.level === 'city' && zoom >= 10) return;
      if ((lbl.level === 'gu' || lbl.level === 'water') && zoom < 10) return;
      const at = map.latLngToContainerPoint([lbl.lat, lbl.lng]);
      if (taken.some((t) => hits(t, { x: at.x, y: at.y, w: lbl.name.length * 13, h: 18 }))) return;
      L.marker([lbl.lat, lbl.lng], {
        pane: 'koreaLabelPane',
        interactive: false,
        icon: L.divIcon({
          className: 'map-geo-label-wrap',
          html: `<span class="map-geo-label ${lbl.level}">${lbl.name}</span>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
      }).addTo(labelGroup);
    });
  }, [zoomTick, isSearchActive, tilesReady, mapLabels, picksOnly, shownClimbs]);

  // Render unified zoom-progressive clusters and clean individual pins
  useEffect(() => {
    const map = mapRef.current;
    const layerGroup = layerGroupRef.current;
    if (!map || !layerGroup) return;

    layerGroup.clearLayers();

    const selectedKey = selectedId
      ? `core:${selectedId}`
      : selectedBfPlace
        ? `bf:${selectedBfPlace.id}`
        : selectedLive
          ? `live:${selectedLive.id}`
          : null;

    const grouped = buildUnifiedClusters(
      map,
      unifiedEntries,
      selectedKey,
      isSearchActive
    );

    const placed = placeClimbs(map, shownClimbs, grouped, picksOnly);
    const clusters = shownClimbs.some((c) => c.tone === 'pick') ? stepAside(map, grouped, placed) : grouped;
    placed.forEach((spot) => {
      const { climb, label } = spot;
      const at: [number, number] = [climb.lat, climb.lng];
      // 선은 묶음 밑에 깔아 숫자를 가리지 않게 한다.
      if (label) L.marker(at, { icon: createClimbIcon(climb, spot, 'line'), interactive: false, zIndexOffset: -5000 }).addTo(layerGroup);
      const marker = L.marker(at, {
        icon: createClimbIcon(climb, spot, 'label'),
        zIndexOffset: label ? 600 : 100,
        title: `${climb.name} ${climb.label}`,
      });
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        onOpenClimb(climb);
      });
      marker.addTo(layerGroup);
    });

    const crowded = findCrowded(map, clusters, selectedKey, placed.flatMap(({ label }) => (label ? [label] : [])), shownClimbs.some((c) => c.tone === 'pick') && map.getZoom() < 13);

    clusters.forEach((cluster) => {
      if (cluster.entries.length > 1) {
        const marker = L.marker([cluster.lat, cluster.lng], {
          icon: createUnifiedClusterIcon(cluster),
          zIndexOffset: cluster.isMacro ? 300 : 250,
          title: `${cluster.label ? `${cluster.label} ` : ''}${cluster.entries.length.toLocaleString()}곳 (눌러서 확대)`,
        });
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          const curZoom = map.getZoom();
          const b = L.latLngBounds(
            cluster.entries.slice(0, 400).map((en) => [en.lat, en.lng] as [number, number])
          );
          if (cluster.isMacro) {
            map.fitBounds(b, { padding: [36, 36], maxZoom: 10, animate: true });
            return;
          }
          const nextZoom = Math.min(curZoom + 2, 16);
          if (b.getNorthEast().equals(b.getSouthWest()) || curZoom >= 13) {
            map.setView([cluster.lat, cluster.lng], nextZoom, { animate: true });
          } else {
            map.fitBounds(b, { padding: [48, 48], maxZoom: Math.max(nextZoom, 13), animate: true });
          }
        });
        marker.addTo(layerGroup);
        return;
      }

      const entry = cluster.entries[0];
      if (entry.kind === 'core') {
        const { spot } = entry.item;
        const isHighlighted = spot.id === selectedId || spot.id === hoveredId;
        const zOffset = isHighlighted
          ? 1200
          : entry.grade === 'trap'
            ? 340
            : entry.grade === 'safe'
              ? 260
              : 200;

        const marker = L.marker([spot.coords.lat, spot.coords.lng], {
          icon: crowded.has(entryKey(entry)) && !isHighlighted ? createDotIcon(entry.grade) : createCorePinIcon(spot, entry.grade, isHighlighted),
          zIndexOffset: zOffset,
          title: `${spot.name} (${floorsText(spot.mobility)})`,
        });

        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          setSelectedBfPlace(null);
          setSelectedId(spot.id);
          const targetZoom = Math.max(map.getZoom(), 13);
          map.setView([spot.coords.lat, spot.coords.lng], targetZoom, {
            animate: true,
            duration: 0.35,
          });
          const listEl = listCardRefs.current.get(spot.id);
          if (listEl) {
            listEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        });

        marker.on('mouseover', () => setHoveredId(spot.id));
        marker.on('mouseout', () => setHoveredId((prev) => (prev === spot.id ? null : prev)));
        marker.addTo(layerGroup);
      } else if (entry.kind === 'bf') {
        const bf = entry.bf;
        const elev = resolveBfElevation(bf, bfElevations[bf.id]);
        const grade = evaluateBfGradeForMode(bf, mode, elev, limit);
        const isSelected = selectedBfPlace?.id === bf.id;
        const zOffset = isSelected ? 1200 : bf.genrank ? 240 : 120;

        const marker = L.marker([bf.lat, bf.lng], {
          icon: crowded.has(entryKey(entry)) ? createDotIcon(grade) : createBfPinIcon(bf, grade, isSelected, elev),
          zIndexOffset: zOffset,
          title: `${bf.name} · ${getBfFloorBadge(bf, elev, terrainLimit)}`,
        });

        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          setSelectedId(null);
          setSelectedLive(null);
          setSelectedBfPlace(bf);
          const targetZoom = Math.max(map.getZoom(), 13);
          map.setView([bf.lat, bf.lng], targetZoom, {
            animate: true,
            duration: 0.35,
          });
        });

        marker.addTo(layerGroup);
      } else {
        const lr = entry.live;
        const isSelected = selectedLive?.id === lr.id;
        const marker = L.marker([lr.lat, lr.lng], {
          icon: createLivePinIcon(lr, isSelected),
          zIndexOffset: isSelected ? 1300 : 400,
          title: `${lr.name} · ${lr.badgeLabel}`,
        });

        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          setSelectedId(null);
          setSelectedBfPlace(null);
          setSelectedLive(lr);
          const targetZoom = Math.max(map.getZoom(), 14);
          map.setView([lr.lat, lr.lng], targetZoom, {
            animate: true,
            duration: 0.35,
          });
        });

        marker.addTo(layerGroup);
      }
    });
  }, [
    unifiedEntries,
    mode,
    limit,
    selectedId,
    hoveredId,
    selectedBfPlace,
    selectedLive,
    bfElevations,
    isSearchActive,
    zoomTick,
    shownClimbs,
  ]);

  const handleListSelect = (spot: Spot) => {
    setSelectedBfPlace(null);
    setSelectedLive(null);
    setSelectedId(spot.id);
    setMobileSheetOpen(false);
    const map = mapRef.current;
    if (map) {
      map.setView([spot.coords.lat, spot.coords.lng], Math.max(map.getZoom(), 13), {
        animate: true,
        duration: 0.35,
      });
    }
    onOpenSpot(spot);
  };

  const handleSidebarBfSelect = (bf: BfPlace) => {
    setSelectedId(null);
    setSelectedLive(null);
    setSelectedBfPlace(bf);
    setMobileSheetOpen(false);
    const map = mapRef.current;
    if (map) {
      map.setView([bf.lat, bf.lng], Math.max(map.getZoom(), 14), {
        animate: true,
        duration: 0.35,
      });
    }
  };

  const selectedBfElev = selectedBfPlace
    ? resolveBfElevation(selectedBfPlace, bfElevations[selectedBfPlace.id])
    : undefined;
  const selectedBfGrade = selectedBfPlace ? evaluateBfGradeForMode(selectedBfPlace, mode, selectedBfElev, limit) : 'caution';
  const selectedBfBadge = selectedBfPlace ? getBfFloorBadge(selectedBfPlace, selectedBfElev, terrainLimit) : '';
  const selectedBfReason = selectedBfPlace ? getBfVerdictReason(selectedBfPlace, selectedBfElev, terrainLimit) : null;

  const courseFull = (coursePlaceUids?.size ?? 0) >= MAX_COURSE_STOPS;
  const hasPreviewOpen = Boolean(selectedItem || selectedBfPlace || selectedLive);

  const nothingFound =
    query.trim().length >= 2 && visibleItems.length === 0 && visibleBfPlaces.length === 0 && !searchWarning;

  return (
    <div id="explore-stage" className="map-stage-wrap map-stage-fullscreen" aria-label="인터랙티브 지도 및 연동 목록">
      <h1 className="sr-only">유명한 곳 말고, 무릎이 편한 곳부터 — 전국 명소 계단 지도</h1>


      <div className="map-unified-bar" role="toolbar" aria-label="지도 검색 및 필터">
        <div className="map-bar-left">
          <div className="map-search-box" ref={searchBoxRef}>
            <Search size={15} strokeWidth={1.7} className="map-search-icon" aria-hidden="true" />
            {region !== '전체' && (
              <button
                type="button"
                className="map-region-pill"
                onClick={() => onChangeRegion('전체')}
                title="지역 선택 해제"
              >
                {home?.name ?? region}
                <X size={11} strokeWidth={2} />
              </button>
            )}
            <input
              type="search"
              className="map-search-input"
              placeholder={region === '전체' ? '장소 검색 (남산, 화담숲)' : `${home ? `${home.name} 근처` : region} 검색`}
              value={query}
              onFocus={() => setSearchOpen(true)}
              onClick={() => setSearchOpen(true)}
              onChange={(e) => onChangeQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing && nothingFound) onLookupPlace();
              }}
              aria-label="전국 여행지 검색"
            />
            {query && (
              <button
                type="button"
                className="map-search-clear"
                onClick={() => onChangeQuery('')}
                aria-label="검색어 지우기"
              >
                <X size={13} strokeWidth={1.8} />
              </button>
            )}

            {nothingFound && liveLoading && (
              <div className="map-search-popover map-lookup" role="status"><p>전국 지도에서 찾고 있어요. 몇 초 걸려요.</p></div>
            )}
            {nothingFound && !liveLoading && liveResults.length === 0 && (
              <div className="map-search-popover map-lookup" role="status">
                <p>
                  {liveFailed
                    ? '지도 검색에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.'
                    : liveDone
                      ? '전국 지도에서도 찾지 못했어요. 정확한 이름으로 다시 검색해 보세요.'
                      : '목록에 없는 곳이에요.'}
                </p>
                {!liveDone && (
                  <button type="button" className="btn-primary" onClick={onLookupPlace}>
                    {liveFailed ? '다시 찾기' : '전국 지도에서 찾기'}
                  </button>
                )}
              </div>
            )}

            {searchOpen && !query.trim() && (
              <div className="map-search-popover" role="dialog" aria-label="지역 빠른 이동">
                <div className="map-popover-group">
                  <span className="map-popover-label">지역 바로 이동</span>
                  <div className="map-popover-chips">
                    {regions.map((r) => (
                      <button
                        key={r}
                        type="button"
                        className={`map-popover-chip ${region === r ? 'active' : ''}`}
                        onClick={() => {
                          onChangeRegion(r);
                          setSearchOpen(false);
                        }}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

              </div>
            )}
          </div>

          <div className="map-mode-select-wrap">
            <select
              className="map-mode-select"
              value={mode}
              onChange={(e) => onChangeMode(e.target.value as CompanionMode)}
              aria-label="동행 조건 선택"
            >
              <option value="knee">무릎 약한 부모님</option>
              <option value="wheelchair">휠체어 · 유모차</option>
            </select>
            <ChevronDown size={14} strokeWidth={1.8} className="map-mode-chevron" aria-hidden="true" />
          </div>
        </div>

        <div className="map-toolbar-chips" role="tablist" aria-label="장소 필터">
          {home && climbs.some((c) => c.tone === 'pick') && (
            <button
              type="button"
              role="tab"
              aria-selected={picksOnly}
              className={`map-toolbar-chip num ${picksOnly ? 'active' : ''}`}
              onClick={() => {
                setEveryPlace(false);
                onChangeQuery('');
                onChangeFilter('all');
                fitHome();
              }}
            >
              추천 {climbs.filter((c) => c.tone === 'pick').length}곳
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={activeFilter === 'all' && !picksOnly}
            className={`map-toolbar-chip num ${activeFilter === 'all' && !picksOnly ? 'active' : ''}`}
            onClick={() => {
              setEveryPlace(true);
              onChangeFilter('all');
            }}
          >
            전체
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeFilter === 'safe'}
            className={`map-toolbar-chip num ${activeFilter === 'safe' ? 'safe-active' : ''}`}
            onClick={() => onChangeFilter(activeFilter === 'safe' ? 'all' : 'safe')}
          >
            <i className="legend-dot safe" />
            {mode === 'wheelchair' ? '평지만' : '편한 곳'}
          </button>
          {(shownClimbs.length > 0 || unifiedEntries.some((e) => e.grade === 'caution')) && (
            <p className="map-climb-legend">
              {shownClimbs.some((c) => c.tone === 'pick') && <><i className="pick" />추천</>}
              {shownClimbs.some((c) => c.tone === 'hard') && <><i className="hard" />힘들어요</>}
              {shownClimbs.some((c) => c.tone === 'rest') && <><i className="rest" />쉬엄쉬엄</>}
              {!shownClimbs.some((c) => c.tone === 'rest') && unifiedEntries.some((e) => e.grade === 'caution') && <><i className="rest" />힘들 수도</>}
            </p>
          )}
        </div>
      </div>

      {/* 공공 자료에 출입구가 적힌 곳이 다른 지역은 절반쯤인데 전라는 열에 하나도 안 된다. */}
      {region === '전라' && <p className="map-region-note">전라도는 입구 정보가 적힌 곳이 적어요. 편한 곳이 더 있을 수 있어요.</p>}

      {tilesFailed && (
        <StatusNotice
          kind="failed"
          place="strip"
          title="도로 지도를 못 받아 경계만 보여요"
          onRetry={() => {
            const map = mapRef.current;
            if (!map) return;
            setTilesFailed(false);
            providerIdxRef.current = 0;
            attachTileLayer(map, 0);
          }}
        />
      )}

      <div className="map-split-layout">
        {mobileSheetOpen && (
          <div
            className="map-sheet-backdrop"
            aria-hidden="true"
            onClick={() => setMobileSheetOpen(false)}
          />
        )}

        <aside
          className={`map-list-pane ${mobileSheetOpen ? 'is-sheet-open' : ''}`}
          aria-label="지도 화면 연동 명소 목록"
        >
          <div className="map-sheet-handle" aria-hidden="true" />
          <div className="map-sidebar-head num">
            <div className="map-sidebar-head-copy">
              <strong className="map-sidebar-title">
                {picksOnly ? `${home!.name} 추천 ${climbs.filter((c) => c.tone === 'pick').length}곳${shownClimbs.some((c) => c.tone !== 'pick') ? '과 힘든 곳' : ''}` : isNationalOverview ? '전국 명소' : '이 화면 안 명소'}
              </strong>
              {!picksOnly && <span className="map-sidebar-sub">편한 곳부터 보여요</span>}
            </div>
            <button
              type="button"
              className="map-sheet-close-btn"
              onClick={() => setMobileSheetOpen(false)}
              aria-label="목록 닫기"
            >
              <X size={16} strokeWidth={1.8} />
            </button>
          </div>

          {!picksOnly && leftOutBar}

          <ol className="map-compact-list">
            {picksOnly ? (
              [...shownClimbs].sort((a, b) => Number(a.tone === 'hard') - Number(b.tone === 'hard')).map((climb) => (
                <li key={climb.name}>
                  <button
                    type="button"
                    className="map-list-card"
                    onClick={() => {
                      setMobileSheetOpen(false);
                      onOpenClimb(climb);
                    }}
                  >
                    {(climb.spot || climb.pick?.place?.photo) && (
                      <img className="map-list-thumb" src={photoUrl(climb.pick!)} alt="" loading="lazy" />
                    )}
                    <div className="map-list-info">
                      <strong className="map-list-name">{climb.name}</strong>
                      <span className={`map-list-floor ${climb.tone === 'hard' ? 'trap' : 'safe'} num`}>
                        {climb.tone === 'hard' ? `${climb.label}, 힘들어요` : visitText(climb.pick!)}
                      </span>
                    </div>
                  </button>
                </li>
              ))
            ) : visibleSidebarEntries.length === 0 ? (
              <li className="map-list-empty">
                <StatusNotice kind="empty" title="이 화면에는 맞는 곳이 없어요">지도를 옮기거나 축소해 보세요.</StatusNotice>
              </li>
            ) : (
              visibleSidebarEntries.map((entry) => {
                if (entry.kind === 'core') {
                  const { spot } = entry.item;
                  const isSelected = selectedId === spot.id;
                  const isHovered = hoveredId === spot.id;
                  return (
                    <li
                      key={spot.id}
                      ref={(el) => {
                        if (el) listCardRefs.current.set(spot.id, el);
                        else listCardRefs.current.delete(spot.id);
                      }}
                    >
                      <button
                        type="button"
                        className={`map-list-card ${isSelected ? 'selected' : ''} ${isHovered ? 'hovered' : ''}`}
                        onMouseEnter={() => setHoveredId(spot.id)}
                        onMouseLeave={() => setHoveredId(null)}
                        onFocus={() => setHoveredId(spot.id)}
                        onBlur={() => setHoveredId(null)}
                        onClick={() => handleListSelect(spot)}
                      >
                        <div className="map-list-info">
                          <div className="map-list-top">
                            <span className={`map-list-floor ${entry.grade} num`}>
                              <i className={`legend-dot ${entry.grade}`} />
                              {getCoreFloorBadge(spot, entry.grade)}
                            </span>
                            {spot.genrank.category_rank <= 50 && (
                              <span className="map-bf-gr-tag num">{spot.genrank.category_label} {spot.genrank.category_rank}위</span>
                            )}
                          </div>
                          <strong className="map-list-name">{spot.name}</strong>
                          <span className="map-list-meta num">
                            {spot.region} · {spot.is_indoor ? '실내' : '야외'} · 도보 {spot.mobility.walk_min}분
                          </span>
                        </div>
                      </button>
                    </li>
                  );
                }

                if (entry.kind === 'bf') {
                  const bf = entry.bf;
                  const elev = resolveBfElevation(bf, bfElevations[bf.id]);
                  const grade = evaluateBfGradeForMode(bf, mode, elev, limit);
                  const isSelected = selectedBfPlace?.id === bf.id;
                  return (
                    <li key={bf.id}>
                      <button
                        type="button"
                        className={`map-list-card ${isSelected ? 'selected' : ''}`}
                        onClick={() => handleSidebarBfSelect(bf)}
                      >
                        <div className="map-list-info">
                          <div className="map-list-top">
                            <span className={`map-list-floor ${grade} num`}>
                              <i className={`legend-dot ${grade}`} />
                              {getBfFloorBadge(bf, elev, terrainLimit)}
                            </span>
                            {bf.genrank && (
                              <span className="map-bf-gr-tag num">AI {shortCategory(bf.genrank.category)} {bf.genrank.rank}위</span>
                            )}
                          </div>
                          <strong className="map-list-name">{bf.name}</strong>
                          <span className="map-list-meta num">
                            {bf.loc} · {bf.isIndoor ? '실내' : '야외'} · {bf.cat}
                          </span>
                        </div>
                      </button>
                    </li>
                  );
                }

                const lr = entry.live;
                const isSelected = selectedLive?.id === lr.id;
                return (
                  <li key={lr.id}>
                    <button
                      type="button"
                      className={`map-list-card ${isSelected ? 'selected' : ''}`}
                      onClick={() => {
                        setSelectedId(null);
                        setSelectedBfPlace(null);
                        setSelectedLive(lr);
                        setMobileSheetOpen(false);
                        const map = mapRef.current;
                        if (map) {
                          map.setView([lr.lat, lr.lng], Math.max(map.getZoom(), 14), {
                            animate: true,
                            duration: 0.35,
                          });
                        }
                      }}
                    >
                      <div className="map-list-info">
                        <div className="map-list-top">
                          <span className={`map-list-floor ${lr.grade} num`}>
                            <i className={`legend-dot ${lr.grade}`} />
                            {lr.badgeLabel}
                          </span>
                        </div>
                        <strong className="map-list-name">{lr.name}</strong>
                        <span className="map-list-meta num">
                          {lr.address} · {lr.categoryLabel}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })
            )}

            {viewportEntries.length > visibleSidebarEntries.length && (
              <li className="map-list-more-hint num">
                외 {(viewportEntries.length - visibleSidebarEntries.length).toLocaleString()}곳 더 있어요 · 지도를 확대해 보세요
              </li>
            )}
          </ol>
        </aside>

        <div className={`map-canvas-pane ${picksOnly ? 'picks-only' : ''}`}>
          <div
            ref={mapContainerRef}
            className="leaflet-host"
            role="application"
            aria-label="국내 명소 계단·평지 위치 지도"
          />

          {searchWarning && <div className="map-warning-slot">{searchWarning}</div>}

          <div className="map-canvas-actions">
            <button
              type="button"
              className="map-canvas-fit-btn"
              onClick={fitAllVisible}
              title="현재 지역 전체가 보이게 맞춤"
            >
              <Maximize2 size={13} strokeWidth={1.7} />
              <span className="map-fit-label">처음 위치</span>
            </button>
            <button
              type="button"
              className={`map-canvas-loc-btn ${locating ? 'is-loading' : ''}`}
              onClick={handleLocateMe}
              disabled={locating}
              title="내 위치 주변 평지 보기"
              aria-label="내 위치로 이동"
            >
              <LocateFixed size={15} strokeWidth={1.9} />
            </button>
          </div>

          {(locToast || liveLoading) && (
            <div className="map-loc-toast" role="status">
              {locToast || `“${query.trim()}” 찾는 중…`}
            </div>
          )}

          {!hasPreviewOpen && !mobileSheetOpen && (
            <button
              type="button"
              className="map-mobile-sheet-trigger num"
              onClick={() => setMobileSheetOpen(true)}
            >
              <List size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>
                목록으로 보기
              </span>
              <ChevronUp size={14} strokeWidth={1.9} aria-hidden="true" />
            </button>
          )}

          {selectedItem && (
            <div key={selectedItem.spot.id} className="map-preview-card map-place-card" role="region" aria-label={`${selectedItem.spot.name} 설명`}>
              <div className="map-place-scroll">
                <img src={getSpotPhotoUrl(selectedItem.spot.id)} alt={photoAlt(selectedItem.spot)} className="map-place-photo" />
                <div className="map-place-body">
                  <strong className="map-place-name">{selectedItem.spot.name}</strong>
                  <p className={`map-place-floor ${selectedGrade} num`}>{getCoreFloorBadge(selectedItem.spot, selectedGrade)}</p>
                  <p className="map-place-intro">{placeIntro(selectedItem.spot.id)}</p>
                  <p className="map-place-note">
                    {selectedItem.spot.mobility.stairs_note}
                    {selectedGrade !== 'safe' && (
                      <>
                        . <b>{selectedItem.spot.mobility.can_bypass ? '덜 걷는 길' : '피하기 어려운 계단'}</b>{' '}
                        {selectedItem.spot.mobility.bypass_tip}
                      </>
                    )}
                  </p>
                  <button type="button" className="map-place-more" onClick={() => onOpenSpot(selectedItem.spot)}>
                    편의시설까지 자세히 보기
                  </button>
                  <PhotoCreditLine spotId={selectedItem.spot.id} />
                </div>
              </div>

              {onToggleCoursePlace && (
                <div className="map-preview-course-bar">
                  <button
                    type="button"
                    className={`map-course-toggle-btn ${coursePlaceUids?.has(`core:${selectedItem.spot.id}`) ? 'added' : ''}`}
                    disabled={courseFull && !coursePlaceUids?.has(`core:${selectedItem.spot.id}`)}
                    onClick={() => onToggleCoursePlace(spotToCoursePlace(selectedItem.spot))}
                  >
                    {coursePlaceUids?.has(`core:${selectedItem.spot.id}`) ? (
                      <>
                        <Check size={13} strokeWidth={2.2} /> 코스에 담김
                      </>
                    ) : (
                      <>
                        {!courseFull && <Plus size={13} strokeWidth={2.2} />} {courseFull ? `${MAX_COURSE_STOPS}곳이 다 찼어요` : '코스에 담기'}
                      </>
                    )}
                  </button>
                  {onOpenCourseTab && (coursePlaceUids?.size || 0) > 0 && (
                    <button
                      type="button"
                      className="map-course-go-btn num"
                      onClick={onOpenCourseTab}
                    >
                      코스 보기 ({coursePlaceUids?.size}) <ArrowUpRight size={12} />
                    </button>
                  )}
                </div>
              )}

              {nearestFlatAlt && (
                <button
                  type="button"
                  className="map-alt-strip"
                  onClick={() => onPickAlternative(nearestFlatAlt)}
                >
                  <Navigation size={13} strokeWidth={1.8} aria-hidden="true" />
                  <span>
                    대신 갈 가까운 곳:{' '}
                    <strong>{nearestFlatAlt.name}</strong>{' '}
                    <span className="num">
                      ({nearestFlatAlt.km < 1 ? `${Math.round(nearestFlatAlt.km * 1000)}m` : `${nearestFlatAlt.km.toFixed(1)}km`})
                    </span>
                  </span>
                  <ArrowUpRight size={13} strokeWidth={1.8} aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                className="map-preview-close"
                onClick={() => setSelectedId(null)}
                aria-label="미리보기 닫기"
              >
                <X size={15} strokeWidth={1.7} />
              </button>
            </div>
          )}

          {!selectedItem && selectedBfPlace && (
            <div key={selectedBfPlace.id} className="map-preview-card map-place-card" role="region" aria-label={`${selectedBfPlace.name} 설명`}>
              <div className="map-place-scroll">
                <PlacePhoto
                  place={selectedBfPlace}
                  media={selectedMedia}
                  state={mediaTable === null ? 'loading' : mediaTable === 'failed' ? 'failed' : 'ready'}
                  onRetry={() => setMediaTry((n) => n + 1)}
                />
                <div className="map-place-body">
                  <strong className="map-place-name">{selectedBfPlace.name}</strong>
                  <p className={`map-place-floor ${selectedBfGrade} num`}>{selectedBfBadge}</p>
                  <PlaceText place={selectedBfPlace} media={selectedMedia} />
                  {selectedBfReason && !(selectedBfPlace.isIndoor && selectedBfGrade === 'caution') && <p className="map-place-note num">{selectedBfReason}</p>}
                  <FacilityTags flags={selectedBfPlace.flags} />
                  <p className="map-place-note">
                    {selectedBfPlace.loc}
                    {selectedBfPlace.genrank && (
                      <>
                        {' · '}
                        <a href={selectedBfPlace.genrank.url} target="_blank" rel="noopener noreferrer" className="num">
                          AI 추천 {shortCategory(selectedBfPlace.genrank.category)} {selectedBfPlace.genrank.rank}위, {formatWeek(selectedBfPlace.genrank.weekStart)}
                        </a>
                      </>
                    )}
                  </p>
                  {selectedBfPlace.climb && (
                    <p className="photo-credit">
                      층수 근거:{' '}
                      {selectedBfPlace.climb.sources.map((url, i) => (
                        <a key={url} href={url} target="_blank" rel="noopener noreferrer">[{i + 1}]</a>
                      ))}
                    </p>
                  )}
                  <PlaceSource media={selectedMedia} />
                </div>
              </div>

              {onToggleCoursePlace && (
                <div className="map-preview-course-bar">
                  <button
                    type="button"
                    className={`map-course-toggle-btn ${coursePlaceUids?.has(`bf:${selectedBfPlace.id}`) ? 'added' : ''}`}
                    disabled={courseFull && !coursePlaceUids?.has(`bf:${selectedBfPlace.id}`)}
                    onClick={() =>
                      onToggleCoursePlace(
                        bfToCoursePlace(selectedBfPlace, bfElevations[selectedBfPlace.id])
                      )
                    }
                  >
                    {coursePlaceUids?.has(`bf:${selectedBfPlace.id}`) ? (
                      <>
                        <Check size={13} strokeWidth={2.2} /> 코스에 담김
                      </>
                    ) : (
                      <>
                        {!courseFull && <Plus size={13} strokeWidth={2.2} />} {courseFull ? `${MAX_COURSE_STOPS}곳이 다 찼어요` : '코스에 담기'}
                      </>
                    )}
                  </button>
                  {onOpenCourseTab && (coursePlaceUids?.size || 0) > 0 && (
                    <button
                      type="button"
                      className="map-course-go-btn num"
                      onClick={onOpenCourseTab}
                    >
                      코스 보기 ({coursePlaceUids?.size}) <ArrowUpRight size={12} />
                    </button>
                  )}
                </div>
              )}

              {nearestFlatForBf && (
                <button
                  type="button"
                  className="map-alt-strip"
                  onClick={() => onPickAlternative(nearestFlatForBf)}
                >
                  <Navigation size={13} strokeWidth={1.8} aria-hidden="true" />
                  <span>
                    대신 갈 곳:{' '}
                    <strong>{nearestFlatForBf.name}</strong>{' '}
                    <span className="num">(약 {Math.max(1, Math.round(nearestFlatForBf.km))}km)</span>
                  </span>
                  <ArrowUpRight size={13} strokeWidth={1.8} aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                className="map-preview-close"
                onClick={() => setSelectedBfPlace(null)}
                aria-label="미리보기 닫기"
              >
                <X size={15} strokeWidth={1.7} />
              </button>
            </div>
          )}

          {!selectedItem && !selectedBfPlace && selectedLive && (
            <div className="map-preview-card map-bf-preview" role="region" aria-label={`${selectedLive.name} 실시간 경사 판정`}>
              <div className="map-bf-preview-body">
                <div className="map-preview-badges num">
                  <span className={`map-preview-floor ${selectedLive.grade}`}>
                    <i className={`badge-dot ${selectedLive.grade}`} />
                    {selectedLive.badgeLabel}
                  </span>
                  <span className="map-preview-rank">공공 무장애 미등록</span>
                </div>

                <div className="map-preview-title-row">
                  <strong className="map-preview-name">{selectedLive.name}</strong>
                  <MiniTerrainSvg
                    floors={selectedLive.elevation ? selectedLive.elevation.estFloors : 3}
                    grade={selectedLive.grade}
                    width={54}
                    height={22}
                  />
                </div>

                <p className={`place-verdict-line ${selectedLive.grade} num`}>{selectedLive.verdictReason}</p>
                <p className="map-preview-note num">
                  <MapPin size={11} strokeWidth={1.7} style={{ verticalAlign: '-1px', marginRight: 3 }} />
                  {selectedLive.address} · {selectedLive.categoryLabel}
                </p>
              </div>

              {nearestFlatForLive && (
                <button
                  type="button"
                  className="map-alt-strip"
                  onClick={() => onPickAlternative(nearestFlatForLive)}
                >
                  <Navigation size={13} strokeWidth={1.8} aria-hidden="true" />
                  <span>
                    대신 갈 곳:{' '}
                    <strong>{nearestFlatForLive.name}</strong>{' '}
                    <span className="num">(약 {Math.max(1, Math.round(nearestFlatForLive.km))}km)</span>
                  </span>
                  <ArrowUpRight size={13} strokeWidth={1.8} aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                className="map-preview-close"
                onClick={() => setSelectedLive(null)}
                aria-label="미리보기 닫기"
              >
                <X size={15} strokeWidth={1.7} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

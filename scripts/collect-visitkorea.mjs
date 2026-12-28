/**
 * Refills the barrier-free facilities of the 48 places from the Korea Tourism Organization's
 * official open API (data.go.kr 15101897, KorWithService2).
 *   TOUR_API_KEY=... node scripts/collect-visitkorea.mjs
 * The key is read from the environment only. TOUR_API_BASE can point at a test server.
 * Nothing is written unless every request succeeded.
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const KEY = process.env.TOUR_API_KEY;
const BASE = process.env.TOUR_API_BASE || 'https://apis.data.go.kr/B551011/KorWithService2';
const FILE = fileURLToPath(new URL('../src/data/spots.json', import.meta.url));
const MAX_KM = 2;
/** Mountains and parks are registered at a trailhead or office far from the point on our map. */
const WIDE_KM = { 'spot-22': 15, 'spot-30': 50, 'spot-37': 30, 'spot-40': 40, 'spot-46': 15 };
/** Name search picks a neighbour for these, so the content id is pinned. */
const FIXED = { 'spot-15': '126510', 'spot-16': '126498', 'spot-18': '125555' };
const FIXED_KEYWORD = { 'spot-15': '종묘', 'spot-16': '롯데월드', 'spot-18': '수원 화성' };
/** Only this district of the park matches the route on our map; otherwise the place stays unregistered. */
const DISTRICT = { 'spot-30': /통영/, 'spot-37': /노고단|성삼재|구례/ };

const PHYSICAL = {
  parking: '주차 위치', route: '접근 경로', publictransport: '대중교통 경로', ticketoffice: '매표소',
  promotion: '홍보물', wheelchair: '휠체어 대여', exit: '출입구', elevator: '엘리베이터',
  restroom: '장애인 화장실', auditorium: '관람석', room: '장애인 객실', handicapetc: '지체장애 기타',
};
const SENSORY = {
  braileblock: '점자 블록', helpdog: '보조견 동반', guidehuman: '안내 요원', audioguide: '오디오가이드',
  bigprint: '큰 글자 안내물', brailepromotion: '점자 안내물', guidesystem: '유도 안내', blindhandicapetc: '시각장애 기타',
  signguide: '수어 안내', videoguide: '자막 영상 안내', hearingroom: '청각장애 객실', hearinghandicapetc: '청각장애 기타',
};
const INFANTS = { stroller: '유모차 대여', lactationroom: '수유실', babysparechair: '유아용 의자', infantsfamilyetc: '영유아 기타' };
const LABELS = { ...PHYSICAL, ...INFANTS, ...SENSORY };

const norm = (s) => String(s || '').replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/[^0-9A-Za-z가-힣]/g, '').toLowerCase();
const clean = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const isNo = (v) => /^(없음|불가|미설치|해당\s*없음)/.test(v);

function km(a, b) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

async function call(path, params) {
  const q = new URLSearchParams({ serviceKey: KEY, MobileOS: 'ETC', MobileApp: 'StairsMap', _type: 'json', numOfRows: '50', pageNo: '1', ...params });
  const res = await fetch(`${BASE}/${path}?${q}`);
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`${path}: HTTP ${res.status} ${text.slice(0, 160)}`); }
  const head = body.response?.header;
  if (head?.resultCode !== '0000') throw new Error(`${path}: ${head?.resultCode ?? body.resultCode} ${head?.resultMsg ?? body.resultMsg}`);
  const item = body.response.body?.items?.item;
  return item ? [item].flat() : [];
}

async function findPlace(spot) {
  if (FIXED[spot.id]) {
    const hit = (await call('searchKeyword2', { keyword: FIXED_KEYWORD[spot.id] })).find((h) => String(h.contentid) === FIXED[spot.id]);
    if (!hit) throw new Error(`${spot.id} ${spot.name}: 고정 번호 ${FIXED[spot.id]}을 찾지 못했어요.`);
    return { ...hit, km: km(spot.coords, { lat: Number(hit.mapy), lng: Number(hit.mapx) }) };
  }
  const words = [...new Set([spot.visitkorea.title, spot.name, ...spot.aliases, spot.name.split(' ')[0]].filter(Boolean))];
  const names = words.map(norm);
  const limit = WIDE_KM[spot.id] || MAX_KM;
  for (const keyword of words) {
    const hits = (await call('searchKeyword2', { keyword }))
      .map((h) => ({ ...h, key: norm(h.title), km: km(spot.coords, { lat: Number(h.mapy), lng: Number(h.mapx) }) }))
      .filter((h) => h.km <= limit && names.some((n) => h.key.includes(n) || n.includes(h.key)))
      .filter((h) => !DISTRICT[spot.id] || DISTRICT[spot.id].test(`${h.title} ${h.addr1 || ''}`))
      .sort((a, b) => Number(names.includes(b.key)) - Number(names.includes(a.key)) || a.km - b.km);
    if (hits[0]) return hits[0];
  }
  return null;
}

function toVisitkorea(spot, hit, row) {
  if (!hit || !row) {
    return { registered: false, title: null, cotId: null, url: 'https://access.visitkorea.or.kr/', physicalCnt: 0, elderlyCnt: 0, infantsCnt: 0, totalCnt: 0, highlights: ['무장애 정보 미등록'], details: {} };
  }
  const has = (k) => clean(row[k]) && !isNo(clean(row[k]));
  const count = (group) => Object.keys(group).filter(has).length;
  const details = Object.fromEntries(Object.keys(LABELS).filter((k) => clean(row[k])).map((k) => [LABELS[k], clean(row[k])]));
  const highlights = [
    has('wheelchair') && '휠체어 대여', has('elevator') && '엘리베이터', has('restroom') && '장애인 화장실',
    has('stroller') && '유모차 대여', has('parking') && '장애인 주차',
  ].filter(Boolean).slice(0, 3);
  const old = spot.visitkorea;
  return {
    registered: true, title: clean(hit.title), contentId: String(hit.contentid),
    // The open API gives no page id, and the pages saved for the pinned places are their neighbours'.
    cotId: FIXED[spot.id] ? null : old.cotId, url: FIXED[spot.id] ? 'https://access.visitkorea.or.kr/' : old.url,
    physicalCnt: count(PHYSICAL), elderlyCnt: Number(has('wheelchair')) + Number(has('elevator')) + Number(has('restroom')),
    infantsCnt: count(INFANTS), totalCnt: count(LABELS), highlights, details,
  };
}

/** Same weights as the first release; a place without a confirmed height counts by its grade. */
function score(spot) {
  const { mobility: m, visitkorea: v, is_indoor: indoor } = spot;
  const f = m.apartment_floors ?? { trap: 14, caution: 5, safe: 1 }[m.grade];
  const reg = v.registered;
  const wheels = Math.min(12, Number((v.details['휠체어 대여'] || '').match(/(\d+)\s*대/)?.[1] || (v.details['휠체어 대여'] ? 3 : 0)));
  const tie = Math.min(3.5, Math.log1p(Math.max(0.5, spot.genrank.score)) * 0.65);
  const cap = (x) => Math.round(Math.max(5, Math.min(99.5, x)) * 10) / 10;
  const knee = cap(67.5 - Math.min(66, f * 2.25) - Math.max(0, m.walk_min - 20) * 0.35 + (reg ? v.elderlyCnt * 4.2 + Math.min(14, v.physicalCnt * 0.8) : -14) + (indoor ? 3.2 : 0) + (m.can_bypass ? 0 : -10) + tie * 0.4);
  const wheelchair = cap(66.5 - Math.min(72, f * 3.1) - (f >= 1 ? 6.5 : 0) + (reg ? v.physicalCnt * 1.4 + wheels * 0.72 : -18) + (indoor ? 4 : 0) + (m.can_bypass ? 0 : -18) + tie * 0.3);
  const stroller = cap(61.5 - Math.min(68, f * 2.75) - (f >= 2 ? 3.5 : 0) + (reg ? v.infantsCnt * 3.8 + Math.min(9.5, v.physicalCnt * 0.52) + (v.details['유모차 대여'] ? 4.2 : 0) : -15) + (indoor ? 3.8 : 0) + (m.can_bypass ? 0 : -14) + tie * 0.35);
  const short_walk = cap(89.5 - Math.max(0, m.walk_min - 10) * 1.45 - Math.min(45, f * 1.65) + (reg ? Math.min(6, v.elderlyCnt * 1.2 + v.physicalCnt * 0.25) : -10) + (indoor ? 2.5 : 0) + tie * 0.25);
  return { overall: Math.round(((knee + wheelchair + stroller + short_walk) / 4) * 10) / 10, knee, wheelchair, stroller, short_walk };
}

if (!KEY) {
  console.error('TOUR_API_KEY가 없어요. data.go.kr에서 받은 키를 환경변수로 넣어 주세요.');
  process.exit(1);
}
const spots = JSON.parse(fs.readFileSync(FILE, 'utf8'));
for (const spot of spots) {
  const hit = await findPlace(spot);
  const row = hit ? (await call('detailWithTour2', { contentId: hit.contentid }))[0] : null;
  spot.visitkorea = toVisitkorea(spot, hit, row);
  spot.scores = score(spot);
  const v = spot.visitkorea;
  console.log(`${spot.id} ${spot.name} -> ${v.registered ? `${v.title} (${hit.km.toFixed(1)}km, ${v.totalCnt}항목)` : '없음'}`);
}
fs.writeFileSync(FILE, JSON.stringify(spots, null, 2));

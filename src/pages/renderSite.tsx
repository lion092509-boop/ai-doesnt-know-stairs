import { placeIntro } from '../utils/placeIntro';
import { photoCredit } from '../utils/photoCredits';
import { floorsText } from '../utils/floors';
import { purposesOfSpot } from '../utils/purpose';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import auditJson from '../data/audit.json';
import spotsJson from '../data/spots.json';
import type { AuditData, Spot } from '../types';
import { loadBfPlaces, normalizePlaceName } from '../utils/bfPlaces';
import { findFlatAlternatives } from '../utils/hiddenSpots';
import { placePath } from '../utils/placeUrl';
import { CategoryPage, floorText, HomeFallback, PlaceIndexPage, PlacePage, QuestionPage } from './StaticPages';

const SPOTS = spotsJson as unknown as Spot[];
const AUDIT = auditJson as unknown as AuditData;
const SITE_NAME = 'AI는 계단을 몰라요';

export interface PageMeta {
  /** Site-relative URL path, percent-encoded, ending in "/". Empty for the home page. */
  path: string;
  title: string;
  description: string;
  /** File name under og/, without extension. */
  og: string;
}

/** What the share-card generator draws. */
export interface OgCard {
  og: string;
  photo: string;
  kicker: string;
  title: string;
  value: string;
  grade: 'safe' | 'caution' | 'trap';
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function headTags(meta: PageMeta, siteUrl: string, jsonLd?: object): string {
  const url = siteUrl + meta.path;
  const image = `${siteUrl}og/${meta.og}.jpg`;
  return [
    `<title>${esc(meta.title)}</title>`,
    `<meta name="description" content="${esc(meta.description)}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:locale" content="ko_KR" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:title" content="${esc(meta.title)}" />`,
    `<meta property="og:description" content="${esc(meta.description)}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : '',
  ]
    .filter(Boolean)
    .join('\n    ');
}

function placeMeta(spot: Spot): PageMeta {
  const { stairs_note, bypass_tip, walk_min, apartment_floors } = spot.mobility;
  const height = apartment_floors === 0 ? '평지 관람' : apartment_floors === null ? floorsText(spot.mobility) : `걸으면 아파트 약 ${apartment_floors}층 높이`;
  return {
    path: placePath(spot.name),
    title: `${spot.name} 계단·휠체어 정보, ${height}`,
    description: `${stairs_note}. 걷는 시간 약 ${walk_min}분. ${bypass_tip}`,
    og: spot.id,
  };
}

function placeJsonLd(spot: Spot, siteUrl: string): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'TouristAttraction',
    name: spot.name,
    alternateName: spot.aliases,
    description: `${placeIntro(spot.id)} ${spot.mobility.stairs_note}`,
    url: siteUrl + placePath(spot.name),
    ...(photoCredit(spot.id) && { image: `${siteUrl}photos/${spot.id}.jpg` }),
    geo: { '@type': 'GeoCoordinates', latitude: spot.coords.lat, longitude: spot.coords.lng },
    sameAs: [spot.genrank.url, ...(spot.visitkorea.cotId ? [spot.visitkorea.url] : [])],
  };
}

const HOME_META: PageMeta = {
  path: '',
  title: 'AI는 계단을 몰라요: 부모님과 가기 편한 평지 명소와 코스',
  description:
    'AI가 추천한 국내 명소의 계단과 경사를 아파트 층수로 보여 주고, 무릎 약한 부모님과 휠체어·유모차 동행에 맞춰 가까운 평지 코스로 다시 짜 드려요.',
  og: 'home',
};

const INDEX_META: PageMeta = {
  path: 'place/',
  title: `국내 명소 ${SPOTS.length}곳 계단 높이, 지역별로 보기 | ${SITE_NAME}`,
  description: `서울, 경기, 강원, 제주 등 국내 명소 ${SPOTS.length}곳을 걸어서 둘러볼 때 오르는 높이를 아파트 층수로 정리했어요.`,
  og: 'home',
};

const collections = AUDIT.categories.map((audit) => {
  const spots = SPOTS.filter((s) => s.genrank.category === audit.category).sort(
    (a, b) => a.genrank.category_rank - b.genrank.category_rank
  );
  const meta: PageMeta = {
    path: `category/${audit.category}/`,
    title: `${audit.label} AI 추천 순위와 계단 높이 | ${SITE_NAME}`,
    description: `AI가 추천한 ${audit.label} 중 ${spots
      .slice(0, 3)
      .map((s) => `${s.name}(${floorText(s)})`)
      .join(', ')} 등 ${spots.length}곳의 계단 높이와 휠체어·유모차 이동 난이도를 순위와 함께 볼 수 있어요.`,
    og: audit.category,
  };
  return { audit, spots, meta };
}).filter(({ spots }) => spots.length > 0);

const questionSlug = AUDIT.family_question_evidence[0].question_slug;
const questionText = AUDIT.family_question_evidence[0].question_text;
const answers = AUDIT.family_question_evidence.map((evidence) => {
  const text = normalizePlaceName(evidence.excerpt);
  return { evidence, places: SPOTS.filter((s) => text.includes(normalizePlaceName(s.name))) };
});
const QUESTION_META: PageMeta = {
  path: `question/${questionSlug}/`,
  title: `“${questionText}” AI ${answers.length}개의 답과 계단 높이 | ${SITE_NAME}`,
  description: `“${questionText}”라고 물었을 때 ${answers.map((a) => a.evidence.model).join(', ')}가 내놓은 답과, 그 안에 나온 명소의 계단 높이를 함께 정리했어요.`,
  og: questionSlug,
};

export function ogCards(): OgCard[] {
  const place = (s: Spot): OgCard => ({
    og: s.id,
    photo: s.id,
    kicker: s.mobility.apartment_floors === 0 ? '계단 걱정 없는 곳' : '걸어서 둘러보면',
    title: s.name,
    value: floorsText(s.mobility),
    grade: s.mobility.grade,
  });
  const tower = SPOTS.find((s) => s.name === 'N서울타워') || SPOTS[0];
  return [
    { ...place(tower), og: 'home', kicker: 'N서울타워를 걸어서 오르면', title: SITE_NAME },
    { ...place(SPOTS.find((s) => s.name === '고수동굴') || tower), og: questionSlug, kicker: '고수동굴을 걸어서 둘러보면', title: questionText },
    ...collections.map(({ audit, spots, meta }) => ({
      ...place(spots[0]),
      og: meta.og,
      kicker: `${spots[0].name}, 걸어서 둘러보면`,
      title: audit.label,
    })),
    ...SPOTS.map(place),
  ];
}

export async function renderSite(siteUrl: string): Promise<{
  home: { head: string; body: string };
  pages: { path: string; head: string; body: string }[];
}> {
  const bfList = await loadBfPlaces();
  const page = (meta: PageMeta, element: ReactElement, jsonLd?: object) => ({
    path: meta.path,
    head: headTags(meta, siteUrl, jsonLd),
    body: renderToStaticMarkup(element),
  });

  return {
    home: {
      head: headTags(HOME_META, siteUrl),
      body: renderToStaticMarkup(<HomeFallback spots={SPOTS} audit={AUDIT} />),
    },
    pages: [
      page(INDEX_META, <PlaceIndexPage spots={SPOTS} audit={AUDIT} root="../" />),
      ...collections.map(({ audit, spots, meta }) =>
        page(meta, <CategoryPage audit={audit} spots={spots} weekStart={AUDIT.week_start} root="../../" />)
      ),
      page(QUESTION_META, <QuestionPage answers={answers} weekStart={AUDIT.week_start} root="../../" />),
      ...SPOTS.map((spot) => {
        const origin = { ...spot.coords, norm: normalizePlaceName(spot.name), purposes: purposesOfSpot(spot) };
        return page(
          placeMeta(spot),
          <PlacePage
            spot={spot}
            alternatives={findFlatAlternatives(origin, SPOTS, bfList, 'knee', {})}
            neighbors={SPOTS.filter((s) => s.region === spot.region && s.id !== spot.id)}
            root="../../"
          />,
          placeJsonLd(spot, siteUrl)
        );
      }),
    ],
  };
}

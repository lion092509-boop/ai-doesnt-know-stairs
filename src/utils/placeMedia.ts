import { isIndoorBfPlace, type BfPlace } from './bfPlaces';

export interface PlaceMedia {
  /** Introduction, taken from the source named in `textFrom`. */
  text?: string;
  textFrom?: 'tour' | 'wiki';
  textUrl?: string;
  /** File name in public/places. */
  photo?: string;
  /** Licences without the right to change a picture are shown whole, never cropped. */
  whole?: boolean;
  author?: string;
  license?: string;
  licenseUrl?: string;
  photoUrl?: string;
}

type MediaTable = Record<string, PlaceMedia>;

let pending: Promise<MediaTable> | null = null;

export function loadPlaceMedia(): Promise<MediaTable> {
  pending ??= import('../data/placeMedia.json').then((mod) => (mod.default || mod) as MediaTable);
  // 한 번 못 받았다고 계속 실패로 남지 않게, 다음에 다시 받는다.
  pending.catch(() => {
    pending = null;
  });
  return pending;
}

/** Names repeat across the country, so the latitude is part of the key. */
export function mediaKey(place: Pick<BfPlace, 'name' | 'lat'>): string {
  return `${place.name}|${place.lat}`;
}

export function placePhotoUrl(file: string): string {
  return `${import.meta.env.BASE_URL}places/${file}`;
}

const KIND: Record<string, string> = {
  '기타전시/박물관': '전시관이에요',
  '대형전시/박물관': '큰 박물관이에요',
  '전시/기념관': '기념관이에요',
  미술관: '미술관이에요',
  대형미술관: '큰 미술관이에요',
  '대형기념관/묘역': '기념 공간이에요',
  관광지: '관광지예요',
  유명관광지: '관광지예요',
  명승지: '경치 좋은 곳이에요',
  해수욕장: '바닷가예요',
  '휴양림/수목원': '숲이에요',
  식물원: '식물원이에요',
  동물원: '동물원이에요',
  '아쿠아리움/대형수족관': '수족관이에요',
  '일반유원지/일반놀이공원': '유원지예요',
  일반유원지: '유원지예요',
  '테마공원/대형놀이공원': '테마공원이에요',
  '대형시민/도심공원': '도심 공원이에요',
  '성/성터': '옛 성터예요',
  '궁궐/종묘': '옛 궁궐이나 사당이에요',
  국립공원: '국립공원이에요',
  도립공원: '도립공원이에요',
  '시립/군립공원': '공원이에요',
  눈썰매장: '눈썰매장이에요',
  워터파크: '물놀이장이에요',
  스키장: '스키장이에요',
};

/** Says only what the public record says: where it is and what kind of place it is. */
export function plainIntro(place: Pick<BfPlace, 'loc' | 'cat'>): string {
  const kind = KIND[place.cat] ?? (isIndoorBfPlace(place.cat) ? '실내 시설이에요' : '야외 시설이에요');
  return `${place.loc}에 있는 ${kind}.`;
}

/** What the record confirms. Everything else is unknown, not absent. */
export function confirmedFacilities(flags: BfPlace['flags']): { yes: string[]; ask: string[] } {
  const rows: [boolean, string, string][] = [
    [flags.entrance, '장애인용 출입문 있음', '출입문'],
    [flags.wheelchair, '휠체어 빌릴 수 있음', '휠체어 대여'],
    [flags.restroom, '장애인 화장실 있음', '화장실'],
    [flags.parking, '장애인 주차장 있음', '주차'],
  ];
  return { yes: rows.filter((r) => r[0]).map((r) => r[1]), ask: rows.filter((r) => !r[0]).map((r) => r[2]) };
}

import type { Spot } from '../types';

/** 그곳에 가는 이유. 대체지는 같은 이유로 갈 만한 곳을 먼저 고른다. */
export type Purpose = 'view' | 'mountain' | 'sea' | 'hanok' | 'heritage' | 'museum' | 'park' | 'fun' | 'cave' | 'village';

const CORE: Record<string, Purpose[]> = {
  '01': ['museum'], '02': ['view'], '03': ['museum'], '04': ['heritage', 'hanok'], '05': ['park'],
  '06': ['heritage', 'hanok'], '07': ['park'], '08': ['fun'], '09': ['museum'], '10': ['view', 'heritage'],
  '11': ['fun'], '12': ['museum'], '13': ['hanok'], '14': ['museum'], '15': ['heritage'], '16': ['fun'],
  '17': ['museum', 'fun'], '18': ['heritage'], '19': ['cave'], '20': ['fun'], '21': ['park'],
  '22': ['mountain'], '23': ['park'], '24': ['hanok', 'heritage'], '25': ['museum', 'heritage'],
  '26': ['heritage'], '27': ['heritage'], '28': ['heritage'], '29': ['hanok'], '30': ['sea', 'view'],
  '31': ['sea'], '32': ['village', 'view'], '33': ['museum', 'sea'], '34': ['sea', 'view'], '35': ['museum'],
  '36': ['sea', 'heritage'], '37': ['mountain'], '38': ['hanok'], '39': ['park'], '40': ['sea'],
  '41': ['cave'], '42': ['museum'], '43': ['park'], '44': ['sea', 'view'], '45': ['museum'],
  '46': ['mountain'], '47': ['fun', 'sea'], '48': ['park', 'mountain'],
};

const BY_CATEGORY: Record<string, Purpose[]> = {
  '궁궐/종묘': ['heritage', 'hanok'], '성/성터': ['heritage'], '명승지': ['heritage'],
  '해수욕장': ['sea'], '휴양림/수목원': ['park', 'mountain'], '식물원': ['park'], '대형시민/도심공원': ['park'],
  '국립공원': ['mountain'], '도립공원': ['mountain'], '시립/군립공원': ['mountain', 'park'],
  '아쿠아리움/대형수족관': ['fun', 'sea'], '테마공원/대형놀이공원': ['fun'], '일반유원지/일반놀이공원': ['fun'],
  '동물원': ['fun'], '대형전시/박물관': ['museum'], '기타전시/박물관': ['museum'], '미술관': ['museum'],
  '대형미술관': ['museum'], '전시/기념관': ['museum'],
};

export function purposesOfSpot(spot: Pick<Spot, 'id'>): Purpose[] {
  return CORE[spot.id.replace('spot-', '')] || [];
}

export function purposesOfBf(place: { name: string; cat: string }): Purpose[] {
  const found = new Set(BY_CATEGORY[place.cat] || []);
  if (/전망대|스카이워크|타워$/.test(place.name)) found.add('view');
  if (/한옥|고택|민속마을|향교|서원/.test(place.name)) found.add('hanok');
  if (/동굴$/.test(place.name)) found.add('cave');
  return [...found];
}

export function sharesPurpose(a: Purpose[], b: Purpose[]): boolean {
  return a.some((p) => b.includes(p));
}

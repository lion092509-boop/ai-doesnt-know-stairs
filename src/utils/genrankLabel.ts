const SHORT: Record<string, string> = {
  '박물관·미술관·문화': '문화',
  '유네스코 세계유산': '세계유산',
  '국립공원·자연': '국립공원',
  '해변·바다': '해변',
};

/** 좁은 자리에 쓰는 GenRank 분야 이름. 분야마다 순위가 따로라서 순위 앞에 늘 붙인다. */
export const shortCategory = (category: string): string => SHORT[category] ?? category;

const KEYS: Record<string, string> = {
  '관광 명소': 'places-travel-attractions',
  '박물관·미술관·문화': 'places-cultural',
  '유네스코 세계유산': 'places-travel-unesco',
  '국립공원·자연': 'places-travel-parks',
  '해변·바다': 'places-travel-beaches',
};

/** 분야 순위표의 GenRank.com 주소. 주소를 모르는 분야는 null. */
export const categoryUrl = (category: string): string | null =>
  KEYS[category] ? `https://www.genrank.com/ko-kr/c/${KEYS[category]}` : null;

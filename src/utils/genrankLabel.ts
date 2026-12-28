const SHORT: Record<string, string> = {
  '박물관·미술관·문화': '문화',
  '유네스코 세계유산': '세계유산',
  '국립공원·자연': '국립공원',
  '해변·바다': '해변',
};

/** 좁은 자리에 쓰는 GenRank 분야 이름. 분야마다 순위가 따로라서 순위 앞에 늘 붙인다. */
export const shortCategory = (category: string): string => SHORT[category] ?? category;

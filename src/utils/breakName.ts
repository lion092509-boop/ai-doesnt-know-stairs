/** 좁은 칸에서 '박물/관'으로 끊기지 않게 줄 바꿀 자리를 정해 둔다. */
export const breakName = (name: string): string =>
  name.replace(/(?<=[^\s]{3})(자연사박물관|박물관|미술관|과학관|해수욕장|한옥마을|문화마을)(?=$| )/, '\u200b$1');

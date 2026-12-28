/** Path segment of a place's static page: "N서울타워" -> "N서울타워", "설악산 국립공원" -> "설악산-국립공원". */
export function placeSlug(name: string): string {
  return name.normalize('NFC').trim().replace(/\s+/g, '-');
}

/** Site-relative path, percent-encoded, with the trailing slash GitHub Pages serves. */
export function placePath(name: string): string {
  return `place/${encodeURIComponent(placeSlug(name))}/`;
}

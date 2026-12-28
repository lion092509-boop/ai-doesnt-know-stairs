import raw from '../data/photoCredits.json';

export interface PhotoCredit {
  author: string;
  license: string;
  license_url: string;
  /** The photo's own page on Wikimedia Commons. */
  source: string;
}

const CREDITS = raw as Record<string, PhotoCredit>;

export function photoCredit(spotId: string): PhotoCredit | null {
  return CREDITS[spotId] ?? null;
}

/** A place whose photo has no confirmed author shows a drawing instead. */
export function photoAlt(spot: { id: string; name: string }): string {
  return photoCredit(spot.id) ? `${spot.name} 전경` : `${spot.name}을 나타낸 파도 그림`;
}

import raw from '../data/placeIntros.json';

const INTROS = raw as Record<string, string>;

/** Two sentences on what there is to see. Written for this app, not taken from a source text. */
export function placeIntro(spotId: string): string {
  return INTROS[spotId] ?? '';
}

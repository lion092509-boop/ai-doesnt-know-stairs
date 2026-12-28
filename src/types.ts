export type CompanionMode = 'knee' | 'wheelchair' | 'stroller' | 'short_walk';

export type MobilityGrade = 'safe' | 'caution' | 'trap';

export interface Spot {
  id: string;
  ai_rank: number;
  name: string;
  aliases: string[];
  genrank_name: string;
  region: string;
  is_indoor: boolean;
  coords: {
    lat: number;
    lng: number;
  };
  genrank: {
    score: number;
    category: string;
    category_label: string;
    category_rank: number;
    previous_rank: number | null;
    in_top_rankings: boolean;
    recommended_models: string[];
    url: string;
    category_url: string;
    /** Week (Sunday, KST) this rank was measured in. */
    week_start: string;
  };
  visitkorea: {
    registered: boolean;
    title: string | null;
    cotId: string | null;
    url: string;
    physicalCnt: number;
    elderlyCnt: number;
    infantsCnt: number;
    totalCnt?: number;
    highlights?: string[];
    details: Record<string, string>;
  };
  mobility: {
    grade: MobilityGrade;
    /** 근거가 없으면 null. 0은 평지. */
    apartment_floors: number | null;
    floors_basis: 'elevation' | 'reference' | 'stairs' | 'flat' | 'none';
    floors_route?: string[];
    elevation_source: string;
    stairs_note: string;
    walk_min: number;
    terrain_tag: string;
    can_bypass: boolean;
    /** 덜 걷는 길로 가도 오르막이 남는지. some은 남거나, 남지 않는다고 확인하지 못한 곳. */
    bypass_climb?: 'none' | 'some';
    /** 하루 산행이라 몇 번 쉬는지로 말할 수 없는 곳. */
    hike?: boolean;
    bypass_tip: string;
  };
  scores: {
    overall: number;
    knee: number;
    wheelchair: number;
    stroller: number;
    short_walk: number;
  };
}

export interface CategoryAudit {
  category: string;
  label: string;
  responses: number;
  mobility_mentions: number;
  mention_rate: number;
  url: string;
}

export interface FamilyEvidence {
  question_slug: string;
  question_text: string;
  model: string;
  mentioned_parent_terms: string[];
  mentioned_mobility_terms: string[];
  excerpt: string;
  genrank_question_url: string;
}

export interface SamplePasteText {
  label: string;
  question_url: string;
  text: string;
}

export interface AuditData {
  generated_at: string;
  week_start: string;
  methodology_version: string;
  total_responses: number;
  total_mobility_mentions: number;
  mention_rate: number;
  total_citations: number;
  visitkorea_access_citations: number;
  visitkorea_citation_rate: number;
  categories: CategoryAudit[];
  family_question_evidence: FamilyEvidence[];
  sample_paste_texts: SamplePasteText[];
  sources: {
    genrank: string;
    visitkorea: string;
  };
}

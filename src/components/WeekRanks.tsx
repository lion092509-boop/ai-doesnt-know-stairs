import React from 'react';
import AI_COUNTS from '../data/aiCounts.json';
import type { AuditData, Spot } from '../types';
import { floorsText } from '../utils/floors';
import { categoryUrl } from '../utils/genrankLabel';
import { placePath } from '../utils/placeUrl';
import { formatWeek, rankMove } from '../utils/week';

const num = (n: number) => n.toLocaleString('ko-KR');
const SHOWN = 3;
/** 이 층수보다 높은 곳만 보여 준다. */
const HARD_FLOORS = 20;
const ATTRACTIONS = 'places-travel-attractions';

interface Props {
  spots: Spot[];
  audit: AuditData;
}

/** 첫 화면 아래와 첫 HTML에 똑같이 나온다. AI 추천 명소 중 20층이 넘는 곳을 추천 순위대로 3곳 골라 높은 순으로 보여 준다. 줄마다 GenRank.com 원문이 있다. */
export const WeekRanks: React.FC<Props> = ({ spots, audit }) => {
  const top = spots
    .filter((s) => s.genrank.category === ATTRACTIONS && (s.mobility.apartment_floors ?? 0) > HARD_FLOORS)
    .sort((a, b) => a.genrank.category_rank - b.genrank.category_rank)
    .slice(0, SHOWN)
    .sort((a, b) => (b.mobility.apartment_floors ?? 0) - (a.mobility.apartment_floors ?? 0));
  return (
    <section className="week-ranks" aria-labelledby="week-ranks-title">
      <h2 id="week-ranks-title">AI가 추천한 명소인데 이만큼 올라가요</h2>
      <p className="week-ranks-when num">GenRank.com {formatWeek(audit.week_start)}</p>
      <ol>
        {top.map((s) => (
          <li key={s.id}>
            <a className="week-ranks-name" href={`./${placePath(s.name)}`}>{s.name}</a>
            <b className={s.mobility.grade}>{floorsText(s.mobility)}</b>
            <a className="week-ranks-source num" href={s.genrank.url} target="_blank" rel="noopener noreferrer">
              GenRank.com {s.genrank.category_label} {s.genrank.category_rank}위{rankMove(s.genrank.category_rank, s.genrank.previous_rank)}
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
};

/** 10주 동안 모은 AI 추천과, 그 답변에 계단 이야기가 있었는지. 접어 두고, 누르면 펼친다. 숫자는 src/data/aiCounts.json. */
export const StairMentions: React.FC = () => (
  <details className="week-ranks stair-mentions">
    <summary>AI 답변에 계단 이야기가 있었을까요?</summary>
    <p className="week-ranks-when num">
      AI가 10주 동안 여행지를 {num(AI_COUNTS.recommendations_over)}번 넘게 추천했어요. 그런데 명소 답변 {num(AI_COUNTS.answers_read)}개 중 계단이나 휠체어, 유모차로 다니기 어떤지 말한 답변은{' '}
      <strong>{AI_COUNTS.answers_with_stairs_or_wheels}개</strong>뿐이에요. 등산할 산, 섬, 해변을 물은 답변은 빼고 셌어요.
    </p>
    <MentionList />
  </details>
);

export const MentionList: React.FC = () => (
  <ul>
    {AI_COUNTS.categories.map((c) => (
      <li key={c.category}>
        <a className="week-ranks-name" href={categoryUrl(c.label) ?? undefined} target="_blank" rel="noopener noreferrer">{c.label}</a>
        <b className="num">{c.answers}개 중 {c.mentions}개</b>
      </li>
    ))}
  </ul>
);

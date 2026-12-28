import React from 'react';
import { ChevronRight, Map as MapIcon, RefreshCw } from 'lucide-react';
import type { CompanionMode, Spot } from '../types';
import type { Visit } from '../utils/climb';
import { AI_WEEK, type AiSwap, type FirstPick, PICK_AREAS, climbLeft, rankText, visitText } from '../utils/firstPicks';
import { climbHeight } from '../utils/bfPlaces';
import { categoryUrl, shortCategory } from '../utils/genrankLabel';
import { formatWeek } from '../utils/week';
import { placeIntro } from '../utils/placeIntro';
import { PhotoCreditLine } from './PhotoCreditLine';

const GREEN = '#1b6b4a';

/** 계단을 그린 작은 그림. 쉬엄쉬엄 올라야 하는 곳은 주황색이다. */
const VisitPicture: React.FC<{ visit: Visit; slope: boolean }> = ({ visit, slope }) => {
  if (slope) {
    return <svg viewBox="0 0 84 54" aria-hidden="true"><path d="M4 38 80 24" stroke={visit.kind === 'rest' ? '#b25e12' : GREEN} strokeWidth="5" /></svg>;
  }
  if (visit.kind === 'flat') {
    return <svg viewBox="0 0 84 54" aria-hidden="true"><path d="M4 30H80" stroke={GREEN} strokeWidth="5" /></svg>;
  }
  if (visit.kind === 'way') {
    return (
      <svg viewBox="0 0 84 54" aria-hidden="true">
        <path d="M4 48 80 20" stroke={GREEN} strokeWidth="4" />
        <g transform="rotate(-20 43 18)">
          <rect x="26" y="8" width="34" height="20" rx="4" fill={GREEN} />
          <path d="M31 15h24" stroke="#fff" strokeWidth="6" />
        </g>
      </svg>
    );
  }
  const goes = visit.goes ?? 1;
  const w = 76 / goes / 4;
  const h = 42 / goes / 3;
  let d = 'M4 50';
  let x = 4;
  let y = 50;
  for (let go = 1; go <= goes; go++) {
    for (let step = 0; step < 3; step++) d += `V${(y -= h)}H${(x += w)}`;
    d += `H${(x += w)}`;
  }
  return <svg viewBox="0 0 84 54" aria-hidden="true"><path d={d} fill="none" stroke={goes > 1 ? '#b25e12' : GREEN} strokeWidth="4" /></svg>;
};

export const photoUrl = ({ id, place }: FirstPick) => `${import.meta.env.BASE_URL}${place ? `places/${place.photo}` : `photos/${id}.jpg`}`;

const heightOf = ({ spot, place }: FirstPick) => spot?.mobility.apartment_floors ?? place?.climb?.floors;

/** 쓸 수 있는 사진이 없는 산. */
const NoPhoto: React.FC = () => (
  <svg className="ai-pick-drawn" viewBox="0 0 64 48" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path d="M0 48V40L18 20l9 9L42 10l22 27v11Z" fill="#a9c4b5" />
    <path d="M0 48V44l14-10 12 8 14-14 24 16v4Z" fill={GREEN} opacity="0.55" />
  </svg>
);

/** 좁은 칸에서 '박물/관'으로 끊기지 않게 줄 바꿀 자리를 정해 둔다. */
const shortName = (label: string) => label.replace(/ (본관|서울)$/, '').replace(/(?<=.{3})(자연사박물관|박물관|미술관|과학관|해수욕장)$/, '\u200b$1');

/** 받침에 맞춰 은/는을 붙인다. */
const withTopic = (name: string) => `${name}${(name.charCodeAt(name.length - 1) - 0xac00) % 28 ? '은' : '는'}`;

/** 이 순위가 나온 GenRank.com 원문. 전국 자료에서 고른 곳은 분야 순위표로 잇는다. */
const RankSource: React.FC<{ pick: FirstPick }> = ({ pick: { spot, place } }) => {
  const link = spot
    ? { url: spot.genrank.url, label: spot.genrank.category_label, rank: spot.genrank.category_rank }
    : place?.rank && { url: categoryUrl(place.rank[0]), label: place.rank[0], rank: place.rank[1] };
  if (!link?.url) return null;
  return (
    <a
      className="first-pick-source num"
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`GenRank.com ${shortCategory(link.label)} ${link.rank}위 원문, ${formatWeek(AI_WEEK)}`}
    >
      GenRank.com {formatWeek(AI_WEEK).replace(' 측정', '')}
    </a>
  );
};

interface Props {
  area: string;
  picks: FirstPick[];
  mode: CompanionMode;
  /** AI가 추천한 곳. 있으면 위에 작게 보여 주고 바꾼 곳을 알려 준다. */
  ai: AiSwap['ai'] | null;
  /** 걸어 오르기 힘들어 추천에서 뺀 명소와 그 높이. 없으면 null. */
  steep: { spot: Spot; floors: number } | null;
  onOpenSteep: (spot: Spot) => void;
  onChangeArea: (area: string) => void;
  onOpenPick: (pick: FirstPick) => void;
  /** 다음 4곳을 보여 준다. 더 보여 줄 곳이 없으면 없다. */
  onMorePicks?: () => void;
  onMakeCourse: () => void;
  onOpenMap: () => void;
}

/** 층수를 고른 다음 화면. 갈 만한 4곳을 보여 주고 지도로 이어 준다. */
export const FirstPicks: React.FC<Props> = ({ area, picks, mode, ai, steep, onOpenSteep, onChangeArea, onOpenPick, onMorePicks, onMakeCourse, onOpenMap }) => {
  const changed = ai?.filter((a) => a.hard).length ?? 0;
  const slopes = picks.filter(({ spot, visit }) => spot && visit.kind === 'way' && climbLeft(spot)).length;
  return (
  <div className={`first-picks ${ai ? 'first-picks--ai' : ''}`}>
    <section className="first-picks-top">
      <div className="first-picks-in">
        {!ai && <h1>{mode === 'wheelchair' ? '바퀴로' : '부모님과'} 갈 만한 {area}{PICK_AREAS[area].wide && ' 근처'} {picks.length}곳</h1>}
        <div className="first-picks-areas" role="group" aria-label="지역">
          {Object.keys(PICK_AREAS).map((name) => (
            <button key={name} type="button" aria-pressed={name === area} onClick={(e) => {
              onChangeArea(name);
              e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' });
            }}>{name}</button>
          ))}
        </div>
      </div>
    </section>
    {ai && (
      <section className="ai-picks" aria-labelledby="ai-picks-title">
        <div className="first-picks-in">
          <h2 id="ai-picks-title">AI가 추천한 {area}{PICK_AREAS[area].wide && ' 근처'} {ai.length}곳</h2>
          <ol>
            {ai.map(({ pick, hard }) => (
              <li key={pick.id} className={hard ? 'hard' : undefined}>
                <button type="button" onClick={() => onOpenPick(pick)}>
                  <span className="ai-pick-photo">
                    {pick.place && !pick.place.photo ? <NoPhoto /> : <img src={photoUrl(pick)} width={640} height={427} alt="" />}
                    {hard && <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M11 11 29 29M29 11 11 29" stroke="#c83e2b" strokeWidth="4.5" /></svg>}
                  </span>
                  <span className="ai-pick-name">{shortName(pick.label)}</span>
                  {hard && <b className="num">{heightOf(pick) ? `${heightOf(pick)}층 높이` : '계단이 있어요'}</b>}
                </button>
              </li>
            ))}
          </ol>
          <p className="num">GenRank.com에서 AI 추천 1만 1천여 건을 모았어요</p>
        </div>
      </section>
    )}
    <div className="first-picks-in">
      {ai && <h1 className="first-picks-ours">{changed > 0 ? `부모님께 힘든 ${changed}곳만 바꿨어요` : slopes > 0 ? `${slopes}곳만 오르막이 남아요` : '부모님과 모두 갈 만해요'}</h1>}
      <ul className="first-picks-list">
        {picks.map((pick) => {
          const { id, label, spot, place, visit, insteadOf } = pick;
          const rank = rankText(pick);
          return (
            <li key={id} className={insteadOf ? 'swapped' : undefined}>
              <button type="button" className="first-pick-open" onClick={() => onOpenPick(pick)}>
                <span className="first-pick-photo">
                  <img
                    src={photoUrl(pick)}
                    className={place?.whole ? 'whole' : undefined}
                    width={640}
                    height={427}
                    alt={`${label} 사진`}
                  />
                  {insteadOf && <span className="first-pick-instead">{insteadOf} 대신</span>}
                  {rank && <span className="first-pick-rank num">{rank}</span>}
                </span>
                <span className="first-pick-text">
                  <strong>{label}</strong>
                  <span className="first-pick-how">
                    <VisitPicture visit={visit} slope={Boolean(place?.slope)} />
                    <span>
                      {visitText(pick)}
                      {spot && visit.kind === 'way' && climbLeft(spot) && <small>오르막 남음</small>}
                    </span>
                  </span>
                  {spot && visit.kind === 'way' && <span className="first-pick-tip">{spot.mobility.bypass_tip.split('. ')[0]}</span>}
                  {place?.climb && <span className="first-pick-tip">{climbHeight(place.climb)}. {place.climb.note.split('. ')[0]}</span>}
                  <span className="first-pick-intro">{place ? place.text : placeIntro(id)}</span>
                </span>
              </button>
              <RankSource pick={pick} />
            </li>
          );
        })}
      </ul>
      {onMorePicks && (
        <button type="button" className="first-picks-more" onClick={onMorePicks}>
          <RefreshCw size={20} strokeWidth={2.2} aria-hidden="true" />다른 {picks.length}곳 보기
        </button>
      )}
      {steep && (
        <button type="button" className="first-picks-steep" onClick={() => onOpenSteep(steep.spot)}>
          <span>
            {withTopic(steep.spot.name)} <b className="num">{steep.floors}층 높이</b>라 뺐어요
            <small className="num">GenRank {steep.spot.genrank.category_label.replace('·문화', '')} {steep.spot.genrank.category_rank}위</small>
          </span>
          <ChevronRight size={20} strokeWidth={2.2} aria-hidden="true" />
        </button>
      )}
      <details className="first-picks-source">
        <summary>순위와 사진 출처</summary>
        {ai && (
          <p>
            <a href="https://www.genrank.com/ko-kr/c/places-travel-attractions" target="_blank" rel="noopener noreferrer">GenRank.com</a> {formatWeek(AI_WEEK)} 순위가 높은 곳 중 부모님과 가기 좋고 사진과 계단 자료가 있는 곳을 골랐어요.
            추천 건수는 2026년 10월 25일부터 12월 27일까지 10주 동안 AI 서비스 8개가 답변에서 국내 여행지를 추천한 횟수를 직접 센 값이에요. 축제, 숙소, 맛집은 뺐어요.
          </p>
        )}
        <ul>
          {picks.map(({ id, label, spot, place }) => (
            <li key={id}>
              <strong>{label}</strong>{' '}
              {spot ? (
                <a href={spot.genrank.url} target="_blank" rel="noopener noreferrer">
                  GenRank.com {spot.genrank.category_label} {spot.genrank.category_rank}위
                </a>
              ) : (
                place?.climb ? (
                  <>층수 근거: {place.climb.sources.map((url, i) => <a key={url} href={url} target="_blank" rel="noopener noreferrer">[{i + 1}]</a>)}</>
                ) : (
                  <>
                    {place?.rank && `GenRank.com ${place.rank[0]} ${place.rank[1]}위, `}
                    {place?.basis ? <a href={place.basis} target="_blank" rel="noopener noreferrer">한국관광공사 무장애 여행에서 입구 경사로 확인</a> : '한국문화정보원 배리어프리 자료에서 턱 없는 출입구 확인'}
                    {place?.slope && '. 완만한 오르막은 입구 주변 지형으로 어림'}
                  </>
                )
              )}
              {place ? (
                <p className="photo-credit">
                  사진: {place.photoUrl ? <a href={place.photoUrl} target="_blank" rel="noopener noreferrer">{place.author || '작가 미상'}</a> : place.author}
                  {place.license && ', '}
                  {place.license && (place.licenseUrl ? (
                    <a href={place.licenseUrl} target="_blank" rel="noopener noreferrer">{place.license}</a>
                  ) : place.license)}
                  . {place.whole ? '크기만 줄여 씀' : '크기를 줄이고 잘라 씀'}
                </p>
              ) : (
                <PhotoCreditLine spotId={id} />
              )}
            </li>
          ))}
        </ul>
      </details>
    </div>
    <div className="first-picks-go">
      <div className="first-picks-in">
        <button type="button" onClick={onOpenMap}><MapIcon size={24} strokeWidth={2.2} aria-hidden="true" />지도에서 보기</button>
        <button type="button" onClick={onMakeCourse}>{picks.length}곳 코스 짜기</button>
      </div>
    </div>
  </div>
  );
};

import { StairMentions, WeekRanks } from '../components/WeekRanks';
import { placeIntro } from '../utils/placeIntro';
import { photoAlt } from '../utils/photoCredits';
import { PhotoCreditLine } from '../components/PhotoCreditLine';
import { drawnFloors, floorsText } from '../utils/floors';
import type { ReactNode } from 'react';
import { MiniTerrainSvg } from '../components/MiniTerrainSvg';
import type { AuditData, CategoryAudit, CompanionMode, FamilyEvidence, Spot } from '../types';
import { evaluateSpotGradeForMode } from '../utils/bfPlaces';
import type { FlatAlternative } from '../utils/hiddenSpots';
import { placePath } from '../utils/placeUrl';
import { formatWeek } from '../utils/week';

const VERDICT = { safe: '갈 만해요', caution: '확인하고 가세요', trap: '추천하지 않아요' } as const;

export function floorText(spot: Spot): string {
  return floorsText(spot.mobility);
}

export function placeHeadline(spot: Spot): string {
  const f = spot.mobility.apartment_floors;
  if (f === 0) return `${spot.name}, 평지로 둘러볼 수 있어요`;
  if (spot.mobility.grade === 'safe') return `${spot.name}, ${floorsText(spot.mobility)}${floorsText(spot.mobility).endsWith('평지') ? '예요' : '이에요'}`;
  if (f === null) return `${spot.name}, ${spot.mobility.grade === 'trap' ? '계단과 급경사가 많아요' : '계단과 오르막이 있어요'}`;
  return `${spot.name}, 걸어서 둘러보면 아파트 약 ${f}층 높이예요`;
}

function formatKm(km: number): string {
  return km < 0.95 ? `${Math.max(1, Math.round(km * 10)) * 100}m` : `${km < 10 ? km.toFixed(1) : Math.round(km)}km`;
}

function Shell({ root, children }: { root: string; children: ReactNode }) {
  return (
    <>
      <header className="bar">
        <div className="bar-in">
          <a className="brand" href={root}>AI는 계단을 몰라요</a>
          <a href={`${root}place/`}>장소 전체</a>
        </div>
      </header>
      <main>{children}</main>
      <footer>
        출처: <a href="https://www.genrank.com/ko-kr/c/places-travel-attractions">GenRank.com</a>,{' '}
        <a href="https://www.data.go.kr/data/15101897/openapi.do">한국관광공사 무장애 여행</a>,{' '}
        <a href="https://www.data.go.kr/data/15111386/fileData.do">한국문화정보원 배리어프리 DB</a>. 사진: Wikimedia Commons, 한국관광공사(공공누리 1유형).
      </footer>
    </>
  );
}

function SpotRows({ spots, root, cols, source }: { spots: Spot[]; root: string; cols?: boolean; source?: boolean }) {
  return (
    <ul className={cols ? 'rows cols' : 'rows'}>
      {spots.map((s) => (
        <li key={s.id}>
          <a href={root + placePath(s.name)}>{s.name}</a>
          <span className={s.mobility.grade}>{floorText(s)}</span>
          {source && (
            <a className="row-source" href={s.genrank.url}>
              GenRank.com {s.genrank.category_label} {s.genrank.category_rank}위
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

function Verdict({ spot, mode }: { spot: Spot; mode: CompanionMode }) {
  const grade = evaluateSpotGradeForMode(spot, mode);
  return <dd className={grade}>{VERDICT[grade]}</dd>;
}

export function PlacePage({
  spot,
  alternatives,
  neighbors,
  root,
}: { spot: Spot; alternatives: FlatAlternative[]; neighbors: Spot[]; root: string }) {
  const { mobility: m, genrank: g, visitkorea: vk } = spot;
  const details = Object.entries(vk.details);
  return (
    <Shell root={root}>
      <nav className="crumb" aria-label="현재 위치">
        <a href={root}>홈</a> / <a href={`${root}place/`}>장소 전체</a> / {spot.region}
      </nav>
      <h1>{placeHeadline(spot)}</h1>
      <p className="lead">{m.stairs_note}</p>
      <p>{placeIntro(spot.id)}</p>

      <div className="top">
        <div>
          <img src={`${root}photos/${spot.id}.jpg`} width={800} height={600} alt={photoAlt(spot)} />
          <PhotoCreditLine spotId={spot.id} />
        </div>
        <div>
          <div className="floors">
            <div>
              <span>걸어서 오르는 높이</span>
              <strong className={m.grade}>{floorText(spot)}</strong>
            </div>
            <MiniTerrainSvg floors={drawnFloors(m.apartment_floors, m.grade)} grade={m.grade} width={118} height={48} />
          </div>
          <dl className="facts">
            <div><dt>무릎 약한 부모님</dt><Verdict spot={spot} mode="knee" /></div>
            <div><dt>휠체어·유모차</dt><Verdict spot={spot} mode="wheelchair" /></div>
            <div><dt>걷는 시간</dt><dd>약 {m.walk_min}분, {spot.name.endsWith('동굴') ? '동굴 안' : spot.is_indoor ? '실내' : '야외'}</dd></div>
            <div><dt>높이 근거</dt><dd>{m.elevation_source}</dd></div>
          </dl>
          <a className="cta" href={`${root}?spot=${spot.id}`}>지도에서 보고 코스 짜기</a>
        </div>
      </div>

      <div className="two">
        <section>
          <h2>{m.grade === 'safe' ? '가는 팁' : m.can_bypass ? '덜 걷는 방법' : '피하기 어려운 계단'}</h2>
          <p>{m.bypass_tip}</p>
        </section>
        {alternatives.length > 0 && (
          <section>
            <h2>{m.grade === 'safe' ? '함께 가기 좋은 곳' : '그래도 힘들면, 대신 갈 곳'}</h2>
            <ul className="rows">
              {alternatives.map((alt) => (
                <li key={alt.id}>
                  {alt.kind === 'core' ? <a href={root + placePath(alt.name)}>{alt.name}</a> : <span>{alt.name}</span>}
                  <span>직선 {formatKm(alt.km)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className="two">
        <section>
          <h2>AI 추천 순위</h2>
          <dl className="facts">
            <div><dt>{g.category_label}</dt><dd>{g.category_rank}위</dd></div>
            {g.previous_rank !== null && <div><dt>지난주</dt><dd>{g.previous_rank}위</dd></div>}
            {g.recommended_models.length > 0 && (
              <div><dt>추천한 AI</dt><dd>{g.recommended_models.join(', ')}</dd></div>
            )}
          </dl>
          <p className="source">
            출처 GenRank.com, {formatWeek(g.week_start)}. <a href={g.url}>{spot.name} 순위</a>,{' '}
            <a href={g.category_url}>{g.category_label} 전체 순위</a>
          </p>
        </section>
        <section>
          <h2>휠체어·유모차 편의시설</h2>
          {vk.registered ? (
            <>
              <dl className="facts">
                {details.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              </dl>
              <p className="source">출처 <a href={vk.url}>한국관광공사 무장애 여행</a></p>
            </>
          ) : (
            <p>한국관광공사 무장애 여행에 등록된 편의시설 정보가 없어요. 가기 전에 전화로 확인하세요.</p>
          )}
        </section>
      </div>

      {neighbors.length > 0 && (
        <section>
          <h2>{spot.region}의 다른 명소</h2>
          <SpotRows spots={neighbors} root={root} cols />
        </section>
      )}
    </Shell>
  );
}

export function CategoryPage({
  audit,
  spots,
  weekStart,
  root,
}: { audit: CategoryAudit; spots: Spot[]; weekStart: string; root: string }) {
  return (
    <Shell root={root}>
      <nav className="crumb" aria-label="현재 위치"><a href={root}>홈</a> / {audit.label}</nav>
      <h1>{audit.label}, AI 추천 순위와 계단 높이</h1>
      <p className="lead">AI가 추천한 곳 가운데 계단과 경사를 확인한 {spots.length}곳이에요.</p>
      <section>
        <table>
          <thead>
            <tr><th>순위</th><th>장소</th><th>오르는 높이</th><th className="hide-s">무릎 약한 부모님</th><th className="hide-s">휠체어·유모차</th></tr>
          </thead>
          <tbody>
            {spots.map((s) => {
              const knee = evaluateSpotGradeForMode(s, 'knee');
              const wheel = evaluateSpotGradeForMode(s, 'wheelchair');
              return (
                <tr key={s.id}>
                  <td>
                    {s.genrank.category_rank}위
                    {s.genrank.week_start !== weekStart && ` (${formatWeek(s.genrank.week_start)})`}
                  </td>
                  <td><a href={root + placePath(s.name)}>{s.name}</a></td>
                  <td className={s.mobility.grade}>{floorText(s)}</td>
                  <td className={`hide-s ${knee}`}>{VERDICT[knee]}</td>
                  <td className={`hide-s ${wheel}`}>{VERDICT[wheel]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="source">
          순위 출처 GenRank.com, {formatWeek(weekStart)}. <a href={audit.url}>{audit.label} 전체 순위</a>
        </p>
      </section>
    </Shell>
  );
}

export function QuestionPage({
  answers,
  weekStart,
  root,
}: { answers: { evidence: FamilyEvidence; places: Spot[] }[]; weekStart: string; root: string }) {
  const { question_text, genrank_question_url } = answers[0].evidence;
  return (
    <Shell root={root}>
      <nav className="crumb" aria-label="현재 위치"><a href={root}>홈</a> / AI 답변</nav>
      <h1>“{question_text}”</h1>
      <p className="lead">AI {answers.length}개의 답변 앞부분과, 그 안에 나온 명소의 계단 높이예요.</p>
      <section>
        {answers.map(({ evidence, places }) => (
          <article className="answer" key={evidence.model}>
            <h3>{evidence.model}</h3>
            <div>
              <blockquote>{evidence.excerpt}</blockquote>
              {places.length > 0 && (
                <p>
                  {places.map((s, i) => (
                    <span key={s.id}>
                      {i > 0 && ', '}
                      <a href={root + placePath(s.name)}>{s.name}</a>{' '}
                      <span className={s.mobility.grade}>{floorText(s)}</span>
                    </span>
                  ))}
                </p>
              )}
            </div>
          </article>
        ))}
        <p className="source">
          답변 출처 GenRank.com, {formatWeek(weekStart)}. <a href={genrank_question_url}>답변 전문</a>
        </p>
      </section>
    </Shell>
  );
}

function groupByRegion(spots: Spot[]): [string, Spot[]][] {
  const groups = new Map<string, Spot[]>();
  spots.forEach((s) => groups.set(s.region, [...(groups.get(s.region) || []), s]));
  return [...groups];
}

function CollectionLinks({ audit, root }: { audit: AuditData; root: string }) {
  return (
    <section>
      <h2>AI 추천 순위로 보기</h2>
      <ul className="rows cols">
        {audit.categories.map((c) => (
          <li key={c.category}><a href={`${root}category/${c.category}/`}>{c.label}</a></li>
        ))}
        <li>
          <a href={`${root}question/${audit.family_question_evidence[0].question_slug}/`}>
            {audit.family_question_evidence[0].question_text}
          </a>
        </li>
      </ul>
      <p className="source">출처 GenRank.com, {formatWeek(audit.week_start)}</p>
    </section>
  );
}

export function PlaceIndexPage({ spots, audit, root }: { spots: Spot[]; audit: AuditData; root: string }) {
  return (
    <Shell root={root}>
      <nav className="crumb" aria-label="현재 위치"><a href={root}>홈</a> / 장소 전체</nav>
      <h1>명소 {spots.length}곳의 계단 높이</h1>
      <p className="lead">걸어서 둘러볼 때 오르는 높이를 아파트 층수로 바꿨어요.</p>
      {groupByRegion(spots).map(([region, list]) => (
        <section key={region}>
          <h2>{region}</h2>
          <SpotRows spots={list} root={root} cols />
        </section>
      ))}
      <CollectionLinks audit={audit} root={root} />
    </Shell>
  );
}

/** First HTML of the app itself. React replaces it once the bundle has loaded. */
export function HomeFallback({ spots, audit }: { spots: Spot[]; audit: AuditData }) {
  return (
    <div className="first-html">
      <h1>AI는 계단을 몰라요</h1>
      <p>
        AI가 추천한 국내 명소의 계단과 경사를 아파트 층수로 바꾸고, 부모님과 걷기 편한 평지 코스로 다시 짜 드려요.
      </p>
      <h2>부모님이 쉬지 않고 몇 층까지 오르세요?</h2>
      <p className="first-html-floors">
        {[1, 3, 5, 10].map((floors) => (
          <a key={floors} href={`./?floors=${floors}`}>{floors === 10 ? '10층 이상' : `${floors}층`}</a>
        ))}
      </p>
      <WeekRanks spots={spots} audit={audit} />
      <StairMentions />
      {groupByRegion(spots).map(([region, list]) => (
        <section key={region}>
          <h2>{region}</h2>
          <SpotRows spots={list} root="./" source />
        </section>
      ))}
      <CollectionLinks audit={audit} root="./" />
    </div>
  );
}

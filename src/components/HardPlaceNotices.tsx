import { shortFloors } from '../utils/floors';
import { useState } from 'react';
import { ArrowRight, ArrowUpRight, ChevronDown } from 'lucide-react';
import { alternativeBadge, type FlatAlternative, type HardPlace } from '../utils/hiddenSpots';
import { formatWeek } from '../utils/week';
import { MiniTerrainSvg } from './MiniTerrainSvg';

function formatKm(km: number): string {
  return km < 0.95 ? `${Math.max(1, Math.round(km * 10)) * 100}m` : `${km < 10 ? km.toFixed(1) : Math.round(km)}km`;
}

interface NoticeActions {
  onOpenPlace: (place: HardPlace) => void;
  onPickAlternative: (alt: FlatAlternative) => void;
}

export function SearchWarningCard({ place, onOpenPlace, onPickAlternative }: { place: HardPlace } & NoticeActions) {
  return (
    <section className="hard-warning" role="status" aria-label={`${place.name} 계단 주의`}>
      <div className="hard-warning-head">
        <div>
          <h2 className="hard-warning-name">{place.name}</h2>
          <p className="hard-warning-floors num">
            {place.floors !== null ? `아파트 약 ${place.floors}층을 오르는 높이` : place.spot ? '계단과 급경사가 많아요' : '들어가기 어려울 수 있어요'}
          </p>
        </div>
        {place.floors !== null && <MiniTerrainSvg floors={place.floors} grade="trap" width={72} height={32} />}
      </div>
      {place.effort && <p className="hard-warning-effort">{place.effort}</p>}
      <p className="hard-warning-reason">{place.reason}</p>

      {place.bypassTip && (
        <p className="hard-warning-tip">
          <strong>덜 걷는 길</strong> {place.bypassTip}
        </p>
      )}
      {place.noWayAround && (
        <p className="hard-warning-tip">
          <strong>피하기 어려운 계단</strong> {place.noWayAround}
        </p>
      )}

      {place.alternatives.length > 0 && (
        <div className="hard-warning-alts">
          <span className="hard-warning-label">{place.bypassTip ? '그래도 힘들면, 대신 갈 곳' : '대신 갈 곳'}</span>
          {place.alternatives.map((alt) => (
            <button key={alt.id} type="button" className="hard-alt-btn" onClick={() => onPickAlternative(alt)}>
              <span className="hard-alt-name">{alt.name}</span>
              <span className="hard-alt-badge">{alternativeBadge(alt)}</span>
              <span className="hard-alt-km num">{formatKm(alt.km)}</span>
              <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      <div className="hard-warning-foot num">
        {place.spot && (
          <button type="button" className="hard-text-btn" onClick={() => onOpenPlace(place)}>
            단면도 보기
          </button>
        )}
        {place.genrank && (
          <a href={place.genrank.url} target="_blank" rel="noopener noreferrer" className="hard-text-btn">
            GenRank.com {place.genrank.label}
            <ArrowUpRight size={12} strokeWidth={1.7} aria-hidden="true" />
          </a>
        )}
        {place.genrank && <span className="week-note">{formatWeek(place.genrank.weekStart)}</span>}
      </div>
    </section>
  );
}

export function LeftOutBar({
  places,
  weekStart,
  onOpenPlace,
  onPickAlternative,
}: { places: HardPlace[]; weekStart: string } & NoticeActions) {
  const [open, setOpen] = useState(false);
  if (places.length === 0) return null;
  const first = places[0];

  return (
    <section className={`left-out ${open ? 'is-open' : ''}`} aria-label="걸어 오르기 힘든 AI 인기 명소">
      <button type="button" className="left-out-toggle num" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="left-out-copy">
          <strong>걸어 오르기 힘든 AI 인기 명소</strong>
          <span>
            {first.name} {shortFloors(first.floors, 'trap')}{places.length > 1 ? ` 외 ${places.length - 1}곳` : ''}
          </span>
        </span>
        <ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" />
      </button>

      {open && (
        <>
          <ul className="left-out-list">
            {places.map((p) => (
              <li key={p.key} className="left-out-row">
                <div className="left-out-row-main">
                  <button type="button" className="left-out-name" onClick={() => onOpenPlace(p)}>
                    {p.name}
                  </button>
                  <span className="left-out-floors num">{shortFloors(p.floors, 'trap')}</span>
                </div>
                <div className="left-out-row-sub num">
                  {p.genrank && (
                    <a href={p.genrank.url} target="_blank" rel="noopener noreferrer">
                      {p.genrank.label}
                    </a>
                  )}
                  {p.alternatives[0] && (
                    <button type="button" onClick={() => onPickAlternative(p.alternatives[0])}>
                      대신 {p.alternatives[0].name} {formatKm(p.alternatives[0].km)}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <p className="left-out-source num">
            출처 GenRank.com, {formatWeek(weekStart)}
          </p>
        </>
      )}
    </section>
  );
}

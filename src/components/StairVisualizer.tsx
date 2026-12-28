import { evaluateSpotGradeForMode } from '../utils/bfPlaces';
import { judgeVisit, restDetail } from '../utils/climb';
import { drawnFloors, floorsText, shortFloors } from '../utils/floors';
import React, { useId } from 'react';
import type { CompanionMode, Spot } from '../types';

interface Props {
  spot: Spot;
  mode: CompanionMode;
  /** How many floors the companion climbs without a rest. */
  limit: number;
}

export const StairVisualizer: React.FC<Props> = ({ spot, mode, limit }) => {
  const uid = useId().replace(/:/g, '');
  const known = spot.mobility.apartment_floors;
  const floors = drawnFloors(known, spot.mobility.grade);
  const route = spot.mobility.floors_route;

  const maxScaleFloors = Math.max(24, Math.min(42, Math.max(floors + 4, 24)));
  const baseY = 122;
  const maxRisePx = 92;
  const safeLineY = Math.round(baseY - (limit / maxScaleFloors) * maxRisePx);

  const startX = 20;
  const endX = 336;
  const risePx =
    floors === 0
      ? 0
      : Math.max(14, Math.round((Math.min(floors, 42) / maxScaleFloors) * maxRisePx));
  const endY = baseY - risePx;

  const wheels = mode === 'wheelchair' || mode === 'stroller';
  const visit = judgeVisit(spot, limit);
  const grade = evaluateSpotGradeForMode(spot, mode, limit);
  const accentColor =
    grade === 'safe'
      ? '#1B6B4A'
      : grade === 'caution'
      ? '#B25E12'
      : '#C83E2B';

  // Smooth AllTrails-style elevation contour curve
  const { strokePath, areaPath } = (() => {
    if (floors === 0) {
      return {
        strokePath: `M ${startX} ${baseY} L ${endX} ${baseY}`,
        areaPath: '',
      };
    }
    const c1x = startX + (endX - startX) * 0.36;
    const c1y = baseY;
    const c2x = startX + (endX - startX) * 0.64;
    const c2y = endY;
    const d = `M ${startX} ${baseY} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${endX} ${endY}`;
    const area = `${d} L ${endX} ${baseY} L ${startX} ${baseY} Z`;
    return { strokePath: d, areaPath: area };
  })();

  const modeVerdict = (() => {
    if (wheels) {
      if (floors === 0 && spot.visitkorea.physicalCnt >= 4) {
        return '단차 없이 휠체어·유모차 진입과 이동이 원활한 평지 코스예요.';
      }
      if (floors <= 2) {
        return '평지 위주지만 박석·문턱 구간에서 바퀴 주행 시 보조가 필요해요.';
      }
      return spot.mobility.can_bypass
        ? '계단·급경사가 있어 아래 엘리베이터·우회 동선을 꼭 확인하세요.'
        : '우회 경사로가 없어 휠체어·유모차 진입이 어려운 구간이에요.';
    }
    if (visit.kind === 'flat') return known === 0 ? '계단이나 오르막 걱정 없이 다닐 수 있어요.' : '계단이 있는지 가기 전에 전화로 확인하세요.';
    const climb = restDetail(visit, limit);
    if (visit.kind === 'walk' || visit.kind === 'rest') return `${climb}.`;
    const next = visit.kind === 'way' ? '아래 덜 걷는 길로 가세요.' : '다른 곳을 고르는 편이 나아요.';
    return climb ? `${climb}. ${next}` : next;
  })();

  const scaleX = 360;
  const barH = floors === 0 ? 4 : risePx;
  const barY = baseY - barH;

  return (
    <section className="stair-section" aria-label="계단 및 경사 체감 단면도">
      <div className="stair-metric-header">
        <div className="stair-big-figure">
          <span className="stair-big-num num" style={{ color: accentColor }}>
            {known === 0 ? '평지' : known === null ? floorsText(spot.mobility) : `약 ${known}층`}
          </span>
          <div className="stair-big-copy">
            <strong className="stair-big-label">
              {spot.mobility.hike ? '하루가 걸리는 등산 높이예요' : known === 0 ? '계단 없이 볼 수 있어요' : known === null ? '정확한 높이는 확인하지 못했어요' : '아파트로 치면 이만큼 올라요'}
            </strong>
            <span className="stair-meta-inline num">
              {floors === 0
                ? `걷는 시간 약 ${spot.mobility.walk_min}분`
                : route
                  ? `${route[0]} → ${route[1]}`
                  : spot.mobility.stairs_note}
            </span>
          </div>
        </div>
      </div>

      <div className="elevation-chart-wrap">
        <svg
          viewBox="0 0 420 144"
          className="stair-svg"
          role="img"
          aria-label={
            floors === 0
              ? `${spot.name} 단차 없는 평지 동선`
              : `${spot.name} ${floorsText(spot.mobility)}`
          }
        >
          <defs>
            <linearGradient id={`elev-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accentColor} stopOpacity="0.24" />
              <stop offset="100%" stopColor={accentColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Subtle horizontal baseline */}
          <line x1="16" y1={baseY} x2="344" y2={baseY} stroke="#E6E4DD" strokeWidth="1" />

          {/* What the companion climbs without a rest */}
          {!wheels && limit > 0 && (
            <>
          <line
            x1="16"
            y1={safeLineY}
            x2="344"
            y2={safeLineY}
            stroke="#1B6B4A"
            strokeWidth="1"
            strokeDasharray="3 4"
            opacity="0.55"
          />
          <text
            x="20"
            y={safeLineY - 6}
            fontSize="10.5"
            fontWeight="500"
            fill="#1B6B4A"
            opacity="0.85"
          >
            쉬지 않고 {limit}층
          </text>
            </>
          )}

          {/* Filled elevation area */}
          {areaPath && <path d={areaPath} fill={`url(#elev-${uid})`} />}

          {/* Primary contour curve */}
          <path
            d={strokePath}
            fill="none"
            stroke={accentColor}
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Start / End dots */}
          <circle cx={startX} cy={baseY} r="3.5" fill="#16181A" />
          <text x={startX} y="138" fontSize="11" fill="#767A80" textAnchor="start">
            입구
          </text>

          <circle cx={endX} cy={endY} r="4.5" fill="#FFFFFF" stroke={accentColor} strokeWidth="2.5" />
          <text
            x={endX}
            y={Math.max(16, endY - 10)}
            fontSize="11.5"
            fontWeight="600"
            fill={accentColor}
            textAnchor="end"
          >
            {shortFloors(known, spot.mobility.grade)}
          </text>

          {/* Slim architectural floor scale on right */}
          <g transform={`translate(${scaleX}, 0)`}>
            <line x1="18" y1={baseY - maxRisePx} x2="18" y2={baseY} stroke="#ECEAE4" strokeWidth="4" strokeLinecap="round" />
            <line
              x1="18"
              y1={barY}
              x2="18"
              y2={baseY}
              stroke={accentColor}
              strokeWidth="4"
              strokeLinecap="round"
            />
            <text x="18" y="138" fontSize="11" fontWeight="600" fill="#4A4D52" textAnchor="middle">
              {shortFloors(known, spot.mobility.grade)}
            </text>
          </g>
        </svg>
      </div>

      <p className="stair-verdict">{modeVerdict}</p>
      <p className="stair-note">
        {spot.mobility.stairs_note}
        <span className="stair-source"> · 기준: {spot.mobility.elevation_source}</span>
      </p>

      <div className={`bypass-callout ${spot.mobility.can_bypass ? '' : 'warn'}`}>
        <span className="bypass-label">
          {spot.mobility.can_bypass ? '덜 걷는 길' : '피하기 어려운 계단'}
        </span>
        <p className="bypass-text">{spot.mobility.bypass_tip}</p>
      </div>
    </section>
  );
};

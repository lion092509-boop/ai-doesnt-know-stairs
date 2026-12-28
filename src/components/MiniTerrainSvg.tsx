import React, { useId } from 'react';
import type { Spot } from '../types';

interface Props {
  floors: number;
  grade: Spot['mobility']['grade'];
  width?: number;
  height?: number;
}

export const MiniTerrainSvg: React.FC<Props> = ({
  floors,
  grade,
  width = 64,
  height = 26,
}) => {
  const uid = useId().replace(/:/g, '');
  const color =
    grade === 'safe' ? '#1B6B4A' : grade === 'caution' ? '#B25E12' : '#C83E2B';

  const baseY = 23;
  const startX = 3;
  const endX = 61;

  if (floors === 0) {
    return (
      <svg
        width={width}
        height={height}
        viewBox="0 0 64 26"
        className="mini-terrain-svg"
        aria-hidden="true"
      >
        <line
          x1={startX}
          y1={baseY - 2}
          x2={endX}
          y2={baseY - 2}
          stroke={color}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx={startX} cy={baseY - 2} r="2.2" fill={color} />
        <circle cx={endX} cy={baseY - 2} r="2.2" fill={color} />
      </svg>
    );
  }

  const maxRise = 19;
  const rise = Math.max(6, Math.round((Math.min(floors, 42) / 42) * maxRise));
  const topY = baseY - rise;
  const midX1 = startX + (endX - startX) * 0.35;
  const midX2 = startX + (endX - startX) * 0.65;

  const curve = `M ${startX} ${baseY} C ${midX1} ${baseY}, ${midX2} ${topY}, ${endX} ${topY}`;
  const area = `${curve} L ${endX} ${baseY} L ${startX} ${baseY} Z`;

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 64 26"
      className="mini-terrain-svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`mg-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.32" />
          <stop offset="100%" stopColor={color} stopOpacity="0.03" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#mg-${uid})`} />
      <path
        d={curve}
        fill="none"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx={endX} cy={topY} r="2.4" fill={color} />
    </svg>
  );
};

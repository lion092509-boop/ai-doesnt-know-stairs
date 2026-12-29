import React, { useRef } from 'react';
import { MAX_LIMIT } from '../utils/climb';

const FLOOR = 34;
const GROUND = 358;
const LEFT = 78;
const RIGHT = 272;
const floorY = (i: number) => GROUND - i * FLOOR;

function flight(i: number): string {
  const [from, to] = i % 2 === 0 ? [LEFT, RIGHT] : [RIGHT, LEFT];
  const steps = 9;
  let d = `M${from} ${floorY(i)}`;
  for (let k = 1; k <= steps; k++) d += `V${floorY(i) - (FLOOR * k) / steps}H${from + ((to - from) * k) / steps}`;
  return d;
}

interface Props {
  limit: number;
  onChange: (limit: number) => void;
  onDone: () => void;
  onNoStairs: () => void;
  /** 질문 아래에 이어지는 내용. */
  children?: React.ReactNode;
}

/** 첫 화면. 부모님이 쉬지 않고 오르는 층수를 계단 그림에서 고른다. */
export const FloorQuestion: React.FC<Props> = ({ limit, onChange, onDone, onNoStairs, children }) => {
  const dragging = useRef(false);
  const shown = Math.max(1, limit);

  const pickAt = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const scale = Math.min(box.width / 350, box.height / 402);
    const y = (e.clientY - box.top - (box.height - 402 * scale) / 2) / scale - 38;
    onChange(Math.max(1, Math.min(MAX_LIMIT, Math.round((GROUND - 5 - y) / FLOOR))));
  };

  const right = (shown - 1) % 2 === 0;
  return (
    <>
    <main className="floor-ask">
      <div className="floor-ask-in">
        <p className="floor-ask-brand">AI는 계단을 몰라요</p>
        <h1>부모님이 쉬지 않고 몇 층까지 오르세요?</h1>
        <svg
          className="floor-ask-stairs"
          viewBox="0 -38 350 402"
          role="img"
          aria-label={`10층 계단 그림, 지금 ${shown}층`}
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            pickAt(e);
          }}
          onPointerMove={(e) => dragging.current && pickAt(e)}
          onPointerUp={() => (dragging.current = false)}
          onPointerCancel={() => (dragging.current = false)}
        >
          {Array.from({ length: MAX_LIMIT }, (_, i) => {
            const on = i < shown;
            const r = i % 2 === 0;
            const color = on ? '#fff' : '#5f9f83';
            return (
              <g key={i}>
                <path d={flight(i)} fill="none" stroke={color} strokeWidth={on ? 5 : 3} strokeLinejoin="round" />
                <rect x={r ? RIGHT : LEFT - 46} y={floorY(i + 1) - (on ? 2.5 : 1.5)} width="46" height={on ? 5 : 3} fill={color} />
                {i + 1 !== shown && (
                  <text x={r ? RIGHT + 52 : LEFT - 52} y={floorY(i + 1) + 5} textAnchor={r ? 'start' : 'end'} fill={on ? '#fff' : '#b9dccb'}>
                    {i + 1}
                  </text>
                )}
              </g>
            );
          })}
          <rect x="0" y={GROUND - 1} width="350" height="4" fill="#fff" />
          {/* 쉬는 층에 앉은 어르신 */}
          <g transform={`translate(${right ? RIGHT + 24 : LEFT - 24} ${floorY(shown) - 2}) scale(${right ? -1.12 : 1.12} 1.12)`}>
            <path d="M-14-13H7M-11-13V0M4-13V0" stroke="#ffd76a" strokeWidth="3" strokeLinecap="round" />
            <path d="M-3-16H9V-1H14" fill="none" stroke="#123" strokeWidth="5.5" strokeLinejoin="round" strokeLinecap="round" />
            <path d="M-9-14C-10-26-7-33-1-33C5-33 6-26 5-14Z" fill="#e8553f" />
            <path d="M0-27L9-19" stroke="#c83e2b" strokeWidth="4.5" strokeLinecap="round" />
            <path d="M12-21V0" stroke="#ffd76a" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="1" cy="-39" r="6.5" fill="#f6cfae" />
            <path d="M4-45A7 7 0 1 0-3-33C-4-39-1-42 4-45Z" fill="#eceff0" />
            <circle cx="-7" cy="-43" r="3.6" fill="#eceff0" />
          </g>
        </svg>
        <div className="floor-ask-pick">
          <button type="button" onClick={() => onChange(shown - 1)} disabled={shown <= 1} aria-label="한 층 내리기">−</button>
          <output aria-live="polite">{shown === MAX_LIMIT ? '10층 이상' : `${shown}층`}</output>
          <button type="button" onClick={() => onChange(shown + 1)} disabled={shown >= MAX_LIMIT} aria-label="한 층 올리기">+</button>
        </div>
        <button type="button" className="floor-ask-go" onClick={onDone}>갈 만한 곳 보기</button>
        <button type="button" className="floor-ask-none" onClick={onNoStairs}>계단은 아예 못 오르세요</button>
      </div>
    </main>
    {children && <div className="floor-ask-more" id="floor-ask-more">{children}</div>}
    </>
  );
};

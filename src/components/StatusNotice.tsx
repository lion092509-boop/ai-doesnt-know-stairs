import React from 'react';

/**
 * 화면이 비거나 멈춘 것처럼 보일 때 쓰는 안내.
 * - loading: 느린 응답. 받는 중이라고 알린다.
 * - empty: 빈 결과. 없다고 알리고 다음에 누를 것을 준다.
 * - failed: 연결 실패나 API 오류. 무엇을 못 받았고 무엇은 볼 수 있는지 알리고 다시 받게 한다.
 */
export type NoticeKind = 'loading' | 'empty' | 'failed';

interface Props {
  kind: NoticeKind;
  title: string;
  children?: React.ReactNode;
  /** 연결에 실패했을 때 다시 해 볼 일. */
  onRetry?: () => void;
  retryLabel?: string;
  /** 빈 결과에서 이어서 할 일을 고르는 버튼들. */
  actions?: React.ReactNode;
  /** page는 목록 자리를 채우고, floating은 누른 버튼 위에, strip은 지도 바로 위 한 줄이다. */
  place?: 'page' | 'floating' | 'strip';
}

export const StatusNotice: React.FC<Props> = ({ kind, title, children, onRetry, retryLabel = '다시 받기', actions, place }) => (
  <div className={`status-notice ${kind} ${place ?? ''}`} role={kind === 'failed' ? 'alert' : 'status'} aria-busy={kind === 'loading'}>
    <svg className="notice-steps" viewBox="0 0 40 40" aria-hidden="true">
      <path d="M3 36H12V28H20V20H28V12H37" pathLength={100} />
    </svg>
    <p>
      <strong>{title}</strong>
      {children && <span>{children}</span>}
    </p>
    {actions && <div>{actions}</div>}
    {onRetry && <button type="button" onClick={onRetry}>{retryLabel}</button>}
  </div>
);

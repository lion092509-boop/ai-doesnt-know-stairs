import React from 'react';

type Kind = 'loading' | 'empty' | 'failed';

interface Props {
  /** 느린 응답(loading), 빈 결과(empty), 연결 실패(failed) */
  kind: Kind;
  title: string;
  children?: React.ReactNode;
  /** 연결에 실패했을 때 다시 해 볼 일. */
  onRetry?: () => void;
}

/** 자료를 기다리거나, 없거나, 못 받았을 때 화면에 알린다. */
export const StatusNotice: React.FC<Props> = ({ kind, title, children, onRetry }) => (
  <div className={`status-notice ${kind}`} role={kind === 'failed' ? 'alert' : 'status'} aria-busy={kind === 'loading'}>
    <p>
      <strong>{title}</strong>
      {children && <span>{children}</span>}
    </p>
    {onRetry && <button type="button" onClick={onRetry}>다시 받기</button>}
  </div>
);

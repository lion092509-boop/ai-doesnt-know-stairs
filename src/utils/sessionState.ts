import { type Dispatch, type SetStateAction, useEffect, useState } from 'react';

/** 새로고침해도 남는 상태. 이 탭에만 두고, 탭을 닫으면 사라진다. */
export function useSessionState<T>(key: string, empty: T, fromSaved: (saved: any) => T = (saved) => saved, toSaved: (value: T) => unknown = (value) => value): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(key) ?? 'null');
      return saved === null ? empty : fromSaved(saved);
    } catch {
      return empty;
    }
  });
  useEffect(() => {
    try {
      window.sessionStorage.setItem(key, JSON.stringify(value === empty ? null : toSaved(value)));
    } catch {
      // 저장소를 막은 브라우저에서는 새로고침하면 처음으로 돌아간다.
    }
  }, [value]);
  return [value, setValue];
}

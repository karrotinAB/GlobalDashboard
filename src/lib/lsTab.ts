// 다른 곳(발표 · 공지 '바로 가기')에서 이 페이지의 탭을 바꿀 때: window 'gd-ls' { key, value } 를 받아서 바로 바꿈
import { useEffect } from 'react';

export function useLsTab(key: string, apply: (v: string) => void) {
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ key: string; value: string }>).detail;
      if (d?.key === key) apply(d.value);
    };
    window.addEventListener('gd-ls', on);
    return () => window.removeEventListener('gd-ls', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

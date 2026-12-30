import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { DATA_MODE, StoreProvider } from './data/store';
import AuthGate from './components/AuthGate';
import './styles.css';
import { polyfillCountryFlagEmojis } from 'country-flag-emoji-polyfill';
import flagFont from 'country-flag-emoji-polyfill/dist/TwemojiCountryFlags.woff2?url';

// 윈도우는 나라 국기 이모티콘을 'KR' 글자로만 보여 줘서: 국기만 담은 글꼴을 우리 사이트에서 같이 내려줌 (국기 글자에만 쓰임)
polyfillCountryFlagEmojis('Twemoji Country Flags', flagFont);
import { startUpdateCheck } from './lib/updateCheck';

startUpdateCheck();

// 새 버전이 올라오면 예전 조각 파일(…-해시.js)이 사라져서 "Failed to fetch dynamically imported module" 이 남
//   → 한 번만 자동 새로고침 (무한 반복 막기: 30초 안에 또 나면 그냥 둠)
window.addEventListener('vite:preloadError', (e) => {
  try {
    const last = Number(sessionStorage.getItem('gd:reloadAt') ?? 0);
    if (Date.now() - last < 30_000) return;
    sessionStorage.setItem('gd:reloadAt', String(Date.now()));
  } catch {
    /* 저장 안 돼도 새로고침은 함 */
  }
  e.preventDefault();
  window.location.reload();
});

// 날짜 칸: 연도는 언제나 4자리까지만 (브라우저 기본은 6자리라 20262 처럼 들어감)
//   사이트 어디든 · 나중에 새로 만드는 페이지도 — 화면에 생기는 날짜 칸마다 max 를 자동으로 붙임
const DATE_MAX: Record<string, string> = { date: '9999-12-31', 'datetime-local': '9999-12-31T23:59', month: '9999-12', week: '9999-W52' };
const capYear = (root: ParentNode) =>
  root.querySelectorAll?.('input[type="date"]:not([max]), input[type="datetime-local"]:not([max]), input[type="month"]:not([max]), input[type="week"]:not([max])').forEach((el) => {
    const i = el as HTMLInputElement;
    i.max = DATE_MAX[i.type] ?? '';
  });
new MutationObserver((ms) => {
  for (const m of ms) {
    if (m.type === 'attributes') capYear(m.target.parentNode ?? document);
    else m.addedNodes.forEach((n) => n.nodeType === 1 && (((n as Element).matches?.('input') ? capYear(n.parentNode ?? document) : capYear(n as Element))));
  }
}).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['type'] });
capYear(document);

// 달력(크롬)에서 ↑↓ 로 달만 넘겨도 날짜가 바뀐 것으로 와서 바로 저장 → 창이 닫히거나 사라지던 것
//  같은 '일' 에 달(연도)만 바뀐 건 넘기는 중으로 보고 사이트에는 안 보냄 · 달력을 닫고 다른 곳을 누르거나 키를 누르면 그때 확정
//  (React 가 마지막으로 알고 있는 값은 _valueTracker 에 있음 — 없으면 예전처럼 바로 보냄)
{
  const pending = new Map<HTMLInputElement, string>();
  let replaying = false;
  const tracked = (el: HTMLInputElement) => (el as unknown as { _valueTracker?: { getValue: () => string } })._valueTracker?.getValue();
  const filter = (e: Event) => {
    const el = e.target as HTMLInputElement;
    if (replaying || !(el instanceof HTMLInputElement) || el.type !== 'date') return;
    const prev = tracked(el);
    const cur = el.value;
    if (prev && cur && prev.slice(8) === cur.slice(8) && prev.slice(0, 7) !== cur.slice(0, 7)) {
      e.stopImmediatePropagation();
      pending.set(el, cur);
    } else pending.delete(el);
  };
  const setVal = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  const flush = () => {
    if (!pending.size) return;
    const list = [...pending];
    pending.clear();
    replaying = true;
    try {
      for (const [el, v] of list) {
        if (!el.isConnected) continue;
        setVal?.call(el, v);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    } finally {
      replaying = false;
    }
  };
  window.addEventListener('input', filter, true);
  window.addEventListener('change', filter, true);
  window.addEventListener('pointerdown', flush, true);
  window.addEventListener('keydown', flush, true);
  window.addEventListener('focusout', (e) => pending.has(e.target as HTMLInputElement) && flush(), true);
}

// 글사부 출근 (#/office): 메뉴에 없음 · 링크로만. 대시보드 데이터를 안 불러오고 서버가 모아 준 것만 보여줌
const Office = lazy(() => import('./pages/Office'));
const isOffice = () => /^#\/?office\b/.test(window.location.hash);
// Compliance (#/compliance): 같은 사이트 · 같은 로그인이지만 대시보드 화면(메뉴 · 커버) 없이 따로 된 사이트처럼
const Compliance = lazy(() => import('./pages/Compliance'));
const isCompliance = () => /^#\/?compliance\b/.test(window.location.hash);

function Root() {
  const [office, setOffice] = useState(isOffice);
  const [cmp, setCmp] = useState(isCompliance);
  useEffect(() => {
    const h = () => (setOffice(isOffice()), setCmp(isCompliance()));
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  if (office) {
    const page = (
      <Suspense fallback={null}>
        <Office />
      </Suspense>
    );
    return DATA_MODE === 'local' ? page : <AuthGate officePage>{page}</AuthGate>;
  }
  if (cmp) {
    const page = (
      <Suspense fallback={null}>
        <Compliance />
      </Suspense>
    );
    return DATA_MODE === 'local' ? page : <AuthGate>{page}</AuthGate>;
  }
  const app = (
    <StoreProvider>
      <App />
    </StoreProvider>
  );
  return DATA_MODE === 'local' ? app : <AuthGate>{app}</AuthGate>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);

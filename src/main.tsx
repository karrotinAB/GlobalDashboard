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

// 글사부 출근 (#/office): 메뉴에 없음 · 링크로만. 대시보드 데이터를 안 불러오고 서버가 모아 준 것만 보여줌
const Office = lazy(() => import('./pages/Office'));
const isOffice = () => /^#\/?office\b/.test(window.location.hash);

function Root() {
  const [office, setOffice] = useState(isOffice);
  useEffect(() => {
    const h = () => setOffice(isOffice());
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

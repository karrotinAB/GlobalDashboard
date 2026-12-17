import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { DATA_MODE, StoreProvider } from './data/store';
import AuthGate from './components/AuthGate';
import './styles.css';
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

import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { DATA_MODE, StoreProvider } from './data/store';
import AuthGate from './components/AuthGate';
import './styles.css';
import { startUpdateCheck } from './lib/updateCheck';

startUpdateCheck();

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

// 구석 📅: 누르면 이번 달 · 다음 달 작은 달력 (숫자만 · 일요일부터) · 💱 환율 (수출 통화 · 최근 1주일, ECOS 매매기준율)
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../data/store';
import { exportCur, useFxRates } from '../lib/sales';

const pad = (n: number) => String(n).padStart(2, '0');
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function Month({ y, m, todayKey }: { y: number; m: number; todayKey: string }) {
  const first = new Date(y, m, 1);
  const lead = first.getDay(); // 일요일 = 0
  const days = new Date(y, m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  return (
    <div className="mcal-month">
      <div className="mcal-title">
        {y}. {m + 1}월
      </div>
      <div className="mcal-grid">
        {DOW.map((d, i) => (
          <span key={`h${i}`} className={`mcal-h ${i === 6 ? 'sat' : i === 0 ? 'sun' : ''}`}>
            {d}
          </span>
        ))}
        {cells.map((d, i) => (
          <span key={i} className={`mcal-d ${i % 7 === 6 ? 'sat' : i % 7 === 0 ? 'sun' : ''} ${d && `${y}-${pad(m + 1)}-${pad(d)}` === todayKey ? 'today' : ''}`}>
            {d ?? ''}
          </span>
        ))}
      </div>
    </div>
  );
}

/** 최근 n일 (서울 날짜, 오늘부터 거꾸로) */
function lastDaysKo(n: number) {
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date(Date.now() - i * 86400000)));
  return out;
}
const DOW_KO = ['일', '월', '화', '수', '목', '금', '토'];
/** 1 단위가 너무 작은 통화 (몽골 투그릭 0.41원 …) 는 100 단위로 */
const unitOf = (rates: number[]) => (rates.length && Math.max(...rates) < 10 ? 100 : 1);

function FxWeek() {
  const { data } = useStore();
  // 수출 통화로 설정된 화폐 (원화 빼고 · 없으면 달러)
  const curs = useMemo(() => {
    const set = new Set<string>(['USD']);
    for (const c of data.companies ?? []) {
      const x = exportCur(c);
      if (x && x !== 'KRW') set.add(x);
    }
    return [...set];
  }, [data.companies]);
  // 고시된 날만 7일 (주말 · 공휴일 · 아직 고시 전인 오늘은 빼고 더 앞으로) — 3주 치에서 고름
  const span = lastDaysKo(21);
  const months = [...new Set(span.map((d) => d.slice(0, 7)))];
  const fx = useFxRates(curs, months);
  const rateOf = (cur: string, iso: string) => fx[cur]?.[iso.slice(0, 7)]?.[iso.slice(8, 10)];
  const days = span.filter((d) => curs.some((c) => rateOf(c, d) != null)).slice(0, 7);
  const loaded = days.length > 0;
  const [copied, setCopied] = useState('');
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = document.createElement('textarea');
      t.value = text;
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
    setCopied(key);
    window.setTimeout(() => setCopied((c) => (c === key ? '' : c)), 1200);
  };
  return (
    <div className="mcal-fx">
      <div className="mcal-title">💱 환율 · 최근 1주일</div>
      <table>
        <thead>
          <tr>
            <th />
            {curs.map((c) => {
              const u = unitOf(days.map((d) => rateOf(c, d)).filter((v): v is number => v != null));
              return (
                <th key={c}>
                  {u === 100 ? '100 ' : ''}
                  {c}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {days.map((d) => {
            const dow = new Date(`${d}T00:00:00`).getDay();
            return (
              <tr key={d}>
                <td className="mcal-fx-d">
                  {Number(d.slice(5, 7))}/{Number(d.slice(8, 10))} <small>{DOW_KO[dow]}</small>
                </td>
                {curs.map((c) => {
                  const u = unitOf(days.map((x) => rateOf(c, x)).filter((v): v is number => v != null));
                  const v = rateOf(c, d);
                  if (v == null) return <td key={c} className="r muted">—</td>;
                  const shown = (v * u).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                  const key = `${c}|${d}`;
                  return (
                    <td key={c} className="r">
                      <button type="button" className={`mcal-fx-v ${copied === key ? 'done' : ''}`} title="눌러서 복사" onClick={() => void copy(key, (v * u).toFixed(2))}>
                        {copied === key ? '복사됨 ✓' : shown}
                      </button>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted small">{loaded ? '원 기준 · 한국은행 ECOS 매매기준율 · 숫자를 누르면 복사돼요' : '환율 불러오는 중… (없으면 설정 › 판매 데이터 API › 환율 가져오기)'}</p>
    </div>
  );
}

export default function MiniCal() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'cal' | 'fx'>(() => {
    try {
      return localStorage.getItem('gd:mcalTab') === 'fx' ? 'fx' : 'cal';
    } catch {
      return 'cal';
    }
  });
  const pick = (t: 'cal' | 'fx') => {
    setTab(t);
    try {
      localStorage.setItem('gd:mcalTab', t);
    } catch {
      /* 무시 */
    }
  };
  const [shift, setShift] = useState(0); // ‹ › 로 앞뒤 달
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const a = new Date(now.getFullYear(), now.getMonth() + shift, 1);
  const b = new Date(a.getFullYear(), a.getMonth() + 1, 1);
  return (
    <>
      <button className={`mcal-btn ${open ? 'on' : ''}`} onClick={() => (setOpen(!open), setShift(0))} title={tab === 'fx' ? '환율 · 최근 1주일' : '이번 달 · 다음 달 달력'} aria-label={tab === 'fx' ? '환율' : '작은 달력'}>
        {tab === 'fx' ? '💱' : '📅'}
      </button>
      {open && (
        <>
          <div className="mcal-bg" onClick={() => setOpen(false)} />
          <div className="mcal-pop" role="dialog" aria-label="작은 달력">
            <div className="mcal-tabs">
              <button className={tab === 'cal' ? 'on' : ''} onClick={() => pick('cal')}>
                📅 달력
              </button>
              <button className={tab === 'fx' ? 'on' : ''} onClick={() => pick('fx')}>
                💱 환율
              </button>
            </div>
            {tab === 'fx' ? (
              <FxWeek />
            ) : (
              <>
                <div className="mcal-nav">
                  <button className="link" onClick={() => setShift(shift - 1)} aria-label="앞 달">
                    ‹
                  </button>
                  {shift !== 0 && (
                    <button className="link small" onClick={() => setShift(0)}>
                      이번 달
                    </button>
                  )}
                  <button className="link" onClick={() => setShift(shift + 1)} aria-label="다음 달">
                    ›
                  </button>
                </div>
                <div className="mcal-months">
                  <Month y={a.getFullYear()} m={a.getMonth()} todayKey={todayKey} />
                  <Month y={b.getFullYear()} m={b.getMonth()} todayKey={todayKey} />
                </div>
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}

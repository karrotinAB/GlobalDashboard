// 글사부 출근 (#/office) — 메뉴에 없고 링크로만 들어옴
// 출근 태그 찍은 사람은 '회사' 안에, 퇴근 · 출근 전 · 휴가 · 시차는 회사 밖에
// 데이터: 서버 officeBoard (이름 · 캐릭터 · 색 · 오늘 근태만) — 출근 페이지 전용 계정도 볼 수 있게
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../firebase';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { DATA_MODE } from '../data/store';
import { adjustLeave } from '../lib/mem';
import { characterSrc, charOf } from '../components/ui';
import { logout } from '../components/AuthGate';
import type { Attendance } from '../types';

type Person = { id: string; group: string; order: number; name: string; character?: string | null; color?: string | null; memName?: string | null; title?: string; altNames?: string[]; ext?: string | null };
type Rec = { name: string; date: string; status: string; start?: string | null; end?: string | null; period?: string | null };
type Board = { today: string; people: Person[]; attendance: Rec[] };

const GROUP_LABEL: Record<string, string> = { leader: '', '1': '1조', '2': '2조', '3': '3조', trade: '무역사무' };
const GROUP_ORDER: Record<string, number> = { leader: 0, '1': 1, '2': 2, '3': 3, trade: 4 };

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
};
const ampm = (hhmm?: string | null) => {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const nowMinutes = () => {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
  return toMin(p);
};
const short = (n: string) => (/^[가-힣]{3}$/.test(n) ? n.slice(1) : n);

type Where = 'in' | 'off' | 'shift' | 'away' | 'before' | 'none';
type Placed = { p: Person; where: Where; note: string; sub?: string };

/** 이 사람 오늘 어디: 회사 안 / 퇴근 / 시차(아직 안 옴) / 휴가·출장 / 출근 전 / 기록 없음 */
function place(p: Person, recs: Rec[], nowMin: number): Placed {
  const names = [p.memName, p.name, ...(p.altNames ?? [])].filter(Boolean).map((x) => String(x).trim());
  const raw = names.map((n) => recs.find((r) => r.name === n)).find(Boolean);
  const r = raw ? adjustLeave({ id: '', memberId: '', date: raw.date, status: raw.status, start: raw.start ?? undefined, end: raw.end ?? undefined, period: raw.period ?? undefined } as Attendance) : undefined;
  if (!r) return { p, where: 'none', note: '기록 없음' };
  const out = r.status.includes('퇴근');
  const shift = /시차|반차|외출|조퇴|지각/.test(`${r.status} ${r.period ?? ''}`);
  const tm = r.period?.match(/(\d{1,2}:\d{2})\s*[~\-–]\s*(\d{1,2}:\d{2})/);
  if (out) return { p, where: 'off', note: r.end ? `${ampm(r.end)} 퇴근` : '퇴근' };
  if (r.status === '근무') {
    // 회사 안. 시차가 오후에 있으면 '퇴근 예정'
    const left = r.end ? toMin(r.end) - nowMin : null;
    return { p, where: 'in', note: r.start ? `${ampm(r.start)} 출근` : '근무 중', sub: shift && r.period ? `⏱ ${r.period}` : left !== null && left > 0 && left <= 60 ? `퇴근까지 ${left}분` : undefined };
  }
  if (shift) return { p, where: 'shift', note: r.period ?? r.status, sub: tm ? `${ampm(tm[2])}에 와요` : undefined };
  if (r.status === '근무전') return { p, where: 'before', note: '아직 출근 전' };
  return { p, where: 'away', note: r.status, sub: r.period ?? undefined };
}

/** 로컬 모드 (서버 없음): 보기용 가짜 */
function demoBoard(): Board {
  const today = new Date().toISOString().slice(0, 10);
  const ppl: Person[] = [
    { id: 'l1', group: 'leader', order: 0, name: '김이사', title: '이사님', ext: '001' },
    { id: 'l2', group: 'leader', order: 0, name: '이팀장', title: '팀장님' },
    ...['유정', '민지', '가영', '하늘', '서준', '도윤', '지우', '수아', '예준'].map((n, i) => ({ id: `m${i}`, group: String((i % 3) + 1), order: i, name: n, ext: String(40 + i).padStart(3, '0') })),
    { id: 't1', group: 'trade', order: 0, name: '은비' },
    { id: 't2', group: 'trade', order: 1, name: '태오' },
  ];
  const at = (name: string, status: string, start?: string, end?: string, period?: string): Rec => ({ name, date: today, status, start, end, period });
  return {
    today,
    people: ppl,
    attendance: [
      at('김이사', '근무', '08:40', '17:40'),
      at('이팀장', '연차', undefined, undefined, '26.12.11'),
      at('유정', '근무', '08:55', '17:55'),
      at('민지', '근무', '11:00', '19:00', '대체시차 10:00~11:00'),
      at('가영', '근무', '09:10', '18:10'),
      at('하늘', '퇴근', '07:30', '16:30'),
      at('서준', '근무전', undefined, undefined, '대체시차 09:00~13:00'),
      at('도윤', '출장', undefined, undefined, '26.12.09~26.12.13'),
      at('지우', '근무전'),
      at('수아', '근무', '09:00', '18:00'),
      at('은비', '근무', '08:50', '17:50'),
    ],
  };
}

export default function Office() {
  const [board, setBoard] = useState<Board | null>(null);
  const [err, setErr] = useState('');
  const [nowMin, setNowMin] = useState(nowMinutes);
  const [at, setAt] = useState<Date | null>(null);

  useEffect(() => {
    document.title = '글사부 출근';
    let alive = true;
    const load = async () => {
      try {
        const b = DATA_MODE === 'local' ? demoBoard() : ((await httpsCallable(functions, 'officeBoard')()).data as Board);
        if (!alive) return;
        setBoard(b);
        setErr('');
        setAt(new Date());
      } catch (e) {
        if (alive) setErr((e as Error).message || '불러오지 못했어요');
      }
    };
    void load();
    // 근태는 대시보드 홈처럼 실시간 (mem 연동으로 바뀌면 바로) · 사람 목록(이름 · 캐릭터)은 처음 한 번
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
    const un =
      DATA_MODE === 'local'
        ? () => {}
        : onSnapshot(
            query(collection(db, 'memAttendance'), where('date', '==', today)),
            (snap) => {
              const attendance = snap.docs.map((d) => d.data() as Rec);
              setBoard((b) => (b ? { ...b, attendance } : b));
              setAt(new Date());
            },
            () => {}, // 못 읽으면 서버에서 받은 것 그대로
          );
    // '퇴근까지 N분' 같은 남은 시간 계산용 시계
    const t1 = setInterval(() => setNowMin(nowMinutes()), 60000);
    return () => {
      alive = false;
      un();
      clearInterval(t1);
    };
  }, []);

  const placed = useMemo(() => {
    if (!board) return [];
    return board.people
      .filter((p) => p.name)
      .sort((a, b) => (GROUP_ORDER[a.group] ?? 9) - (GROUP_ORDER[b.group] ?? 9) || a.order - b.order)
      .map((p) => place(p, board.attendance, nowMin));
  }, [board, nowMin]);

  const inside = placed.filter((x) => x.where === 'in');
  const outside: { key: Where; label: string; list: Placed[] }[] = [
    { key: 'shift', label: '⏱ 시차 · 반차', list: placed.filter((x) => x.where === 'shift') },
    { key: 'before', label: '☕ 출근 전', list: placed.filter((x) => x.where === 'before') },
    { key: 'off', label: '🌙 퇴근', list: placed.filter((x) => x.where === 'off') },
    { key: 'away', label: '🏖 휴가 · 출장', list: placed.filter((x) => x.where === 'away') },
    { key: 'none', label: '… 기록 없음', list: placed.filter((x) => x.where === 'none') },
  ];
  const clock = `${String(Math.floor(nowMin / 60)).padStart(2, '0')}:${String(nowMin % 60).padStart(2, '0')}`;

  return (
    <div className="office">
      <header className="office-head">
        <div>
          <h1>🏢 글사부 출근</h1>
          <p className="muted small">
            {board?.today.replace(/-/g, '.')} · 지금 {clock}
            {at && ` · ${ampm(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }).format(at))} 기준`}
          </p>
        </div>
        {DATA_MODE !== 'local' && (
          <button className="link small" onClick={() => void logout()}>
            로그아웃
          </button>
        )}
      </header>

      {err && <p className="office-err">⚠ {err}</p>}
      {!board && !err && <p className="muted">불러오는 중…</p>}

      {board && (
        <>
          <section className="office-building">
            <div className="office-roof">
              <span>회사</span>
              <b>{inside.length}명</b>
            </div>
            <div className="office-floor">
              {inside.length ? inside.map((x) => <Dude key={x.p.id} x={x} />) : <p className="muted small office-empty">아직 아무도 없어요</p>}
            </div>
          </section>

          <section className="office-yard">
            {outside
              .filter((g) => g.list.length)
              .map((g) => (
                <div key={g.key} className={`office-out ${g.key}`}>
                  <h3>
                    {g.label} <span className="muted">{g.list.length}</span>
                  </h3>
                  <div className="office-row">
                    {g.list.map((x) => (
                      <Dude key={x.p.id} x={x} />
                    ))}
                  </div>
                </div>
              ))}
          </section>
        </>
      )}
    </div>
  );
}

function Dude({ x }: { x: Placed }) {
  const { p } = x;
  const tag = p.group === 'leader' ? p.title : GROUP_LABEL[p.group];
  return (
    <div className={`dude ${x.where}`} style={{ '--c': p.color || '#c9a99f' } as CSSProperties}>
      <img src={characterSrc(charOf({ id: p.id, character: p.character ?? undefined }))} alt="" />
      <b>{p.group === 'leader' ? short(p.name) : p.name}</b>
      {tag && <span className="dude-tag">{tag}</span>}
      <span className="dude-note">{x.note}</span>
      {x.sub && <span className="dude-sub">{x.sub}</span>}
      {p.ext && <span className="dude-ext">사내번호 {p.ext}</span>}
    </div>
  );
}

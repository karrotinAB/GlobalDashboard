import { useEffect, useState, type CSSProperties } from 'react';
import { collection, deleteDoc, doc, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { app, db, RTDB_URL } from '../firebase';
import { useLookups, useStore } from '../data/store';
import { useAccess } from './AuthGate';

interface Seen {
  email: string;
  name?: string; // 보내는 사람이 정한 표시 이름 (어느 조·페이지에서든 같은 이름)
  color?: string;
  page: string; // '조:페이지' (예: '2:home', 'p1a2:home') 또는 무역사무 'thome'
  v?: number; // 2 = 공간까지 구분하는 새 신호 (옛 화면이 보낸 신호는 무시)
  at: number; // 마지막으로 "보는 중" 신호를 보낸 시각 (ms)
}

const BEAT = 40_000; // 40초마다 "보는 중" 신호
const ALIVE = 95_000; // 이 안에 신호가 있으면 지금 보는 중

// Realtime Database: presence/{페이지}/{이메일} — 창을 닫거나 끊기면 서버가 알아서 지움 (40초 신호 필요 없음)
//   주소(RTDB_URL)가 있을 때만 불러옴 (없으면 첫 화면 용량을 안 늘림)
type Rt = { m: typeof import('firebase/database'); d: import('firebase/database').Database };
let rtCache: Rt | null = null;
let rtLoading: Promise<Rt | null> | null = null;
const loadRt = () =>
  (rtLoading ??= RTDB_URL
    ? import('firebase/database').then((m) => (rtCache = { m, d: m.getDatabase(app, RTDB_URL) })).catch(() => null)
    : Promise.resolve(null));
/** 키에 못 쓰는 글자 (. $ # [ ] /) 바꾸기 — 보안 규칙도 같은 규칙 ('.' → ',') */
const keyOf = (s: string) => s.toLowerCase().replace(/\./g, ',').replace(/[$#[\]/]/g, '_');

const PAGE_NAME: Record<string, string> = {
  home: '홈',
  todos: '주간 할일',
  orders: '주문 관리',
  claims: '클레임',
  settings: '설정',
  requests: '무역사무요청',
  thome: '무역사무 홈',
  twork: '무역사무 업무',
};

/** 지금 이 페이지를 보고 있는 사람 (presence/{이메일} 문서). 로그인한 Firebase 모드에서만 */
export default function Presence({ page }: { page: string }) {
  const me = useAccess();
  const { members: team } = useLookups();
  const members = [...team, ...useStore().data.tradeMembers];
  const [all, setAll] = useState<Seen[]>([]);
  const [, tick] = useState(0);

  // 내 표시 이름: 내 카드 이름(지금 보는 공간에 있으면 기억해 둠) → 기억해 둔 이름 → 계정 이름 → 이메일 앞
  const myCard = members.find((x) => x.email?.toLowerCase() === me.email);
  if (myCard) {
    try {
      localStorage.setItem('gd:myName', myCard.name);
      localStorage.setItem('gd:myColor', myCard.color);
    } catch {
      /* 무시 */
    }
  }
  let saved: string | null = null;
  let savedColor: string | null = null;
  try {
    saved = localStorage.getItem('gd:myName');
    savedColor = localStorage.getItem('gd:myColor');
  } catch {
    /* 무시 */
  }
  const myName = myCard?.name ?? saved ?? me.accountName ?? me.email.split('@')[0];
  const myColor = myCard?.color ?? savedColor ?? undefined;

  // IT 검토용 계정은 Firestore 가드를 거쳐야 해서 늘 Firestore 로
  const [rt, setRt] = useState<Rt | null>(rtCache);
  useEffect(() => {
    if (!me.auditor && RTDB_URL && !rt) void loadRt().then(setRt);
  }, [me.auditor, rt]);
  const live = !me.auditor ? rt : null;

  // 내 "보는 중" 신호 보내기
  useEffect(() => {
    if (!me.email) return;
    const data = { email: me.email, name: myName, ...(myColor ? { color: myColor } : {}), page, v: 2 };
    if (live) {
      // Realtime Database: 이 페이지에 있는 동안만 · 닫거나 끊기면 서버가 지움
      const { m, d } = live;
      const r = m.ref(d, `presence/${keyOf(page)}/${keyOf(me.email)}`);
      const on = () => {
        void m.onDisconnect(r).remove();
        void m.set(r, { ...data, at: Date.now() }).catch(() => {});
      };
      const off = () => void m.remove(r).catch(() => {});
      if (document.visibilityState === 'visible') on();
      const onVis = () => (document.visibilityState === 'visible' ? on() : off());
      document.addEventListener('visibilitychange', onVis);
      return () => {
        document.removeEventListener('visibilitychange', onVis);
        off();
      };
    }
    const fref = doc(db, 'presence', me.email);
    const beat = () => {
      if (document.visibilityState === 'visible') setDoc(fref, { ...data, at: Date.now() }).catch(() => {});
    };
    beat();
    const id = setInterval(beat, BEAT);
    const onVis = () => (document.visibilityState === 'visible' ? beat() : setDoc(fref, { ...data, page: '', at: Date.now() }).catch(() => {}));
    const onLeave = () => deleteDoc(fref).catch(() => {});
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onLeave);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onLeave);
    };
  }, [me.email, page, myName, myColor, live]);

  // 다른 사람 신호 듣기: 지금 이 페이지에 있는 사람만 (예전엔 모든 사람 신호를 다 들어서 읽기가 많았음)
  useEffect(() => {
    if (!me.email) return;
    setAll([]);
    if (live) {
      return live.m.onValue(
        live.m.ref(live.d, `presence/${keyOf(page)}`),
        (snap) => setAll(Object.values((snap.val() ?? {}) as Record<string, Seen>).map((x) => ({ ...x, page }))),
        () => setAll([]),
      );
    }
    return onSnapshot(
      query(collection(db, 'presence'), where('page', '==', page)),
      (snap) => setAll(snap.docs.map((d) => d.data() as Seen)),
      () => setAll([]),
    );
  }, [me.email, page, live]);

  // 오래된 신호가 사라지도록 20초마다 다시 그림
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 20_000);
    return () => clearInterval(id);
  }, []);

  if (!me.email) return null;
  const now = Date.now();
  const here = all
    // 같은 대시보드(같은 조·개인 공간·무역사무)의 같은 페이지를 지금 보는 사람만
    .filter((s) => s.v === 2 && s.page === page && (!!live || now - s.at < ALIVE)) // Realtime Database 는 끊기면 서버가 지워 줘서 시간 검사 필요 없음
    .sort((a, b) => (a.email === me.email ? 1 : b.email === me.email ? -1 : a.email.localeCompare(b.email)));
  if (!here.length) return null;

  return (
    <div className="presence" title={`지금 ${PAGE_NAME[page.split(':').pop()!] ?? '이 페이지'}를 보고 있는 사람`}>
      {here.map((s) => {
        const m = members.find((x) => x.email?.toLowerCase() === s.email);
        const name = (s.email === me.email ? myName : undefined) ?? s.name ?? m?.name ?? s.email.split('@')[0];
        const isMe = s.email === me.email;
        return (
          <span
            key={s.email}
            className={`pres-dot ${isMe ? 'me' : ''}`}
            style={{ '--c': (s.email === me.email ? myColor : undefined) ?? s.color ?? m?.color ?? '#9c8480' } as CSSProperties}
            title={`${name}${isMe ? ' (나)' : ''} · ${PAGE_NAME[page.split(':').pop()!] ?? ''} 보는 중`}
          >
            {name.slice(0, 2)}
          </span>
        );
      })}
      <span className="pres-label">보는 중</span>
    </div>
  );
}

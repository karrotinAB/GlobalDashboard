// 📊 읽기 측정: 사이트가 Firestore 에서 얼마나 읽는지 (컬렉션 · 시간 · 조별) → readStats/{YYYY-MM-DD} 에 모아서 (관리자 설정에서 봄)
//   Firestore 는 30분 넘게 끊겼다 다시 구독하면 그 컬렉션 문서를 전부 다시 읽은 것으로 쳐요 (그 안이면 바뀐 것만)
//   → 이 기기에서 그 컬렉션을 마지막으로 구독하고 있던 때를 기억해 두고, 30분이 지났으면 '전부', 아니면 '바뀐 것만' 으로 셈 (어림값)
//   모은 숫자는 5분마다 · 화면을 떠날 때 한 번에 씀 (쓰기 1번)
import { doc, increment, setDoc } from 'firebase/firestore';
import { setReadHook } from './fsGuard';
import { db } from '../firebase';

const AT = 'gd:listenAt'; // { 컬렉션 경로: 마지막으로 구독 중이던 때 (ms) }
const GAP = 30 * 60 * 1000;
const readAt = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(AT) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
};
const live = new Set<string>(); // 지금 구독 중인 경로
let pending: Record<string, number> = {};
let opens = 0;
let who = '';
let timer = 0;

/** 구독을 시작할 때: 30분 넘게 안 들었으면 true (= 첫 결과를 전부 읽은 것으로 셈) */
export function meterListen(path: string): boolean {
  const last = readAt()[path] ?? 0;
  live.add(path);
  touch();
  start();
  return Date.now() - last > GAP;
}
export function meterStop(path: string) {
  touch();
  live.delete(path);
}
/** 읽은 수 더하기 (컬렉션 이름 · 문서 수) */
export function meterAdd(col: string, n: number) {
  if (n <= 0) return;
  pending[col] = (pending[col] ?? 0) + n;
}
export function meterOpen(space: string) {
  who = space;
  opens += 1;
  start();
}

function touch() {
  if (!live.size) return;
  const m = readAt();
  const now = Date.now();
  for (const p of live) m[p] = now;
  try {
    localStorage.setItem(AT, JSON.stringify(m));
  } catch {
    /* 저장 못 해도 측정만 조금 틀림 */
  }
}

const kst = () => new Date(Date.now() + 9 * 3600000).toISOString();
async function flush() {
  touch();
  const p = pending;
  const o = opens;
  const total = Object.values(p).reduce((a, b) => a + b, 0);
  if (!total && !o) return;
  pending = {};
  opens = 0;
  const t = kst();
  const data: Record<string, unknown> = { total: increment(total), [`h${t.slice(11, 13)}`]: increment(total) };
  for (const [c, n] of Object.entries(p)) data[`c_${c.replace(/[^\w-]/g, '_')}`] = increment(n);
  if (who) data[`s_${who.replace(/[^\w-]/g, '_')}`] = increment(total);
  if (o) data.opens = increment(o);
  try {
    await setDoc(doc(db, 'readStats', t.slice(0, 10)), data, { merge: true });
  } catch {
    // 규칙이 아직 안 올라갔으면 (deploy.bat 전) 그냥 버림
  }
}
function start() {
  if (timer) return;
  timer = window.setInterval(() => void flush(), 5 * 60 * 1000);
  window.setInterval(touch, 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush();
  });
  window.addEventListener('pagehide', () => void flush());
}

// 사이트의 모든 Firestore 구독 · 읽기를 셈 (fsGuard 의 onSnapshot · getDoc · getDocs)
setReadHook({ listen: meterListen, stop: meterStop, add: meterAdd });

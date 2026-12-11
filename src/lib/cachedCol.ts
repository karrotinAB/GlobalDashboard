// 큰 컬렉션(번역 사전 · 고른 분류 기록)을 아껴 읽기
//  - 이 브라우저에 저장해 둔 목록을 먼저 쓰고, 그 뒤로는 바뀐 것(at 이 더 최근인 것)만 Firestore 에서 받음
//  - 페이지를 오가도 구독 하나만 (예전엔 열 때마다 · 화면마다 전체를 다시 읽어 하루 10만 번 넘게 읽었음)
//  - 누가 지우면 transCfg/reset_{컬렉션} 의 at 을 바꿔 둠 → 다른 브라우저도 한 번 전체 다시 받음
import { useEffect, useState } from 'react';
import { collection, doc, getDocs, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { db } from '../firebase';

type Row = { id: string; at?: string } & Record<string, unknown>;
type Hub = { list: Row[] | null; subs: Set<(l: Row[]) => void>; started: boolean; savedAt: string; stopInc?: () => void };
const hubs = new Map<string, Hub>();
const lsKey = (name: string) => `gd:cc:${name}`;

function save(name: string, h: Hub) {
  try {
    localStorage.setItem(lsKey(name), JSON.stringify({ savedAt: h.savedAt, list: h.list }));
  } catch {
    /* 저장 공간이 모자라면 캐시 없이 (그래도 구독은 하나) */
  }
}
function emit(h: Hub) {
  for (const f of h.subs) f(h.list ?? []);
}
function startInc(name: string, h: Hub) {
  h.stopInc?.();
  const max = (h.list ?? []).reduce((m, r) => (r.at && r.at > m ? r.at : m), '');
  // 다른 사람 컴퓨터 시계가 조금 늦을 수 있어서 10분 앞부터
  const from = max ? new Date(Date.parse(max) - 600000).toISOString() : '';
  h.stopInc = onSnapshot(
    query(collection(db, name), where('at', '>', from)),
    (snap) => {
      if (!snap.docChanges().length) return;
      const m = new Map((h.list ?? []).map((r) => [r.id, r]));
      for (const c of snap.docChanges()) {
        if (c.type === 'removed') m.delete(c.doc.id);
        else m.set(c.doc.id, { ...(c.doc.data() as Row), id: c.doc.id });
      }
      h.list = [...m.values()];
      save(name, h);
      emit(h);
    },
    () => {},
  );
}
async function full(name: string, h: Hub) {
  const snap = await getDocs(collection(db, name));
  h.list = snap.docs.map((d) => ({ ...(d.data() as Row), id: d.id }));
  h.savedAt = new Date().toISOString();
  save(name, h);
  emit(h);
  startInc(name, h);
}
function start(name: string, h: Hub) {
  h.started = true;
  try {
    const c = JSON.parse(localStorage.getItem(lsKey(name)) ?? 'null') as { savedAt: string; list: Row[] } | null;
    if (c?.list) {
      h.list = c.list;
      h.savedAt = c.savedAt;
      emit(h);
    }
  } catch {
    /* 무시 */
  }
  let first = true;
  onSnapshot(
    doc(db, 'transCfg', `reset_${name}`),
    (d) => {
      const resetAt = String(d.get('at') ?? '');
      if (!h.list || (resetAt && resetAt > h.savedAt)) void full(name, h).catch(() => {});
      else if (first) startInc(name, h);
      first = false;
    },
    () => {
      if (!h.list) void full(name, h).catch(() => {});
    },
  );
}

/** 컬렉션 전체 목록 (처음엔 null) */
export function useCachedCol<T>(name: string): T[] | null {
  const h = hubs.get(name) ?? hubs.set(name, { list: null, subs: new Set(), started: false, savedAt: '' }).get(name)!;
  const [list, setList] = useState<T[] | null>(h.list as T[] | null);
  useEffect(() => {
    if (!name) return; // 로컬 모드 등: 안 씀
    const f = (l: Row[]) => setList(l as unknown as T[]);
    h.subs.add(f);
    if (!h.started) start(name, h);
    else if (h.list) f(h.list);
    return () => void h.subs.delete(f);
  }, [h, name]);
  return list;
}

/** 지운 뒤 부르기: 모든 브라우저가 한 번 전체를 다시 받게 */
export async function markColReset(name: string) {
  await setDoc(doc(db, 'transCfg', `reset_${name}`), { at: new Date().toISOString() });
}

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { isAuditorSession } from '../lib/fsGuard';
import type { CollectionName, Collections, Item } from '../types';
import { createFirestoreBackend, createLocalBackend, emptyCollections, type Backend } from './backend';
import { DEFAULT_TEAM, physName } from '../lib/team';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAccess } from '../components/AuthGate';
import { seedData } from './seed';
import { db } from '../firebase';
import { saveProfileFrom, useProfiles, withProfile } from '../lib/profiles';
import type { Member } from '../types';

/** VITE_DATA_MODE=local 이면 브라우저에만 저장 (혼자 테스트용). 기본은 Firestore 팀 공유 */
export const DATA_MODE: Backend['mode'] = import.meta.env.VITE_DATA_MODE === 'local' ? 'local' : 'firestore';
const backend: Backend = DATA_MODE === 'local' ? createLocalBackend(seedData) : createFirestoreBackend(db);

interface StoreValue {
  data: Collections;
  mode: Backend['mode'];
  loading: boolean;
  error: string | null;
  save<C extends CollectionName>(col: C, item: Item<C>): void;
  saveMany<C extends CollectionName>(col: C, items: Item<C>[]): Promise<void>;
  remove(col: CollectionName, id: string): void;
  reload(): Promise<void>;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const { role, viewTeam } = useAccess();
  // 어느 조 데이터를 볼지 (무역사무는 요청·무역사무 담당자 + 모든 조 담당자 이름만)
  backend.configure({ team: role === 'trade' ? DEFAULT_TEAM : viewTeam, trade: role === 'trade' });
  const [data, setData] = useState<Collections>(emptyCollections);
  const homeRef = useRef('');
  homeRef.current = role === 'trade' ? 'trade' : viewTeam;
  // 사람 정보 (이메일 같은 카드는 모든 대시보드에서 같은 이름 · 캐릭터 · 말풍선 · 시계 · mem 이름)
  const { profiles } = useProfiles();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(0); // 저장 중에는 실시간 새로고침으로 덮어쓰지 않도록

  const reload = useCallback(async () => {
    try {
      const d = await backend.load();
      if (pending.current === 0) setData(d);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
    return backend.subscribe((patch) => {
      // Firestore: 바뀐 컬렉션만 교체 (내 저장도 바로 반영됨) / 로컬: 다시 읽기
      if (patch) setData((prev) => ({ ...prev, ...patch }));
      else reload();
    });
  }, [reload]);

  const run = useCallback(
    async (fn: () => Promise<void>) => {
      pending.current++;
      try {
        await fn();
        setError(null);
      } catch (e) {
        // IT 검토용 계정: 기존 데이터 고치기는 막혀 있음 → 알아듣기 쉽게
        setError(isAuditorSession() && /permission/i.test(String((e as { code?: string }).code ?? (e as Error).message)) ? '🔒 IT 검토용 계정이라 기존 데이터는 고칠 수 없어요 (새로 넣는 건 가짜 데이터로 저장돼요)' : `저장 실패: ${(e as Error).message}`);
        pending.current--;
        await reload();
        return;
      }
      pending.current--;
    },
    [reload],
  );

  const save = useCallback(
    <C extends CollectionName>(col: C, raw: Item<C>) => {
      const item = ownCopy(col, raw);
      setData((prev) => {
        const list = prev[col] as Item<C>[];
        const idx = list.findIndex((x) => x.id === item.id);
        const next = idx >= 0 ? list.map((x, i) => (i === idx ? item : x)) : [...list, item];
        return { ...prev, [col]: next };
      });
      run(() => backend.upsert(col, item));
      // 담당자 카드: 사람 정보(모든 대시보드 공용)에도
      if (col === 'members' || col === 'tradeMembers') void saveProfileFrom(item as Member, col === 'tradeMembers' ? 'trade' : homeRef.current);
    },
    [run],
  );

  const saveMany = useCallback(
    async <C extends CollectionName>(col: C, rawItems: Item<C>[]) => {
      const items = rawItems.map((x) => ownCopy(col, x));
      setData((prev) => {
        const map = new Map((prev[col] as Item<C>[]).map((x) => [x.id, x]));
        for (const it of items) map.set(it.id, it);
        return { ...prev, [col]: [...map.values()] };
      });
      await run(() => backend.upsertMany(col, items));
    },
    [run],
  );

  const remove = useCallback(
    (col: CollectionName, id: string) => {
      setData((prev) => ({ ...prev, [col]: (prev[col] as { id: string }[]).filter((x) => x.id !== id) }));
      run(() => backend.remove(col, id));
    },
    [run],
  );

  const merged = useMemo<Collections>(
    () => ({ ...data, members: data.members.map((m) => withProfile(m, profiles)), tradeMembers: data.tradeMembers.map((m) => withProfile(m, profiles)) }),
    [data, profiles],
  );
  const value = useMemo<StoreValue>(
    () => ({ data: merged, mode: backend.mode, loading, error, save, saveMany, remove, reload }),
    [merged, loading, error, save, saveMany, remove, reload],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const v = useContext(StoreContext);
  if (!v) throw new Error('StoreProvider missing');
  return v;
}

/** 자주 쓰는 조회 헬퍼 */
export function useLookups() {
  const { data } = useStore();
  return useMemo(() => {
    const members = [...data.members].sort((a, b) => a.order - b.order);
    const companies = [...data.companies].sort((a, b) => a.order - b.order);
    const memberById = new Map(members.map((m) => [m.id, m]));
    const companyById = new Map(companies.map((c) => [c.id, c]));
    // 팀장님·이사님(조 업체가 같이 보이는 화면): 설정에서 '내 담당'으로 체크한 업체만 주간 할일·주문·클레임에
    // 체크한 적이 없으면 직접 등록한 업체만
    const picked = data.config.find((c) => c.id === 'myCompanies')?.companyIds;
    const hasMirror = companies.some((c) => c.team);
    const isMine = (c: { id: string; team?: string }) => (!hasMirror ? true : picked ? picked.includes(c.id) : !c.team);
    const myCompanies = companies.filter(isMine);
    return { members, companies, myCompanies, isMine, hasMirror, memberById, companyById };
  }, [data.members, data.companies, data.config]);
}

/**
 * 다른 조 데이터 읽기 전용 구독 (팀장님·이사님 '조 현황'). 내 저장소와는 따로.
 * 로컬 모드는 그 조의 브라우저 저장 데이터를 읽음
 */
/** 여러 조를 같이 보는 화면: 주문은 최근 것만 (주문일이 이 날 이후) — 30분 넘게 닫았다 열 때마다 옛날 주문까지 전부 다시 읽지 않게
 *  '완료' · '전체' 같은 걸 켜면 recent: false 로 전부 */
export const RECENT_ORDER_DAYS = 183;
const recentSince = () => new Date(Date.now() + 9 * 3600000 - RECENT_ORDER_DAYS * 86400000).toISOString().slice(0, 10);
export function useSpaceData(team: string, cols: CollectionName[], opts: { recent?: boolean } = {}) {
  const recent = !!opts.recent;
  const [data, setData] = useState<Partial<Collections>>({});
  const [error, setError] = useState<string | null>(null);
  // 서버와 아직 못 맞춘 컬렉션 (이 기기에 저장된 것만 보여주는 중 — 다른 사람과 숫자가 다를 수 있음)
  const [cached, setCached] = useState<Record<string, boolean>>({});
  const sig = cols.join(',');
  const lastKey = useRef('');
  useEffect(() => {
    // 최근만 ↔ 전부 바꿀 때는 보던 걸 그대로 두고 (화면 깜빡임 · 탭 초기화 없이) 새 결과로 바꿔치기
    if (lastKey.current !== `${team}|${sig}`) {
      setData({});
      setCached({});
    }
    lastKey.current = `${team}|${sig}`;
    setError(null);
    if (!sig) return; // 불러올 게 없음
    const list = sig.split(',') as CollectionName[];
    if (DATA_MODE === 'local') {
      try {
        const key = team === DEFAULT_TEAM ? 'global-dashboard:v3' : `global-dashboard:v3:t${team}`;
        const all = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<Collections>;
        setData(Object.fromEntries(list.map((c) => [c, all[c] ?? []])));
      } catch {
        setData({});
      }
      return;
    }
    const unsubs = list.map((col) =>
      onSnapshot(
        recent && col === 'orders' ? query(collection(db, physName(col, team)), where('orderDate', '>=', recentSince())) : collection(db, physName(col, team)),
        { includeMetadataChanges: true }, // 읽기는 안 늘어남 — '서버와 맞췄는지' 표시만 같이 받음
        (snap) => {
          setCached((prev) => (prev[col] === snap.metadata.fromCache ? prev : { ...prev, [col]: snap.metadata.fromCache }));
          setData((prev) => (prev[col] && !snap.docChanges().length ? prev : { ...prev, [col]: snap.docs.map((d) => ({ ...d.data(), id: d.id })) }));
        },
        (err) => {
          setError(`${physName(col, team)}: ${err.message}`);
          setData((prev) => ({ ...prev, [col]: [] }));
        },
      ),
    );
    return () => unsubs.forEach((u) => u());
  }, [team, sig, recent]);
  const ready = (sig.split(',') as CollectionName[]).every((c) => data[c] !== undefined);
  const { profiles } = useProfiles();
  const merged = useMemo(() => (data.members ? { ...data, members: (data.members as Member[]).map((m) => withProfile(m, profiles)) } : data), [data, profiles]);
  const stale = Object.values(cached).some(Boolean);
  return { data: merged, ready, error, stale };
}

/**
 * 팀장님·이사님 화면의 조 업체(team 표시가 붙은 것)를 고치면 내 공간에 복사본으로 저장.
 * 조 표시와 매장코드는 빼서 저장 (ERP 새 주문이 개인 대시보드에 겹쳐 들어오지 않게)
 */
function ownCopy<C extends CollectionName>(col: C, item: Item<C>): Item<C> {
  if (col !== 'companies') return item;
  const c = item as Item<'companies'>;
  if (!c.team) return item;
  const { team: _t, storeCodes: _s, ...rest } = c;
  return rest as Item<C>;
}

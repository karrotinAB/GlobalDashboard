// 🏪 오픈주문관리: 새로 여는 매장(지점)마다 한 장 — 항목(매장 초도 · 재고 · 비품 · …)마다 주문을 연결해 둠
//   openStores/{id} = { team, companyId, storeId, storeName, openDate, sections: [{ id, kind, label, orderIds }], createdAt, by }
//   한 주문을 여러 매장에 같이 연결할 수 있음 (매장 3개를 주문 하나로 넣을 때)
import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';

export interface OpenSection {
  id: string;
  kind: string; // store · stock · supply · acrylic · sample · shelf · hook · custom
  label: string;
  orderIds: string[];
  due?: string; // 직접 고친 '까지 주문 필요' 날짜 (YYYY-MM-DD) — 없으면 오픈일 · 리드타임으로 계산
  optional?: boolean; // 지울 수 있는 기본 항목 (블라인드박스 아크릴장 · 샘플)
}
export interface OpenStore {
  id: string;
  team: string;
  companyId: string;
  storeId: string; // 지점 코드 (STORE_ID 6자리) — 직접 넣은 매장이면 비어 있을 수 있음
  storeName: string;
  manual?: boolean; // 임시로 직접 넣은 매장 (ERP 매장과 아직 연결 안 됨) — 연결하면 ERP 코드 · 이름으로 바뀜
  manualName?: string; // 연결 전에 쓰던 이름 (참고)
  openDate?: string;
  leadDays?: number; // 직접 고친 리드타임 (일) — 없으면 ERP LEAD_TIME_DAYS (예측이라 누구나 고칠 수 있음)
  memo?: string;
  sections: OpenSection[];
  createdAt: string;
  by?: string;
}

export const DEFAULT_SECTIONS: Omit<OpenSection, 'id' | 'orderIds'>[] = [
  { kind: 'store', label: '매장 (초도)' },
  { kind: 'stock', label: '재고' },
  { kind: 'supply', label: '비품' },
  { kind: 'acrylic', label: '블라인드박스 아크릴장', optional: true },
  { kind: 'sample', label: '블라인드박스 샘플', optional: true },
  { kind: 'shelf', label: '매대', optional: true },
  { kind: 'hook', label: '고리' },
];
/** 언제까지 주문해야 하나: release date = 오픈일 − 1주 − 리드타임(ERP LEAD_TIME_DAYS)
 *  항목별로 release date 에서 더 뺌 — 고리 1주 · 매대 · 블라인드박스 아크릴장 3주 · 재고 · 비품 · 블라인드박스 샘플 2주 · 그 외(매장 초도 · 직접 넣은 항목) 0 */
export const DUE_WEEKS: Record<string, number> = { hook: 1, shelf: 3, acrylic: 3, stock: 2, supply: 2, sample: 2 };
const addDaysIso = (iso: string, n: number) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const releaseDate = (openDate?: string, lead?: number) => (openDate && lead !== undefined ? addDaysIso(openDate, -7 - lead) : undefined);
export const orderDueOf = (kind: string, openDate?: string, lead?: number) => {
  const r = releaseDate(openDate, lead);
  return r ? addDaysIso(r, -7 * (DUE_WEEKS[kind] ?? 0)) : undefined;
};
/** 지울 수 있는 항목 (이미 만든 매장도 같이) */
export const OPTIONAL_KINDS = ['acrylic', 'sample', 'shelf', 'custom'];
export type SectionTpl = { kind: string; label: string; optional?: boolean };
type WithTpl = { openSections?: SectionTpl[] } | undefined;
/** 업체별 항목 설정 (없으면 기본) */
export const templateOf = (c: WithTpl): SectionTpl[] => (c?.openSections?.length ? c.openSections : DEFAULT_SECTIONS);
export const newSections = (tpl: SectionTpl[] = DEFAULT_SECTIONS): OpenSection[] =>
  tpl.map((s, i) => ({ kind: s.kind, label: s.label, ...(s.optional ? { optional: true } : {}), id: `${s.kind}-${i}`, orderIds: [] }));
/** 이 항목을 지울 수 있나: 직접 넣은 항목은 늘 · 업체 항목 설정이 있으면 그 설정대로 (설정에 없는 항목은 지울 수 있음) · 없으면 예전 기준 */
export const canRemoveSec = (sec: OpenSection, c: WithTpl) => {
  if (sec.kind === 'custom') return true;
  if (c?.openSections?.length) {
    const t = c.openSections.find((x) => x.kind === sec.kind);
    return t ? !!t.optional : true;
  }
  return !!sec.optional || OPTIONAL_KINDS.includes(sec.kind);
};

const LS = 'gd:openStores';
const readLocal = (): OpenStore[] => {
  try {
    return JSON.parse(localStorage.getItem(LS) ?? '[]') as OpenStore[];
  } catch {
    return [];
  }
};
const writeLocal = (l: OpenStore[]) => {
  localStorage.setItem(LS, JSON.stringify(l));
  window.dispatchEvent(new Event('gd-openstores'));
};

/** 이 조의 오픈 매장 + 다른 조가 공유한 업체의 오픈 매장 (업체 공유 기간 안) */
export function useOpenStores(team: string, shared: { fromTeam: string; companyId: string }[] = []): OpenStore[] | null {
  const [list, setList] = useState<OpenStore[] | null>(null);
  const sig = shared.map((s) => `${s.fromTeam}|${s.companyId}`).sort().join(',');
  useEffect(() => {
    if (DATA_MODE === 'local') {
      const load = () => setList(readLocal().filter((x) => x.team === team));
      load();
      window.addEventListener('gd-openstores', load);
      return () => window.removeEventListener('gd-openstores', load);
    }
    const parts = new Map<string, OpenStore[]>();
    const emit = () => setList([...parts.values()].flat());
    const qs = [
      { key: 'own', q: query(collection(db, 'openStores'), where('team', '==', team)) },
      ...(sig ? sig.split(',') : []).map((x) => {
        const [from, cid] = x.split('|');
        return { key: x, q: query(collection(db, 'openStores'), where('team', '==', from), where('companyId', '==', cid)) };
      }),
    ];
    const unsubs = qs.map(({ key, q }) =>
      onSnapshot(
        q,
        (snap) => {
          parts.set(key, snap.docs.map((d) => ({ ...(d.data() as Omit<OpenStore, 'id'>), id: d.id })));
          emit();
        },
        () => {
          parts.set(key, []);
          emit();
        },
      ),
    );
    return () => unsubs.forEach((u) => u());
  }, [team, sig]);
  return list ? [...list].sort((a, b) => (b.openDate ?? b.createdAt).localeCompare(a.openDate ?? a.createdAt)) : null;
}

export async function saveOpenStore(s: OpenStore) {
  const clean = JSON.parse(JSON.stringify(s)) as OpenStore;
  if (DATA_MODE === 'local') return writeLocal([...readLocal().filter((x) => x.id !== s.id), clean]);
  const { id, ...rest } = clean;
  await setDoc(doc(db, 'openStores', id), rest);
}
export async function deleteOpenStore(id: string) {
  if (DATA_MODE === 'local') return writeLocal(readLocal().filter((x) => x.id !== id));
  await deleteDoc(doc(db, 'openStores', id));
}

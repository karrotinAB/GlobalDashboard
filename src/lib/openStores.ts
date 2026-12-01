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
  optional?: boolean; // 지울 수 있는 기본 항목 (블라인드박스 아크릴장 · 샘플)
}
export interface OpenStore {
  id: string;
  team: string;
  companyId: string;
  storeId: string; // 지점 코드 (STORE_ID 6자리) — 직접 넣은 매장이면 비어 있을 수 있음
  storeName: string;
  openDate?: string;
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
/** 지울 수 있는 항목 (이미 만든 매장도 같이) */
export const OPTIONAL_KINDS = ['acrylic', 'sample', 'shelf', 'custom'];
export const newSections = (): OpenSection[] => DEFAULT_SECTIONS.map((s, i) => ({ ...s, id: `${s.kind}-${i}`, orderIds: [] }));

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

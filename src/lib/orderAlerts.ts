// 📦 ERP 새 주문 알림 (서버가 orderAlerts 에 남김) — 왼쪽 아래 🔔: 내 조 (무역사무는 모든 조) · 7일
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';

export type OrderAlert = { id: string; team: string; orderId: string; co: string; store: string; orderDate: string; k: number | null; f: number | null; cur: string; at: number };
const KEEP_DAYS = 7;
const SEEN = 'gd:ordAlertSeen';

export function useOrderAlerts(teams: string[], on: boolean): OrderAlert[] {
  const [rows, setRows] = useState<OrderAlert[]>([]);
  const sig = teams.join(',');
  useEffect(() => {
    if (!on || !sig || DATA_MODE === 'local') return setRows([]);
    const since = Date.now() - KEEP_DAYS * 86400000;
    const list = sig.split(',');
    return onSnapshot(
      query(collection(db, 'orderAlerts'), where('at', '>=', since)),
      (snap) => setRows(snap.docs.map((d) => ({ ...(d.data() as Omit<OrderAlert, 'id'>), id: d.id })).filter((x) => list.includes(String(x.team))).sort((a, b) => b.at - a.at)),
      () => setRows([]),
    );
  }, [sig, on]);
  return rows;
}

export const readOrderSeen = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SEEN) || '[]');
  } catch {
    return [];
  }
};
export const writeOrderSeen = (ids: string[]) => {
  try {
    localStorage.setItem(SEEN, JSON.stringify(ids.slice(-300)));
  } catch {
    /* 저장 못 해도 이번 화면에서는 숨김 */
  }
};

const SYM: Record<string, string> = { USD: '$', EUR: '€', JPY: '¥', GBP: '£', CNY: 'CN¥' };
export const orderAlertAmt = (a: OrderAlert) =>
  [a.f && a.cur !== 'KRW' ? `${SYM[a.cur] ?? `${a.cur} `}${a.f.toLocaleString('en-US', { maximumFractionDigits: 2 })}` : '', a.k ? `₩${Math.round(a.k).toLocaleString('en-US')}` : ''].filter(Boolean).join(' · ') || '금액 아직 없음';

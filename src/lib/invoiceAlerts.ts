/**
 * 🧾 인보이스 완료 알림 (실험 · 관리자만 보임)
 * 무역사무가 '지금 할일 › 인보이스 제작'에서 완료를 누르면 그 주문이 있는 조로 알림이 감
 * → 그 조 홈 맨 위 줄 + 팝업. 확정 전까지는 관리자에게만 보여요 (INVOICE_ALERT_ALL 을 true 로 바꾸면 모두).
 */
import { useEffect, useState } from 'react';
import { addDoc, collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';

/** 확정되면 true → 조원 모두에게 보임 */
export const INVOICE_ALERT_ALL = false;
export const canSeeInvoiceAlerts = (a: { role: string | null; realRole?: string | null; auditor?: boolean }) =>
  INVOICE_ALERT_ALL || a.role === null || ((a.realRole ?? a.role) === 'admin' && !a.auditor);

export type InvoiceAlert = {
  id: string;
  team: string; // 주문이 있는 조
  name: string; // 묶음 이름 (또는 주문 이름)
  invoiceNo?: string;
  orders: { id: string; name: string }[];
  by: string; // 누른 사람
  at: number; // ms
  test?: boolean; // 관리자 시험 알림
};

const KEEP_DAYS = 7;
const LOCAL_KEY = 'gd:invoiceAlerts';
const SEEN_KEY = 'gd:invoiceAlertSeen'; // 홈 줄에서 '확인' 누른 것
const POP_KEY = 'gd:invoiceAlertPopped'; // 팝업 한 번 띄운 것

const readSet = (k: string): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(k) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
};
const addTo = (k: string, ids: string[]) => {
  try {
    const s = readSet(k);
    ids.forEach((i) => s.add(i));
    localStorage.setItem(k, JSON.stringify([...s].slice(-300)));
    window.dispatchEvent(new Event('gd:invoiceAlerts'));
  } catch {
    /* 무시 */
  }
};
export const isSeen = (id: string) => readSet(SEEN_KEY).has(id);
export const markSeen = (ids: string[]) => addTo(SEEN_KEY, ids);
export const isPopped = (id: string) => readSet(POP_KEY).has(id);
export const markPopped = (ids: string[]) => addTo(POP_KEY, ids);

/** 알림 보내기 — 실패해도 인보이스 저장은 그대로 (규칙 배포 전이면 조용히 넘어감) */
export async function sendInvoiceAlert(a: Omit<InvoiceAlert, 'id' | 'at'>): Promise<boolean> {
  const row = { ...a, at: Date.now() };
  if (!row.invoiceNo) delete row.invoiceNo;
  if (!row.test) delete row.test;
  try {
    if (DATA_MODE === 'local') {
      const all = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]') as InvoiceAlert[];
      all.push({ ...row, id: `l${row.at}${Math.random().toString(36).slice(2, 6)}` });
      localStorage.setItem(LOCAL_KEY, JSON.stringify(all.slice(-100)));
      window.dispatchEvent(new Event('gd:invoiceAlerts'));
      return true;
    }
    await addDoc(collection(db, 'invoiceAlerts'), row);
    return true;
  } catch (e) {
    console.warn('인보이스 알림 못 보냄 (deploy.bat 전이면 규칙이 없어서)', e);
    return false;
  }
}

/** 이 조로 온 최근 7일 알림 (실시간) */
export function useInvoiceAlerts(team: string | undefined, on: boolean): InvoiceAlert[] {
  const [rows, setRows] = useState<InvoiceAlert[]>([]);
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    window.addEventListener('gd:invoiceAlerts', f);
    return () => window.removeEventListener('gd:invoiceAlerts', f);
  }, []);
  useEffect(() => {
    if (!on || !team) return setRows([]);
    const since = Date.now() - KEEP_DAYS * 86400000;
    if (DATA_MODE === 'local') {
      const load = () => {
        try {
          const all = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]') as InvoiceAlert[];
          setRows(all.filter((x) => x.team === team && x.at >= since).sort((x, y) => y.at - x.at));
        } catch {
          setRows([]);
        }
      };
      load();
      window.addEventListener('gd:invoiceAlerts', load);
      return () => window.removeEventListener('gd:invoiceAlerts', load);
    }
    // 시간 하나로만 거름 (색인 없이) · 조는 화면에서
    return onSnapshot(
      query(collection(db, 'invoiceAlerts'), where('at', '>=', since)),
      (snap) => setRows(snap.docs.map((d) => ({ ...(d.data() as Omit<InvoiceAlert, 'id'>), id: d.id })).filter((x) => x.team === team).sort((x, y) => y.at - x.at)),
      () => setRows([]),
    );
  }, [team, on]);
  return rows;
}

export const alertTime = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

// 업체 공유: 우리 조 업체를 다른 조와 기간을 정해 공유 → 그 기간 동안 그 조 화면에도 그 업체의 주간 할일 · 주문 · 클레임 · 출고가 보이고 같이 고침
//   companyShares/{원래조}_{업체id}_{받는조} = { fromTeam, toTeam, companyId, companyName, from, to (YYYY-MM-DD), startAt, endAt (Timestamp), by, at }
//   데이터는 원래 조에 그대로 · 받는 조는 그 업체 것만 같이 읽고 씀 (보안 규칙이 기간 · 업체를 확인)
import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';

export interface CompanyShare {
  id: string;
  fromTeam: string;
  toTeam: string;
  companyId: string;
  companyName?: string;
  from: string;
  to: string;
  by?: string;
  at?: string;
  accepted?: boolean; // 받는 조가 '승인' 해야 시작 (false = 승인 대기 · 없으면 예전 것이라 승인된 걸로)
  acceptedBy?: string;
  acceptedAt?: string;
}
export const shareId = (fromTeam: string, companyId: string, toTeam: string) => `${fromTeam}_${companyId}_${toTeam}`;
const pad = (n: number) => String(n).padStart(2, '0');
export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
/** 오늘 공유 중인가 (승인됨 · from ~ to, 끝 날 포함) */
export const isActive = (s: { from: string; to: string; accepted?: boolean }, day = todayStr()) => s.accepted !== false && s.from <= day && day <= s.to;
/** 받는 조 승인 대기 (끝 날이 아직 안 지남) */
export const isPending = (s: { to: string; accepted?: boolean }, day = todayStr()) => s.accepted === false && day <= s.to;

export function useCompanyShares(): CompanyShare[] {
  const [list, setList] = useState<CompanyShare[]>([]);
  useEffect(() => {
    if (DATA_MODE === 'local') return;
    return onSnapshot(
      collection(db, 'companyShares'),
      (snap) => setList(snap.docs.map((d) => ({ ...(d.data() as Omit<CompanyShare, 'id'>), id: d.id }))),
      () => setList([]),
    );
  }, []);
  return list;
}

export async function saveShare(s: Omit<CompanyShare, 'id'>) {
  const id = shareId(s.fromTeam, s.companyId, s.toTeam);
  // 규칙은 서버 시간으로 기간을 봄: 시작일 0시 ~ 끝 날 다음 날 0시 (한국 시간)
  const startAt = Timestamp.fromDate(new Date(`${s.from}T00:00:00+09:00`));
  const endAt = Timestamp.fromDate(new Date(new Date(`${s.to}T00:00:00+09:00`).getTime() + 86400000));
  // 새로 공유하면 받는 조가 승인할 때까지 대기
  await setDoc(doc(db, 'companyShares', id), { ...JSON.parse(JSON.stringify(s)), accepted: false, startAt, endAt });
}
/** 받는 조: 승인 */
export async function acceptShare(id: string, by?: string) {
  await updateDoc(doc(db, 'companyShares', id), { accepted: true, acceptedBy: by ?? '', acceptedAt: new Date().toISOString() });
}
/** 연장: 끝 날만 바꿈 (원래 조 · 받은 조 둘 다 할 수 있음) */
export async function extendShare(id: string, to: string) {
  const endAt = Timestamp.fromDate(new Date(new Date(`${to}T00:00:00+09:00`).getTime() + 86400000));
  await updateDoc(doc(db, 'companyShares', id), { to, endAt });
}
/** 끝 날까지 남은 날 (오늘이 끝 날이면 0) */
export const daysLeft = (s: { to: string }, day = todayStr()) => Math.round((Date.parse(`${s.to}T00:00:00`) - Date.parse(`${day}T00:00:00`)) / 86400000);
export async function deleteShare(id: string) {
  await deleteDoc(doc(db, 'companyShares', id));
}

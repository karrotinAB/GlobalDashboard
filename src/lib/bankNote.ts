// 🏦 Bank Note (COMMERCIAL INVOICE): 이번 출고 금액 − 연결한 클레임 = 입금 받을 금액
//   민감한 내용 (보내는 회사 주소 · 대표 이름 · 은행 계좌, 업체별 받는 사람 주소) 은 GitHub(공개 코드)에 넣지 않고 Firestore 에만
//     bankNotes/sender            = { head, signName, signTitle, signCompany, bank }   (모든 조가 같이 씀)
//     bankNotes/to_{조}_{업체id}  = { to, prefix }                                       (업체마다 기억 → 다음에 자동)
//   출고 한 건의 인보이스 번호 · 날짜 · 클레임 줄 이름은 출고 정보 (ship.bankNote) 에 저장
import { useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';

export interface BankSender {
  head?: string; // 왼쪽 위 회사 이름 · 주소 · 연락처 (여러 줄)
  signName?: string; // 서명 아래 이름
  signTitle?: string; // 직함
  signCompany?: string; // 회사 이름
  bank?: string; // Beneficiary Info (여러 줄)
}
export interface BankTo {
  to?: string; // 받는 사람 (업체 이름 · 담당자 · 주소, 여러 줄)
  prefix?: string; // 인보이스 번호 앞부분 (예: CSK)
}

const LS = 'gd:bankNotes';
const readLs = (): Record<string, unknown> => {
  try {
    return JSON.parse(localStorage.getItem(LS) ?? '{}') as Record<string, unknown>;
  } catch {
    return {};
  }
};
function useDocData<T>(id: string | null): [T | undefined, boolean] {
  const [v, setV] = useState<T | undefined>();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(false);
    if (!id) return;
    if (DATA_MODE === 'local') {
      setV(readLs()[id] as T | undefined);
      setReady(true);
      return;
    }
    return onSnapshot(
      doc(db, 'bankNotes', id),
      (d) => {
        setV(d.exists() ? (d.data() as T) : undefined);
        setReady(true);
      },
      () => setReady(true),
    );
  }, [id]);
  return [v, ready];
}
export const useBankSender = () => useDocData<BankSender>('sender');
export const toId = (team: string | undefined, companyId: string | null) => (companyId ? `to_${team ?? 'x'}_${companyId}` : null);
export const useBankTo = (team: string | undefined, companyId: string | null) => useDocData<BankTo>(toId(team, companyId));

export async function saveBankDoc(id: string, data: BankSender | BankTo) {
  const clean = JSON.parse(JSON.stringify({ ...data, at: new Date().toISOString() })) as Record<string, unknown>;
  if (DATA_MODE === 'local') {
    localStorage.setItem(LS, JSON.stringify({ ...readLs(), [id]: clean }));
    return;
  }
  await setDoc(doc(db, 'bankNotes', id), clean);
}

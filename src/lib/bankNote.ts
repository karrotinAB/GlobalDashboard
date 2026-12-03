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
  company?: string; // 왼쪽 위 회사 이름
  logo?: string; // 로고 그림 (작게 줄인 PNG data URL)
  sign?: string; // 서명 · 명판 그림 (작게 줄인 PNG data URL)
  head?: string; // 오른쪽 위 주소 · 연락처 (여러 줄)
  signName?: string; // 서명 아래 이름
  signTitle?: string; // 직함
  signCompany?: string; // 회사 이름
  bank?: string; // (예전) Beneficiary Info 하나 — banks 가 없을 때만 씀
  banks?: BankAccount[]; // 받는 통장 여러 개 (외화용 · 원화용 …)
  defForeign?: string; // 수출 외화 거래 기본 통장 id
  defKRW?: string; // 국내 원화 거래 기본 통장 id
}
export interface BankAccount {
  id: string;
  name: string; // 설정에서 보이는 이름 (예: 신한 외화)
  text: string; // Beneficiary Info 내용 (여러 줄)
}
/** 통장 목록 (예전 bank 글 하나만 있으면 그걸 외화 기본으로) */
export function banksOf(s: BankSender): { banks: BankAccount[]; defForeign?: string; defKRW?: string } {
  if (s.banks?.length) return { banks: s.banks, defForeign: s.defForeign, defKRW: s.defKRW };
  if (s.bank) return { banks: [{ id: 'b1', name: '외화 통장', text: s.bank }], defForeign: 'b1' };
  return { banks: [] };
}
/** 이 거래에 쓸 기본 통장: 원화 거래면 원화 기본, 아니면 외화 기본 (없으면 첫 번째) */
export function defaultBank(s: BankSender, cur: string): BankAccount | undefined {
  const { banks, defForeign, defKRW } = banksOf(s);
  const want = cur === 'KRW' ? defKRW : defForeign;
  return banks.find((b) => b.id === want) ?? banks[0];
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

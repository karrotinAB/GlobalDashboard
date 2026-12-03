// 🏦 Bank Note (COMMERCIAL INVOICE): 출고 상세에서 — 이번 출고 인보이스 금액 − 연결한 클레임 = TOTAL
//   보내 준 FCL INVOICE 모양: 왼쪽 위 회사 · COMMERCIAL INVOICE · DATE · To · INVOICE NUMBER | AMOUNT 표 · 서명 · Beneficiary Info
//   글자는 화면에서 바로 고치고 💾 저장 → 업체별 To · 인보이스 앞부분은 다음에 자동 · 회사/은행 정보는 모든 조가 같이 (Firestore 에만 저장)
import { useEffect, useState } from 'react';
import { Modal } from './ui';
import { printSheet } from '../pages/Petty';
import { saveBankDoc, toId, useBankSender, useBankTo, type BankSender, type BankTo } from '../lib/bankNote';

export interface BankNoteShip {
  date?: string; // YYYY-MM-DD
  invoiceNo?: string;
  labels?: Record<string, string>; // 클레임 id → 줄 이름 (예: Shortage (CSK.260701_03))
}
export interface BankClaim {
  id: string;
  label: string; // 기본 줄 이름
  amount: number;
  sameCur: boolean; // 출고와 같은 통화 (다르면 빼지 않음)
}

const today = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const dot = (s?: string) => (s ? s.slice(0, 10).replace(/-/g, '.') : '');
const money = (cur: string, n: number) => `${cur} ${n.toLocaleString('en-US', { minimumFractionDigits: cur === 'KRW' ? 0 : 2, maximumFractionDigits: cur === 'KRW' ? 0 : 2 })}`;
const r2 = (n: number) => Math.round(n * 100) / 100;

export default function BankNoteModal({
  team,
  companyId,
  companyName,
  cur,
  amount,
  shipDay,
  claims,
  saved,
  readOnly,
  onSave,
  onClose,
}: {
  team?: string;
  companyId: string | null;
  companyName: string;
  cur: string;
  amount: number; // 이번 출고 금액 (패킹 승인)
  shipDay?: string; // 인보이스 번호 기본값에 쓰는 날짜 (ETD 등)
  claims: BankClaim[];
  saved?: BankNoteShip;
  readOnly?: boolean;
  onSave: (b: BankNoteShip) => void;
  onClose: () => void;
}) {
  const [sender, senderReady] = useBankSender();
  const [to0, toReady] = useBankTo(team, companyId);
  const [s, setS] = useState<BankSender>({});
  const [t, setT] = useState<BankTo>({});
  useEffect(() => {
    if (senderReady) setS(sender ?? {});
  }, [senderReady, sender]);
  useEffect(() => {
    if (toReady) setT(to0 ?? { to: companyName });
  }, [toReady, to0, companyName]);
  const yymmdd = (shipDay || today()).replace(/-/g, '').slice(2, 8);
  const [b, setB] = useState<BankNoteShip>(() => ({ date: saved?.date ?? today(), invoiceNo: saved?.invoiceNo, labels: saved?.labels ?? {} }));
  const invoiceNo = b.invoiceNo ?? (t.prefix ? `${t.prefix}.${yymmdd}` : '');
  const minus = claims.filter((c) => c.sameCur);
  const total = r2(amount - minus.reduce((a, c) => a + c.amount, 0));
  const [msg, setMsg] = useState('');
  const save = async () => {
    try {
      onSave({ date: b.date, invoiceNo: invoiceNo || undefined, labels: b.labels });
      const id = toId(team, companyId);
      await Promise.all([saveBankDoc('sender', s), ...(id ? [saveBankDoc(id, t)] : [])]);
      setMsg('저장했어요 ✓');
    } catch (e) {
      setMsg(`저장 못 했어요: ${(e as Error).message} (deploy.bat 을 돌렸는지 확인)`);
    }
  };
  const ro = !!readOnly;
  const area = (v: string | undefined, set: (v: string) => void, ph: string, rows = 3) => <textarea className="ps-in bn-area" readOnly={ro} rows={Math.max(rows, (v ?? '').split('\n').length)} placeholder={ph} value={v ?? ''} onChange={(e) => set(e.target.value)} />;
  return (
    <Modal title="🏦 Bank Note" onClose={onClose} wide>
      <div className="bn-bar no-print">
        <span className="muted small">회색 칸은 눌러서 바로 고쳐요. 💾 저장하면 이 업체 To · 인보이스 앞부분은 다음에 자동으로 채워져요. (회사 · 은행 정보는 모든 조가 같이 써요)</span>
        <span className="btn-row">
          {msg && <span className="small ok">{msg}</span>}
          {!ro && (
            <button className="primary" onClick={() => void save()}>
              💾 저장
            </button>
          )}
          <button onClick={() => printSheet('bn-sheet')}>🖨 프린트 / PDF</button>
        </span>
      </div>
      <div className="bn-wrap">
        <div className="ps-page bn-page" id="bn-sheet">
          <div className="bn-head">{area(s.head, (v) => setS({ ...s, head: v }), '회사 이름\n주소\nTel:\ne-mail:', 5)}</div>
          <div className="bn-title">COMMERCIAL INVOICE</div>
          <div className="bn-date">
            DATE: <input className="ps-in bn-in" readOnly={ro} value={dot(b.date)} onChange={(e) => setB({ ...b, date: e.target.value.replace(/\./g, '-') })} />
          </div>
          <div className="bn-to">
            <span className="bn-to-l">To:</span>
            {area(t.to, (v) => setT({ ...t, to: v }), '업체 이름\n담당자\n주소', 3)}
          </div>
          <table className="bn-table">
            <thead>
              <tr>
                <th>INVOICE NUMBER</th>
                <th>AMOUNT</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <input className="ps-in bn-in c" readOnly={ro} value={invoiceNo} placeholder="인보이스 번호" onChange={(e) => setB({ ...b, invoiceNo: e.target.value })} />
                  {!ro && (
                    <span className="bn-prefix no-print">
                      앞부분{' '}
                      <input
                        value={t.prefix ?? ''}
                        placeholder="CSK"
                        onChange={(e) => {
                          setT({ ...t, prefix: e.target.value.trim() });
                          if (!b.invoiceNo || b.invoiceNo === invoiceNo) setB({ ...b, invoiceNo: undefined });
                        }}
                      />
                      .{yymmdd}
                    </span>
                  )}
                </td>
                <td className="c">{money(cur, amount)}</td>
              </tr>
              {claims.map((c) => (
                <tr key={c.id} className={c.sameCur ? '' : 'bn-off'}>
                  <td>
                    <input className="ps-in bn-in c" readOnly={ro} value={b.labels?.[c.id] ?? c.label} onChange={(e) => setB({ ...b, labels: { ...b.labels, [c.id]: e.target.value } })} />
                  </td>
                  <td className="c">
                    {money(cur, c.amount)}
                    {!c.sameCur && <span className="no-print small warn"> (통화가 달라 안 뺌)</span>}
                  </td>
                </tr>
              ))}
              <tr className="bn-total">
                <td className="c">TOTAL</td>
                <td className="c">{money(cur, total)}</td>
              </tr>
            </tbody>
          </table>
          <div className="bn-sign">
            <div className="bn-sign-space">
              <span>(서명)</span>
              <span>(명판)</span>
            </div>
            <input className="ps-in bn-in" readOnly={ro} value={s.signName ?? ''} placeholder="대표 이름" onChange={(e) => setS({ ...s, signName: e.target.value })} />
            <input className="ps-in bn-in" readOnly={ro} value={s.signTitle ?? ''} placeholder="직함 (President)" onChange={(e) => setS({ ...s, signTitle: e.target.value })} />
            <input className="ps-in bn-in" readOnly={ro} value={s.signCompany ?? ''} placeholder="회사 이름" onChange={(e) => setS({ ...s, signCompany: e.target.value })} />
          </div>
          <div className="bn-bank">
            <b>Beneficiary Info.</b>
            {area(s.bank, (v) => setS({ ...s, bank: v }), 'Bank name:\nBank Branch:\nAccount name:\nBeneficiary Address:\nAccount no:\nSwift code:', 6)}
          </div>
        </div>
      </div>
    </Modal>
  );
}

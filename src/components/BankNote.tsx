// 🏦 Bank Note (COMMERCIAL INVOICE): 출고 상세에서 — 이번 출고 인보이스 금액 − 연결한 클레임 = TOTAL
//   보내 준 FCL INVOICE 모양: 왼쪽 위 회사 · COMMERCIAL INVOICE · DATE · To · INVOICE NUMBER | AMOUNT 표 · 서명 · Beneficiary Info
//   글자는 화면에서 바로 고치고 💾 저장 → 업체별 To · 인보이스 앞부분은 다음에 자동 · 회사/은행 정보는 모든 조가 같이 (Firestore 에만 저장)
import { useEffect, useState } from 'react';
import { Modal } from './ui';
import { printSheet } from '../pages/Petty';
import { banksOf, defaultBank, saveBankDoc, toId, useBankSender, useBankTo, type BankAccount, type BankSender, type BankTo } from '../lib/bankNote';

export interface BankNoteShip {
  date?: string; // YYYY-MM-DD
  invoiceNo?: string;
  labels?: Record<string, string>; // 클레임 id → 줄 이름 (예: Shortage (CSK.260701_03))
  bankId?: string; // 이 Bank Note 에 쓴 통장 (없으면 통화에 맞는 기본 통장)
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
  loadedInvoice,
  claims,
  saved,
  readOnly,
  onSave,
  onDelete,
  onClose,
}: {
  team?: string;
  companyId: string | null;
  companyName: string;
  cur: string;
  amount: number; // 이번 출고 금액 (패킹 승인)
  loadedInvoice?: string; // 주문 관리에서 적은 인보이스 번호 (묶음 · 주문)
  claims: BankClaim[];
  saved?: BankNoteShip;
  readOnly?: boolean;
  onSave: (b: BankNoteShip) => void;
  onDelete?: () => void; // 이 출고의 Bank Note 지우기 (회사 · 통장 · 업체 To 는 그대로)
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
  const [b, setB] = useState<BankNoteShip>(() => ({ date: saved?.date ?? today(), invoiceNo: saved?.invoiceNo, labels: saved?.labels ?? {}, bankId: saved?.bankId }));
  // 🏦 받는 통장: 통화에 맞는 기본 (외화 / 원화) · ⚙ 에서 고치기 · 추가 · 이번 것만 다른 통장 고르기
  const bk = banksOf(s);
  const bank: BankAccount | undefined = bk.banks.find((x) => x.id === b.bankId) ?? defaultBank(s, cur);
  const [bankSet, setBankSet] = useState(false);
  const setBanks = (banks: BankAccount[], extra: Partial<BankSender> = {}) => setS({ ...s, bank: undefined, banks, defForeign: bk.defForeign, defKRW: bk.defKRW, ...extra });
  const setBankText = (text: string) => {
    if (bank) setBanks(bk.banks.map((x) => (x.id === bank.id ? { ...x, text } : x)));
    else {
      const id = `b${Date.now().toString(36)}`;
      setBanks([{ id, name: cur === 'KRW' ? '원화 통장' : '외화 통장', text }], cur === 'KRW' ? { defKRW: id } : { defForeign: id });
    }
  };
  const invoiceNo = b.invoiceNo ?? loadedInvoice ?? '';
  const minus = claims.filter((c) => c.sameCur);
  const total = r2(amount - minus.reduce((a, c) => a + c.amount, 0));
  const [msg, setMsg] = useState('');
  const save = async () => {
    try {
      onSave({ date: b.date, invoiceNo: invoiceNo || undefined, labels: b.labels, bankId: b.bankId });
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
        <span className="muted small">회색 칸은 눌러서 바로 고쳐요. 💾 저장하면 이 업체 To 는 다음에 자동으로 채워져요. 인보이스 번호는 주문 관리에서 불러와요. (회사 · 은행 정보는 모든 조가 같이 써요)</span>
        <span className="btn-row">
          {msg && <span className="small ok">{msg}</span>}
          {!ro && (
            <button className="primary" onClick={() => void save()}>
              💾 저장
            </button>
          )}
          <button onClick={() => printSheet('bn-sheet')}>🖨 프린트 / PDF</button>
          {!ro && saved && onDelete && (
            <button
              className="danger"
              onClick={() => {
                if (confirm('이 출고의 Bank Note 를 지울까요?\n(인보이스 번호 · 날짜 · 클레임 줄 이름이 지워져요. 회사 · 통장 정보, 업체 To, 주문 관리의 인보이스 번호는 그대로예요)')) onDelete();
              }}
            >
              🗑 삭제
            </button>
          )}
        </span>
      </div>
      <div className="bn-wrap">
        <div className="ps-page bn-page" id="bn-sheet">
          {/* 머리: 왼쪽 회사 이름 · 오른쪽 주소 · 연락처 → 아래 줄 */}
          <div className="bn-top">
            <div className="bn-top-l">
              <ImgSlot src={s.logo} ro={ro} label="로고 이미지" h={52} onChange={(v) => setS({ ...s, logo: v })} />
              <input className="ps-in bn-in bn-coname" readOnly={ro} value={s.company ?? ''} placeholder="회사 이름 (예: Artbox Co., Ltd.)" onChange={(e) => setS({ ...s, company: e.target.value })} />
            </div>
            <div className="bn-top-r">{area(s.head, (v) => setS({ ...s, head: v }), '주소\n주소\nTel:\ne-mail:', 4)}</div>
          </div>
          <div className="bn-title">COMMERCIAL INVOICE</div>
          <div className="bn-date">
            DATE: <input className="ps-in bn-in" readOnly={ro} value={dot(b.date)} onChange={(e) => setB({ ...b, date: e.target.value.replace(/\./g, '-') })} />
          </div>
          {/* To: 첫 줄 = 업체 이름 (굵게) · 아래 = 주소 */}
          <div className="bn-to">
            <div className="bn-to-name">
              To:{' '}
              <input className="ps-in bn-in" readOnly={ro} value={(t.to ?? '').split('\n')[0]} placeholder="업체 이름" onChange={(e) => setT({ ...t, to: [e.target.value, ...(t.to ?? '').split('\n').slice(1)].join('\n') })} />
            </div>
            {area((t.to ?? '').split('\n').slice(1).join('\n'), (v) => setT({ ...t, to: [(t.to ?? '').split('\n')[0], v].join('\n') }), '주소', 2)}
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
                      {loadedInvoice ? (
                        b.invoiceNo !== undefined && b.invoiceNo !== loadedInvoice ? (
                          <button className="link small" onClick={() => setB({ ...b, invoiceNo: undefined })}>
                            ↻ 주문 관리 번호 불러오기 ({loadedInvoice})
                          </button>
                        ) : (
                          '주문 관리 번호 (없으면 업체 약자.매장 약자.주문일 규칙대로) · 고쳐도 돼요'
                        )
                      ) : (
                        '설정 › 매장 설정에 업체 약자를 넣으면 규칙대로 자동으로 들어와요 (주문 관리에서 적은 번호가 먼저)'
                      )}
                    </span>
                  )}
                </td>
                <td className="c">{money(cur, amount)}</td>
              </tr>
              {claims.map((c) => (
                <tr key={c.id} className={c.sameCur ? '' : 'bn-off'}>
                  <td>
                    <input className="ps-in bn-in c" readOnly={ro} value={b.labels?.[c.id] ?? c.label} onChange={(e) => setB({ ...b, labels: { ...b.labels, [c.id]: e.target.value } })} />
                    {!ro && b.labels?.[c.id] !== undefined && b.labels[c.id] !== c.label && (
                      <span className="bn-prefix no-print">
                        <button
                          className="link small"
                          onClick={() => {
                            const { [c.id]: _x, ...rest } = b.labels ?? {};
                            void _x;
                            setB({ ...b, labels: rest });
                          }}
                        >
                          ↻ 인보이스 번호로 ({c.label})
                        </button>
                      </span>
                    )}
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
            <ImgSlot src={s.sign} ro={ro} label="서명 · 명판 이미지" h={76} onChange={(v) => setS({ ...s, sign: v })} />
            <input className="ps-in bn-in" readOnly={ro} value={s.signName ?? ''} placeholder="대표 이름" onChange={(e) => setS({ ...s, signName: e.target.value })} />
            <input className="ps-in bn-in" readOnly={ro} value={s.signTitle ?? ''} placeholder="직함 (President)" onChange={(e) => setS({ ...s, signTitle: e.target.value })} />
            <input className="ps-in bn-in" readOnly={ro} value={s.signCompany ?? ''} placeholder="회사 이름" onChange={(e) => setS({ ...s, signCompany: e.target.value })} />
          </div>
          <hr className="bn-line" />
          <div className="bn-bank">
            <div className="bn-bank-h">
              <b>Beneficiary Info.</b>
              {!ro && (
                <span className="no-print bn-bank-pick">
                  {bk.banks.length > 1 && (
                    <select value={bank?.id ?? ''} onChange={(e) => setB({ ...b, bankId: e.target.value })} title="이 Bank Note 에 쓸 통장">
                      {bk.banks.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                          {x.id === bk.defForeign ? ' · 외화 기본' : ''}
                          {x.id === bk.defKRW ? ' · 원화 기본' : ''}
                        </option>
                      ))}
                    </select>
                  )}
                  <button className="link small" onClick={() => setBankSet(!bankSet)}>
                    ⚙ 통장 설정
                  </button>
                </span>
              )}
            </div>
            {area(bank?.text, setBankText, 'Bank name:\nBank Branch:\nAccount name:\nBeneficiary Address:\nAccount no:\nSwift code:', 6)}
            {bankSet && !ro && (
              <div className="bn-bankset no-print">
                <p className="muted small">통장마다 이름 · 내용을 적고, 수출 외화 거래 / 국내 원화 거래에 기본으로 쓸 통장을 골라요. 이 거래는 <b>{cur === 'KRW' ? '원화' : '외화'}</b> 라서 {cur === 'KRW' ? '원화' : '외화'} 기본 통장이 먼저 들어가요. 💾 저장해야 남아요.</p>
                {bk.banks.map((x) => (
                  <div key={x.id} className="bn-bankrow">
                    <input value={x.name} placeholder="통장 이름" onChange={(e) => setBanks(bk.banks.map((y) => (y.id === x.id ? { ...y, name: e.target.value } : y)))} />
                    <label className="small">
                      <input type="radio" name="defF" checked={bk.defForeign === x.id} onChange={() => setBanks(bk.banks, { defForeign: x.id })} /> 외화 기본
                    </label>
                    <label className="small">
                      <input type="radio" name="defK" checked={bk.defKRW === x.id} onChange={() => setBanks(bk.banks, { defKRW: x.id })} /> 원화 기본
                    </label>
                    <button className="link small" onClick={() => setB({ ...b, bankId: x.id })}>
                      {bank?.id === x.id ? '✓ 이번에 씀' : '이번에 쓰기'}
                    </button>
                    <button
                      className="op-x"
                      title="통장 빼기"
                      onClick={() => confirm(`'${x.name}' 통장을 뺄까요?`) && setBanks(bk.banks.filter((y) => y.id !== x.id), { defForeign: bk.defForeign === x.id ? undefined : bk.defForeign, defKRW: bk.defKRW === x.id ? undefined : bk.defKRW })}
                    >
                      ✕
                    </button>
                    <textarea rows={6} value={x.text} onChange={(e) => setBanks(bk.banks.map((y) => (y.id === x.id ? { ...y, text: e.target.value } : y)))} />
                  </div>
                ))}
                <button
                  className="small"
                  onClick={() => {
                    const id = `b${Date.now().toString(36)}`;
                    setBanks([...bk.banks, { id, name: bk.banks.length ? '새 통장' : cur === 'KRW' ? '원화 통장' : '외화 통장', text: 'Bank name: \nBank Branch: \nAccount name: \nBeneficiary Address: \nAccount no: \nSwift code: ' }], bk.banks.length ? {} : cur === 'KRW' ? { defKRW: id } : { defForeign: id });
                  }}
                >
                  + 통장 추가
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** 로고 · 서명 이미지 칸: 그림을 골라 넣으면 작게 줄여서 (PNG) 보내는 회사 정보와 같이 저장 · 없으면 빈 자리 */
function ImgSlot({ src, ro, label, h, onChange }: { src?: string; ro: boolean; label: string; h: number; onChange: (v: string | undefined) => void }) {
  const pick = (f?: File) => {
    if (!f) return;
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 700 / img.naturalWidth, 300 / img.naturalHeight);
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * scale);
      c.height = Math.round(img.naturalHeight * scale);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      onChange(c.toDataURL('image/png'));
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(f);
  };
  return (
    <div className={`bn-img ${src ? 'has' : ''}`} style={{ height: h }}>
      {src ? <img src={src} alt="" /> : <span className="no-print">{label}</span>}
      {!ro && (
        <span className="bn-img-btns no-print">
          <label className="link small">
            {src ? '바꾸기' : '+ 넣기'}
            <input type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          {src && (
            <button className="link small" onClick={() => onChange(undefined)}>
              빼기
            </button>
          )}
        </span>
      )}
    </div>
  );
}

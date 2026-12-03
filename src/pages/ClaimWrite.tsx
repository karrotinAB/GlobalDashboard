import type React from 'react';
// 클레임 › ✍️ 작성하기: Credit Note 만들기
//   주문 고르기 → 주문 상세 API (getexorderdatadetail · 수출번호) 로 제품 줄 · 단가를 받아 둠 (서버가 저장)
//   구간 3개 (1) Shortage · (2) Defective · (3) Excess — 코드를 여러 개 붙여 넣으면 단가를 찾아 줄로 · 수량은 직접
//   아래 합계: Shortage Total · Surplus 30% (= Excess × 0.7) · Total (= Shortage + Defective − Surplus 30%) · 주문 합계 대비 %
//   저장하면 클레임 한 줄로 (연결하기 탭에도 보임 · 클레임 금액 = Total) · 📥 엑셀 (보내 준 Credit Note 모양)
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';
import { DATA_MODE, useStore } from '../data/store';
import { Modal } from '../components/ui';
import { uid } from '../lib/date';
import type { Claim, Company, Order } from '../types';
import { skuNames } from '../lib/skuNames';
import { CN_PINK, CN_WIDTHS, cnSheet, downloadCN, type CNCell, type CNSheetIn } from '../lib/creditNoteSheet';

export interface CNRow {
  code: string;
  name?: string;
  qty?: number;
  unit?: number; // 단가 (수출 통화)
  tax?: number;
  reason?: string;
}
type SecKey = 'shortage' | 'defective' | 'excess';
export interface CreditNote {
  orderIds: string[];
  receiptDate?: string;
  shipDate?: string;
  buyer?: string;
  note?: string;
  sections: Record<SecKey, CNRow[]>;
  attached?: boolean; // 연결하기에 원래 있던 클레임에 붙인 것 (그 클레임 이름 · 연결은 안 바꿈)
  surplusMode?: 'discount' | 'dispose'; // 남는 제품: 판매·사용 (30% 할인 → Excess × 70% 차감 · 기본) / 폐기 (전액 환불 → 차감 없음)
}
type ClaimCN = Claim & { creditNote?: CreditNote };

const SECS: { key: SecKey; title: string; label: string }[] = [
  { key: 'shortage', title: '1) Shortage list', label: 'Shortage (부족)' },
  { key: 'defective', title: '2) Defective goods list', label: 'Defective (불량)' },
  { key: 'excess', title: '3) Excess list', label: 'Excess · Surplus (초과)' },
];
const SURPLUS = 0.7; // Excess 금액의 70% 를 뺌 ('Surplus 30%')
const r2 = (n: number) => Math.round(n * 100) / 100;
const dot = (s?: string) => (s ? s.slice(0, 10).replace(/-/g, '.') : '');
const fmt = (cur: string, n: number) => `${cur} ${n.toLocaleString('en-US', { minimumFractionDigits: cur === 'KRW' ? 0 : 2, maximumFractionDigits: cur === 'KRW' ? 0 : 2 })}`;
const amt = (r: CNRow) => r2((r.qty ?? 0) * (r.unit ?? 0));
const secSum = (rows: CNRow[]) => r2(rows.reduce((a, r) => a + amt(r) + (r.tax ?? 0), 0));
/** 줄 칸 이름이 조금 달라도 (대소문자 · 밑줄) */
const pick = (row: Record<string, unknown>, ...names: string[]) => {
  const k = Object.keys(row).find((x) => names.some((n) => x.replace(/_/g, '').toLowerCase() === n.replace(/_/g, '').toLowerCase()));
  return k ? row[k] : undefined;
};
const num = (v: unknown) => {
  const n = Number(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : undefined;
};

export function calcCN(cn: CreditNote) {
  const shortage = secSum(cn.sections.shortage);
  const defective = secSum(cn.sections.defective);
  const excess = secSum(cn.sections.excess);
  const surplus = cn.surplusMode === 'dispose' ? 0 : r2(excess * SURPLUS);
  const total = r2(shortage + defective - surplus);
  return { shortage, defective, excess, surplus, total };
}

export default function ClaimWrite({ tabs, companies, sheet, openId, onOpened }: { tabs: ReactNode; companies: Company[]; sheet?: Company; openId?: string | null; onOpened?: () => void }) {
  const { data, save } = useStore();
  const notes = (data.claims as ClaimCN[]).filter((c) => c.creditNote && (!sheet || c.companyId === sheet.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // 연결하기에서 📄 Credit Note 를 눌러 들어왔으면 그것부터 열기
  const [editing, setEditing] = useState<ClaimCN | null>(null);
  // 목록에서 누르면 미리보기 (엑셀로 내려받는 그 모양) 먼저 → ✏️ 수정 으로 작성 화면
  const [viewId, setViewId] = useState<string | null>(() => (openId && (data.claims as ClaimCN[]).some((c) => c.id === openId && c.creditNote) ? openId : null));
  useEffect(() => {
    if (openId) onOpened?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (editing) return <Editor init={editing} companies={companies} orders={data.orders} claims={data.claims as ClaimCN[]} onClose={() => setEditing(null)} onSave={(c) => save('claims', c)} tabs={tabs} />;
  const viewing = viewId ? (data.claims as ClaimCN[]).find((c) => c.id === viewId && c.creditNote) : undefined;
  if (viewing) {
    const cur = companies.find((x) => x.id === viewing.companyId)?.exportCurrency || (viewing.currency !== 'FOREIGN' ? viewing.currency : '') || 'USD';
    const sin = sheetIn(viewing.creditNote!, cur);
    return (
      <div className="page">
        <div className="page-head">
          <div>
            <h1>Credit Note 미리보기</h1>
            <p className="muted">{viewing.title} — 엑셀로 내려받으면 이 모양 그대로예요.</p>
          </div>
          <span className="btn-row">
            <button onClick={() => setViewId(null)}>← 목록</button>
            <button onClick={() => void downloadCN(sin, cnFileName(sin))}>📥 엑셀</button>
            <button
              className="primary"
              onClick={() => {
                setEditing(viewing);
                setViewId(null);
              }}
            >
              ✏️ 수정
            </button>
          </span>
        </div>
        {tabs}
        <CNPreview x={sin} />
      </div>
    );
  }
  const blank = (): ClaimCN => ({
    id: uid(),
    companyId: sheet?.id ?? companies[0]?.id ?? null,
    source: 'manual',
    title: 'Credit Note',
    currency: sheet?.exportCurrency || 'USD',
    docDone: false,
    refunded: false,
    createdAt: new Date().toISOString().slice(0, 10),
    creditNote: { orderIds: [], note: "We'll deduct the amount from the next order.", sections: { shortage: [], defective: [], excess: [] } },
  });
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>클레임</h1>
          <p className="muted">주문을 고르고 Shortage · Defective · Excess 코드를 붙여 넣으면 그 주문 단가로 Credit Note 를 만들어요. 저장하면 연결하기 탭에도 클레임으로 들어가요.</p>
        </div>
        <button className="primary" onClick={() => setEditing(blank())}>
          ✍️ 새 Credit Note
        </button>
      </div>
      {tabs}
      <section className="card">
        {!notes.length ? (
          <p className="muted">아직 만든 Credit Note 가 없어요. <b>✍️ 새 Credit Note</b> 로 시작해요.</p>
        ) : (
          <table className="cn-list">
            <thead>
              <tr>
                <th>만든 날</th>
                <th>업체 · 주문</th>
                <th>Shortage</th>
                <th>Defective</th>
                <th>Excess</th>
                <th className="r">Total</th>
              </tr>
            </thead>
            <tbody>
              {notes.map((c) => {
                const cn = c.creditNote!;
                const t = calcCN(cn);
                const co = companies.find((x) => x.id === c.companyId);
                return (
                  <tr key={c.id} onClick={() => setViewId(c.id)}>
                    <td>{dot(c.createdAt)}</td>
                    <td>
                      <b>{cn.buyer || co?.name}</b> <span className="muted small">{c.title}</span>
                    </td>
                    <td>{cn.sections.shortage.length}줄</td>
                    <td>{cn.sections.defective.length}줄</td>
                    <td>{cn.sections.excess.length}줄</td>
                    <td className="r">
                      <b>{fmt(c.currency, t.total)}</b>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

type Detail = { expNo: string; rows: Record<string, unknown>[]; at?: string; fields?: string[]; sample?: string; err?: string; loading?: boolean };

function Editor({ init, companies, orders, claims, onClose, onSave, tabs }: { init: ClaimCN; companies: Company[]; orders: Order[]; claims: ClaimCN[]; onClose: () => void; onSave: (c: ClaimCN) => void; tabs: ReactNode }) {
  const [c, setC] = useState<ClaimCN>(init);
  const cn = c.creditNote!;
  const setCN = (p: Partial<CreditNote>) => setC((x) => ({ ...x, creditNote: { ...x.creditNote!, ...p } }));
  const co = companies.find((x) => x.id === c.companyId);
  const cur = co?.exportCurrency || 'USD';
  const picked = cn.orderIds.map((id) => orders.find((o) => o.id === id)).filter((o): o is Order => !!o);
  const [picking, setPicking] = useState(false);
  const [raw, setRaw] = useState<Detail | null>(null); // 🔍 API 응답 보기
  // 주문 상세 (수출번호마다): 코드 → 단가
  const [details, setDetails] = useState<Record<string, Detail>>({});
  const load = async (expNo: string, refresh = false) => {
    setDetails((d) => ({ ...d, [expNo]: { expNo, rows: d[expNo]?.rows ?? [], loading: true } }));
    try {
      if (DATA_MODE === 'local') throw new Error('로컬 모드에서는 주문 상세를 못 불러와요');
      const r = (await httpsCallable(functions, 'orderDetail', { timeout: 120000 })({ expNo, refresh })).data as Detail;
      setDetails((d) => ({ ...d, [expNo]: { ...r, expNo } }));
    } catch (e) {
      const m = (e as Error).message;
      setDetails((d) => ({ ...d, [expNo]: { expNo, rows: [], err: /not.?found/i.test(m) || (/^internal\b/i.test(m.trim()) && m.trim().length < 20) ? '서버에 이 기능이 아직 안 올라갔어요 — deploy.bat 을 돌린 뒤 ↻' : m } }));
    }
  };
  const expNos = [...new Set(picked.map((o) => String(o.expNo ?? '')).filter(Boolean))];
  useEffect(() => {
    for (const e of expNos) if (!details[e]) void load(e);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expNos.join(',')]);
  const priceOf = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of Object.values(details))
      for (const row of d.rows) {
        const code = String(pick(row, 'SKU_CODE', 'SKUCODE', 'CODE') ?? '').trim();
        const v = num(cur === 'KRW' ? pick(row, 'OUT_COST_K') : pick(row, 'OUT_COST_F'));
        if (code && v !== undefined && !m.has(code)) m.set(code, v);
      }
    return m;
  }, [details, cur]);
  // 주문 상세가 (나중에) 들어오면: 단가가 빈 줄을 자동으로 채움
  useEffect(() => {
    if (!priceOf.size) return;
    let changed = false;
    const next = { ...cn.sections };
    for (const k of Object.keys(next) as SecKey[])
      next[k] = next[k].map((r) => {
        if (r.unit !== undefined || !priceOf.has(r.code)) return r;
        changed = true;
        return { ...r, unit: priceOf.get(r.code) };
      });
    if (changed) setCN({ sections: next });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [priceOf]);
  // 제품명이 빈 줄: 한글 제품명을 찾아 채움 (📚 제품명 중앙 저장소 lib/skuNames → 없으면 서버가 번역 목록 · 회사 API 에서 찾아 저장소에)
  const askedNames = useRef(new Set<string>());
  const [nameNote, setNameNote] = useState('');
  // 🔎 제품명 다시 불러오기: 이미 적힌 이름도 저장소(sku_nickname_kor)의 이름으로 바꿈 (못 찾은 건 그대로)
  const refillNames = () => {
    const codes = [...new Set((Object.keys(cn.sections) as SecKey[]).flatMap((k) => cn.sections[k].map((r) => r.code)))];
    if (!codes.length || !confirm(`제품명 ${codes.length}개를 다시 불러올까요? (직접 고친 이름도 바뀌어요 · 다 되면 💾 저장)`)) return;
    setNameNote(`제품명 ${codes.length}개 다시 불러오는 중…`);
    void skuNames(codes).then((r) => {
      setC((prev) => {
        const pcn = prev.creditNote!;
        const next = { ...pcn.sections };
        for (const k of Object.keys(next) as SecKey[]) next[k] = next[k].map((row) => (r.names[row.code]?.kor ? { ...row, name: r.names[row.code].kor } : row));
        return { ...prev, creditNote: { ...pcn, sections: next } };
      });
      setNameNote(r.left.length ? `제품명 ${r.left.length}개는 못 찾았어요${r.note ? ` (${r.note})` : ''}` : '제품명을 다시 불러왔어요 — 💾 저장을 눌러 주세요');
    });
  };
  const noName = [...new Set((Object.keys(cn.sections) as SecKey[]).flatMap((k) => cn.sections[k].filter((r) => !r.name && /^\d{4,10}$/.test(r.code)).map((r) => r.code)))].filter((x) => !askedNames.current.has(x));
  useEffect(() => {
    if (!noName.length || DATA_MODE === 'local') return;
    noName.forEach((x) => askedNames.current.add(x));
    setNameNote(`제품명 ${noName.length}개 찾는 중…${noName.length > 5 ? ' (회사 API 는 2초에 하나씩이라 조금 걸려요)' : ''}`);
    void skuNames(noName).then((r) => {
      setC((prev) => {
        const pcn = prev.creditNote!;
        const next = { ...pcn.sections };
        for (const k of Object.keys(next) as SecKey[]) next[k] = next[k].map((row) => (!row.name && r.names[row.code]?.kor ? { ...row, name: r.names[row.code].kor } : row));
        return { ...prev, creditNote: { ...pcn, sections: next } };
      });
      setNameNote(r.left.length ? `제품명 ${r.left.length}개는 못 찾았어요${r.note ? ` (${r.note})` : ''} — 직접 써 주세요` : '');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noName.join(',')]);
  const orderTotal = r2(picked.reduce((a, o) => a + ((cur === 'KRW' ? o.amountKRW : o.amountForeign) ?? 0), 0));
  // Date of shipment: 출고 관리의 ON BOARD 날짜 (묶음이면 묶음 것 · 안 적었으면 ON BOARD 가 따라가는 ETD) — 관리부 출고일 아님
  const shipDefault = picked
    .map((o) => {
      const sh = o.bundle?.ship ?? o.ship;
      return sh?.onBoardDate || sh?.etd || '';
    })
    .filter(Boolean)
    .sort()
    .pop();
  const shipDate = cn.shipDate || shipDefault;
  const t = calcCN(cn);
  const [bulk, setBulk] = useState<Record<SecKey, string>>({ shortage: '', defective: '', excess: '' });
  const [miss, setMiss] = useState<Record<SecKey, string[]>>({ shortage: [], defective: [], excess: [] });
  const addCodes = (k: SecKey) => {
    const codes = bulk[k].split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
    const have = new Set(cn.sections[k].map((r) => r.code));
    const add = codes.filter((x) => !have.has(x)).map((code) => ({ code, unit: priceOf.get(code) }));
    setCN({ sections: { ...cn.sections, [k]: [...cn.sections[k], ...add] } });
    setMiss({ ...miss, [k]: codes.filter((x) => !priceOf.has(x)) });
    setBulk({ ...bulk, [k]: '' });
  };
  // 엑셀에서 한 칸(세로로 여러 줄)을 복사해 붙여 넣으면: 이 줄부터 아래로 차례로 채움 (수량 · 단가 · 제품명 · TAX · REASON)
  const pasteDown = (k: SecKey, i: number, field: 'qty' | 'unit' | 'name' | 'tax' | 'reason') => (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text');
    const vals = text.replace(/\r/g, '').split('\n').map((x) => x.split('\t')[0].trim());
    while (vals.length && vals[vals.length - 1] === '') vals.pop();
    if (vals.length < 2) return; // 한 칸만이면 평소처럼
    e.preventDefault();
    const isNum = field === 'qty' || field === 'unit' || field === 'tax';
    setCN({
      sections: {
        ...cn.sections,
        [k]: cn.sections[k].map((r, j) => {
          if (j < i || j >= i + vals.length) return r;
          const v = vals[j - i];
          return { ...r, [field]: isNum ? (v === '' ? undefined : num(v)) : v || undefined };
        }),
      },
    });
  };
  const setRow = (k: SecKey, i: number, p: Partial<CNRow> | null) =>
    setCN({ sections: { ...cn.sections, [k]: p === null ? cn.sections[k].filter((_, j) => j !== i) : cn.sections[k].map((r, j) => (j === i ? { ...r, ...p } : r)) } });
  // 붙일 곳: 새 클레임 (기본) 또는 연결하기에 이미 있는 클레임 (아직 Credit Note 가 없는 것) — 처음 저장하기 전에만 고름
  const saved = claims.some((x) => x.id === c.id);
  const [attachTo, setAttachTo] = useState('');
  const attachable = claims.filter((x) => x.companyId === c.companyId && !x.creditNote && x.id !== c.id).sort((a, b) => String(b.shipDate ?? b.createdAt).localeCompare(String(a.shipDate ?? a.createdAt)));
  const doSave = () => {
    const ids = cn.orderIds;
    const target = !saved && attachTo ? claims.find((x) => x.id === attachTo) : undefined;
    if (target) {
      // 기존 클레임에 붙이기: 그 클레임의 이름 · 묶음/주문 연결은 그대로, Credit Note 와 클레임 금액(Total)만
      const merged: ClaimCN = { ...target, claimAmount: t.total, currency: cur, creditNote: { ...cn, attached: true, shipDate: shipDate || undefined, buyer: cn.buyer || co?.name } };
      onSave(JSON.parse(JSON.stringify(merged)) as ClaimCN);
      setC(merged);
      setAttachTo('');
      alert(`'${target.title}' 클레임에 붙였어요 — 연결하기 파일 칸에 📄 Credit Note 가 보여요 ✓`);
      return;
    }
    const next: ClaimCN = {
      ...c,
      currency: cur,
      claimAmount: t.total,
      shipDate: shipDate || undefined,
      title: cn.attached || (c.title && c.title !== 'Credit Note') ? c.title : `Credit Note${picked.length ? ` · ${picked.map((o) => o.name).join(' + ')}` : ''}`,
      ...(cn.attached ? {} : ids.length === 1 ? { source: 'order' as const, sourceId: ids[0], sourceIds: undefined } : ids.length > 1 ? { source: 'multi' as const, sourceIds: ids.map((x) => `o:${x}`), sourceId: undefined } : { source: 'manual' as const }),
      creditNote: { ...cn, shipDate: shipDate || undefined, buyer: cn.buyer || co?.name },
    };
    onSave(JSON.parse(JSON.stringify(next)) as ClaimCN);
    setC(next);
    alert('저장했어요 — 연결하기 탭에도 클레임으로 보여요 ✓');
  };
  const download = () => {
    const sin = sheetIn({ ...cn, shipDate, buyer: cn.buyer || co?.name }, cur);
    void downloadCN(sin, cnFileName(sin));
  };
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>클레임 · Credit Note</h1>
        </div>
        <span className="btn-row">
          <button onClick={onClose}>← 목록</button>
          <button onClick={refillNames} title="모든 줄의 제품명을 한글명(sku_nickname_kor)으로 다시 채우기">🔎 제품명 다시 불러오기</button>
          <button onClick={download}>📥 엑셀</button>
          <button className="primary" onClick={doSave}>
            💾 저장
          </button>
        </span>
      </div>
      {tabs}
      <section className="card cn-head">
        <label>
          업체{' '}
          <select value={c.companyId ?? ''} onChange={(e) => setC({ ...c, companyId: e.target.value || null, creditNote: { ...cn, orderIds: [] } })}>
            {companies.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        {!saved && (
          <label className="cn-attach small">
            저장할 곳{' '}
            <select value={attachTo} onChange={(e) => setAttachTo(e.target.value)}>
              <option value="">새 클레임으로 (연결하기에 새 줄)</option>
              {attachable.map((x) => (
                <option key={x.id} value={x.id}>
                  기존 클레임에 붙이기: {x.title}
                  {x.shipDate ? ` · ${dot(x.shipDate)}` : ''}
                  {x.claimAmount ? ` · ${fmt(x.currency === 'FOREIGN' ? cur : x.currency, x.claimAmount)}` : ''}
                </option>
              ))}
            </select>
            {attachTo && <span className="muted">— 그 클레임 금액이 Credit Note Total 로 바뀌어요</span>}
          </label>
        )}
        <div className="cn-orders">
          <span className="muted small">주문</span>
          {picked.map((o) => {
            const d = details[String(o.expNo ?? '')];
            return (
              <span key={o.id} className="cn-order">
                <b>{o.name}</b> <span className="muted small">{o.expNo ?? '수출번호 없음'}</span>
                {d?.loading ? <span className="muted small"> · 불러오는 중…</span> : d?.err ? <span className="warn small"> · {d.err}</span> : d ? <span className="ok small"> · 제품 {d.rows.length}줄</span> : null}
                {o.expNo && !d?.loading && (
                  <button className="link small" title="주문 상세 새로 받기" onClick={() => void load(String(o.expNo), true)}>
                    ↻
                  </button>
                )}
                {d && !d.loading && !d.err && (
                  <button className="link small" title="API 응답 보기 (칸 이름 · 앞부분)" onClick={() => setRaw(d)}>
                    🔍
                  </button>
                )}
                <button className="op-x" onClick={() => setCN({ orderIds: cn.orderIds.filter((x) => x !== o.id) })}>
                  ✕
                </button>
              </span>
            );
          })}
          <button className="op-add" onClick={() => setPicking(true)}>
            + 주문 연결
          </button>
        </div>
        <div className="cn-fields">
          <label>
            Date of claim receipt <input type="date" value={cn.receiptDate ?? ''} onChange={(e) => setCN({ receiptDate: e.target.value || undefined })} />
          </label>
          <label>
            Date of shipment <input type="date" value={shipDate ?? ''} onChange={(e) => setCN({ shipDate: e.target.value || undefined })} />
          </label>
          <label>
            BUYER <input value={cn.buyer ?? co?.name ?? ''} onChange={(e) => setCN({ buyer: e.target.value })} />
          </label>
          <label className="wide">
            문구 <input value={cn.note ?? ''} onChange={(e) => setCN({ note: e.target.value })} />
          </label>
        </div>
      </section>
      {SECS.map((s) => (
        <section key={s.key} className="card cn-sec">
          <h3>{s.title}</h3>
          <div className="cn-bulk">
            <textarea rows={2} placeholder={`${s.label} 코드를 여러 개 붙여 넣어요 (줄바꿈 · 쉼표 · 띄어쓰기)`} value={bulk[s.key]} onChange={(e) => setBulk({ ...bulk, [s.key]: e.target.value })} />
            <button className="primary" disabled={!bulk[s.key].trim()} onClick={() => addCodes(s.key)}>
              불러오기
            </button>
          </div>
          {nameNote && s.key === SECS.find((x) => cn.sections[x.key].length)?.key && <p className="muted small">🔎 {nameNote}</p>}
          {miss[s.key].length > 0 && <p className="warn small">주문 상세에 없는 코드 {miss[s.key].length}개: {miss[s.key].join(', ')} — 단가를 직접 넣어 주세요</p>}
          {cn.sections[s.key].length > 0 && (
            <div className="table-scroll">
              <table className="cn-table">
                <thead>
                  <tr>
                    <th>CODE</th>
                    <th>DESCRIPTION</th>
                    <th className="r">CLAIM QTY</th>
                    <th className="r">UNIT PRICE ({cur})</th>
                    <th className="r">AMOUNT</th>
                    <th className="r">TAX&amp;FEE</th>
                    <th>RELEASE DATE</th>
                    <th>REASON</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {cn.sections[s.key].map((r, i) => (
                    <tr key={`${r.code}-${i}`}>
                      <td className="nowrap">{r.code}</td>
                      <td>
                        <input value={r.name ?? ''} placeholder="제품명" onPaste={pasteDown(s.key, i, 'name')} onChange={(e) => setRow(s.key, i, { name: e.target.value })} />
                      </td>
                      <td className="r">
                        <NumInput className="num" inputMode="numeric" value={r.qty} placeholder="수량" title="엑셀에서 수량 칸을 세로로 복사해 붙여 넣으면 아래로 차례로 채워요" onPaste={pasteDown(s.key, i, 'qty')} onValue={(v) => setRow(s.key, i, { qty: v || undefined })} />
                      </td>
                      <td className="r">
                        <NumInput className={`num ${r.unit === undefined ? 'need' : ''}`} inputMode="decimal" value={r.unit} placeholder="단가" onPaste={pasteDown(s.key, i, 'unit')} onValue={(v) => setRow(s.key, i, { unit: v })} />
                      </td>
                      <td className="r nowrap">{amt(r) ? amt(r).toLocaleString('en-US', { maximumFractionDigits: 2 }) : ''}</td>
                      <td className="r">
                        <NumInput className="num" inputMode="decimal" value={r.tax} onPaste={pasteDown(s.key, i, 'tax')} onValue={(v) => setRow(s.key, i, { tax: v })} />
                      </td>
                      <td className="nowrap">{dot(shipDate)}</td>
                      <td>
                        <input value={r.reason ?? ''} onPaste={pasteDown(s.key, i, 'reason')} onChange={(e) => setRow(s.key, i, { reason: e.target.value })} />
                      </td>
                      <td>
                        <button className="op-x" onClick={() => setRow(s.key, i, null)}>
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4} className="r">
                      TOTAL
                    </td>
                    <td className="r">
                      <b>{secSum(cn.sections[s.key].map((r) => ({ ...r, tax: 0 }))).toLocaleString('en-US', { maximumFractionDigits: 2 })}</b>
                    </td>
                    <td className="r">{r2(cn.sections[s.key].reduce((a, r) => a + (r.tax ?? 0), 0)) || ''}</td>
                    <td colSpan={3} className="r">
                      <b>{fmt(cur, secSum(cn.sections[s.key]))}</b>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      ))}
      <section className="card cn-sum">
        <div>
          <span>Shortage Total:</span>
          <b>{fmt(cur, t.shortage)}</b>
        </div>
        {t.defective > 0 && (
          <div>
            <span>Defective Total:</span>
            <b>{fmt(cur, t.defective)}</b>
          </div>
        )}
        <div className="cn-mode">
          <span>남는 제품 (Excess)</span>
          <span className="seg">
            <button className={cn.surplusMode !== 'dispose' ? 'on' : ''} onClick={() => setCN({ surplusMode: 'discount' })} title="바이어가 팔거나 사용 → 원래 가격의 30% 할인 (Excess × 70% 를 뺌)">
              판매·사용 (30% 할인)
            </button>
            <button className={cn.surplusMode === 'dispose' ? 'on' : ''} onClick={() => setCN({ surplusMode: 'dispose' })} title="바이어가 폐기 → Excess 를 빼지 않음 (전액 환불)">
              폐기 (전액 환불)
            </button>
          </span>
        </div>
        <div>
          <span>{cn.surplusMode === 'dispose' ? 'Surplus (disposed):' : 'Surplus 30%:'}</span>
          <b>
            {fmt(cur, t.surplus)}{' '}
            <span className="muted small">{cn.surplusMode === 'dispose' ? `(Excess ${fmt(cur, t.excess)} — 빼지 않음)` : `(Excess ${fmt(cur, t.excess)} × 70%)`}</span>
          </b>
        </div>
        <div className="cn-total">
          <span>Total:</span>
          <b>{fmt(cur, t.total)}</b>
        </div>
        <div className="cn-pct">
          <b>{orderTotal ? `${((t.total / orderTotal) * 100).toFixed(2)}%` : '-'}</b>
          <span>of the order total</span>
          <b>{orderTotal ? fmt(cur, orderTotal) : '주문을 연결해 주세요'}</b>
        </div>
      </section>
      {raw && (
        <Modal title={`🔍 주문 상세 응답 · ${raw.expNo}`} onClose={() => setRaw(null)} wide>
          <p className="small">
            제품 줄 <b>{raw.rows.length}</b>개 · 받은 때 {raw.at ? new Date(raw.at).toLocaleString('ko-KR') : '-'}
          </p>
          <p className="small">
            줄 칸 이름: <code>{(raw.fields ?? Object.keys(raw.rows[0] ?? {})).join(', ') || '(없음)'}</code>
          </p>
          {raw.rows[0] && (
            <pre className="cn-raw">{JSON.stringify(raw.rows.slice(0, 3), null, 2)}</pre>
          )}
          <p className="muted small">API 응답 앞부분 (그대로):</p>
          <pre className="cn-raw">{raw.sample || '(예전에 받은 거라 없어요 — ↻ 로 새로 받으면 보여요)'}</pre>
        </Modal>
      )}
      {picking && (
        <Modal title="🔗 주문 연결" onClose={() => setPicking(false)} wide>
          <div className="cn-pick">
            <BundleRows orders={orders.filter((o) => o.companyId === c.companyId)} picked={cn.orderIds} onSet={(ids) => setCN({ orderIds: ids })} />
            {orders
              .filter((o) => o.companyId === c.companyId)
              .sort((a, b) => String(b.orderDate ?? '').localeCompare(String(a.orderDate ?? '')))
              .map((o) => {
                const on = cn.orderIds.includes(o.id);
                return (
                  <button key={o.id} className={`src-row ${on ? 'on' : ''}`} onClick={() => setCN({ orderIds: on ? cn.orderIds.filter((x) => x !== o.id) : [...cn.orderIds, o.id] })}>
                    <input type="checkbox" checked={on} readOnly tabIndex={-1} />
                    <span className="src-icon">{o.bundle ? '🔗' : '💼'}</span>
                    <span className="src-main">
                      <b>{o.name}</b>
                      <span className="muted small"> · {o.expNo ?? '수출번호 없음'}</span>
                    </span>
                    <span className="src-date">{dot(o.orderDate).slice(2)}</span>
                    <span className="src-amt">{o.amountKRW ? `₩${Math.round(o.amountKRW).toLocaleString()}` : ''}</span>
                    <span className="src-amt">{o.amountForeign ? `$${o.amountForeign.toLocaleString('en-US', { maximumFractionDigits: 2 })}` : ''}</span>
                    <span />
                  </button>
                );
              })}
          </div>
          <div className="src-foot">
            <span className="muted small">{cn.orderIds.length}개 고름</span>
            <button className="primary" onClick={() => setPicking(false)}>
              완료
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** 시트 모양에 넣을 값 (엑셀 · 미리보기 같이) */
function sheetIn(cn: CreditNote, cur: string): CNSheetIn {
  return {
    cur,
    receiptDate: cn.receiptDate,
    shipDate: cn.shipDate,
    buyer: cn.buyer,
    note: cn.note,
    sections: SECS.map((x) => ({ title: x.title, rows: cn.sections[x.key] })),
    surplusRate: cn.surplusMode === 'dispose' ? 0 : SURPLUS,
  };
}
const cnFileName = (x: CNSheetIn) => `CREDIT_NOTE_${(x.buyer ?? '').replace(/[^\w가-힣]+/g, '')}${x.shipDate ? `.${x.shipDate.replace(/-/g, '').slice(2, 8)}` : ''}.xlsx`;

/** 미리보기: 엑셀 시트를 화면에 그대로 (칸 폭 · 분홍 머리 · 테두리 · 숫자 형식) */
function CNPreview({ x }: { x: CNSheetIn }) {
  const { cells } = cnSheet(x);
  const last = Math.max(...cells.map((k) => k.r)) + 1;
  const at = new Map(cells.map((k) => [`${k.r}:${k.c}`, k]));
  const d = x.cur === 'KRW' ? 0 : 2;
  const n = (v: number) => Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const show = (k: CNCell) => {
    if (typeof k.v !== 'number') return k.v ?? '';
    if (k.st === 'money') return x.cur === 'USD' ? `$${n(k.v)}` : `${x.cur} ${n(k.v)}`;
    if (k.st === 'sum' || k.st === 'totVal' || k.st === 'grandVal') return k.v === 0 ? `${x.cur}  -` : `${k.v < 0 ? '-' : ''}${x.cur} ${n(k.v)}`;
    if (k.st === 'taxv') return k.v.toFixed(2);
    return String(k.v);
  };
  return (
    <section className="card cn-sheet-wrap">
      <div className="cn-sheet" style={{ ['--pink' as string]: `#${CN_PINK.slice(2)}` } as CSSProperties}>
        <table style={{ width: `${CN_WIDTHS.reduce((t, w) => t + Math.round(w * 7.4), 0)}px` }}>
          <colgroup>
            {CN_WIDTHS.map((w, i) => (
              <col key={i} style={{ width: `${Math.round(w * 7.4)}px` }} />
            ))}
          </colgroup>
          <tbody>
            {Array.from({ length: last }, (_, i) => i + 1).map((r) => (
              <tr key={r} className={r === 9 ? 'tall' : ''}>
                {CN_WIDTHS.map((_, ci) => {
                  const k = at.get(`${r}:${ci + 1}`);
                  return (
                    <td key={ci} className={k ? `s-${k.st}` : ''}>
                      {k ? show(k) : ''}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** 주문 연결 창의 묶음 줄: 누르면 묶음 안 주문을 한 번에 (다시 누르면 한 번에 빼기) */
function BundleRows({ orders, picked, onSet }: { orders: Order[]; picked: string[]; onSet: (ids: string[]) => void }) {
  const groups = new Map<string, Order[]>();
  for (const o of orders) if (o.bundle) groups.set(o.bundle.id, [...(groups.get(o.bundle.id) ?? []), o]);
  const total = (os: Order[], k: 'amountKRW' | 'amountForeign') => os.reduce((a, o) => a + (o[k] ?? 0), 0);
  const list = [...groups.values()].sort((a, b) => String(b[0].orderDate ?? '').localeCompare(String(a[0].orderDate ?? '')));
  if (!list.length) return null;
  return (
    <>
      <h4 className="cn-pick-h">📦 묶음 ({list.length})</h4>
      {list.map((os) => {
        const ids = os.map((o) => o.id);
        const all = ids.every((id) => picked.includes(id));
        const some = !all && ids.some((id) => picked.includes(id));
        const krw = total(os, 'amountKRW');
        const fx = total(os, 'amountForeign');
        return (
          <button
            key={os[0].bundle!.id}
            className={`src-row cn-bundle ${all ? 'on' : ''}`}
            style={{ '--bc': os[0].bundle!.color } as CSSProperties}
            onClick={() => onSet(all ? picked.filter((x) => !ids.includes(x)) : [...new Set([...picked, ...ids])])}
          >
            <input
              type="checkbox"
              checked={all}
              readOnly
              tabIndex={-1}
              ref={(el) => {
                if (el) el.indeterminate = some;
              }}
            />
            <span className="src-icon">📦</span>
            <span className="src-main">
              <b>{os[0].bundle!.name || '묶음'}</b>
              <span className="muted small"> · {os.length}건: {os.map((o) => o.name).join(', ')}</span>
            </span>
            <span className="src-date">{dot(os.map((o) => o.orderDate ?? '').sort().pop()).slice(2)}</span>
            <span className="src-amt">{krw ? `₩${Math.round(krw).toLocaleString()}` : ''}</span>
            <span className="src-amt">{fx ? `$${fx.toLocaleString('en-US', { maximumFractionDigits: 2 })}` : ''}</span>
            <span className="tag gray small">묶음</span>
          </button>
        );
      })}
      <h4 className="cn-pick-h">💼 주문</h4>
    </>
  );
}

/** 숫자 칸: 쓰는 동안은 쓴 글자 그대로 (0. · 0.7 처럼 소수점이 안 사라지게) · 숫자로는 바로 반영 */
function NumInput({ value, onValue, ...rest }: { value?: number; onValue: (v: number | undefined) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [text, setText] = useState(value === undefined ? '' : String(value));
  // 밖에서 값이 바뀌면 (붙여넣기 · 자동 단가) 따라감 — 쓰는 중인 글자와 같은 숫자면 그대로
  useEffect(() => {
    const cur = text.trim() === '' ? undefined : num(text);
    if (cur !== value) setText(value === undefined ? '' : String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      {...rest}
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(/[^\d.,-]/g, '');
        setText(t);
        onValue(t.trim() === '' ? undefined : num(t));
      }}
    />
  );
}


// 출고 관리 › 📊 패킹스케줄: 1~3조 주문을 '해외 주문 건 스케줄' 엑셀 모양으로 (보기 전용 · 박스 수 · 팔렛트 수량만 적음)
//   단계마다 옆으로 넘어감 (앞 단계 칸은 비움)
//     ① 주문 들어옴: 주문금액 · 예정 소요시간 · 패킹완료 예정일
//     ② 출고 승인: 패킹 완료 금액 · 박스 수 · 패킹 완료일 (관리부 패킹)
//     ③ 출고 완료 (직수출 = ON BOARD · 구매확인서 · 특판 = 관리부 출고일이 지남): 출고 완료 금액 · 박스 수 · 출고일자
//   같은 묶음은 같은 색 · 송금일자 = 출고 관리 실제 입금일 · 동부/서부 = 거래처 정보 REGION
import { useMemo, useState, type ReactNode } from 'react';
import { deleteField, doc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE, useSpaceData } from '../data/store';
import { physName, TEAMS } from '../lib/team';
import { packShownOf } from '../lib/packDone';
import { useStoreNames } from '../lib/storeNames';
import { useStoreRegions } from '../lib/sales';
import { isDomesticExport, type Company, type Order } from '../types';

type T = Order & { team: string };
const SYM: Record<string, string> = { USD: '$', JPY: '¥', CNY: '¥', EUR: '€', GBP: '£', KRW: '₩' };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s: string, n: number) => {
  const d = new Date(`${s}T00:00:00`);
  d.setDate(d.getDate() + n);
  return iso(d);
};
/** start 다음 날부터 end 까지 평일 수 (영업일) */
const bizDays = (start: string, end: string) => {
  let n = 0;
  for (let d = addDays(start, 1); d <= end; d = addDays(d, 1)) {
    const w = new Date(`${d}T00:00:00`).getDay();
    if (w !== 0 && w !== 6) n++;
  }
  return n;
};
const toIso = (s?: string) => {
  const m = /(\d{4})[.\-/]\s*(\d{1,2})[.\-/]\s*(\d{1,2})/.exec(s ?? '');
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : undefined;
};
const md = (s?: string) => (s ? `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}` : '');
const money = (n: number | undefined, cur: string) => {
  if (n === undefined || n === null) return '';
  const d = cur === 'KRW' || cur === 'JPY' ? 0 : 2;
  return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
};

export default function PackSchedule({ tabs, canEditInfo }: { tabs?: ReactNode; canEditInfo: boolean }) {
  const t1 = useSpaceData('1', ['orders', 'companies']);
  const t2 = useSpaceData('2', ['orders', 'companies']);
  const t3 = useSpaceData('3', ['orders', 'companies']);
  const spaces = { '1': t1, '2': t2, '3': t3 } as const;
  const [patched, setPatched] = useState<Record<string, T>>({});
  const orders = useMemo(
    () => TEAMS.flatMap((t) => ((spaces[t].data.orders as Order[] | undefined) ?? []).map((o) => patched[`${t}|${o.id}`] ?? ({ ...o, team: t } as T))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t1.data.orders, t2.data.orders, t3.data.orders, patched],
  );
  const companies = useMemo(() => {
    const seen = new Set<string>();
    return TEAMS.flatMap((t) => ((spaces[t].data.companies as Company[] | undefined) ?? []).filter((c) => !seen.has(c.id) && seen.add(c.id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t1.data.companies, t2.data.companies, t3.data.companies]);
  const coById = useMemo(() => new Map(companies.map((c) => [c.id, c])), [companies]);
  const codes = useMemo(() => [...new Set(orders.map((o) => (o.storeCode ?? '').trim()).filter(Boolean))], [orders]);
  const names = useStoreNames(codes, true);
  const regions = useStoreRegions([...new Set(codes.map((c) => c.slice(0, 4)))]);

  const [range, setRange] = useState<'open' | '3m' | 'all'>('open');
  const [teamF, setTeamF] = useState('');
  const [q, setQ] = useState('');
  const today = iso(new Date());

  const rows = useMemo(() => {
    const from3 = addDays(today, -92);
    const out = orders
      .filter((o) => o.orderDate && !o.closed && (o.realOrder || o.erp || o.outStatus))
      .map((o) => {
        const co = coById.get(o.companyId ?? '');
        const cur = (o.fxCode || co?.exportCurrency || 'USD').toUpperCase();
        const ship = (o.bundle ? o.bundle.ship : o.ship) ?? {};
        const shipDate = (o.bundle?.shipDate || o.shipDate || '').slice(0, 10);
        const domestic = isDomesticExport(co?.exportForm);
        const outDay = domestic ? (o.shipped || (shipDate && shipDate <= today) ? shipDate || undefined : undefined) : ship.onBoard || ship.onBoardDate ? ship.onBoardDate || ship.etd : undefined;
        const outDone = domestic ? !!(o.shipped || (shipDate && shipDate <= today)) : !!(ship.onBoard || ship.onBoardDate);
        const stage = outDone ? 3 : o.outStatus === 'approved' ? 2 : 1;
        const start = (o.acceptDate || o.orderDate || '').slice(0, 10);
        const packDone = packShownOf(o);
        const plan = packDone ?? toIso(o.packing) ?? addDays(start, 14);
        return { o, co, cur, stage, start, plan, packDone, outDay, fxDate: ship.fxDate, region: regions[o.storeCode ?? ''] ?? '' };
      })
      .filter((r) => (range === 'open' ? r.stage < 3 : range === '3m' ? r.start >= from3 : true))
      .filter((r) => !teamF || r.o.team === teamF)
      .filter((r) => {
        const s = q.trim().toLowerCase();
        if (!s) return true;
        return [r.o.name, r.o.note, r.o.storeCode, names[r.o.storeCode ?? ''], r.co?.name, r.o.bundle?.name].some((x) => (x ?? '').toLowerCase().includes(s));
      });
    // 주문일 순 · 같은 묶음은 붙여서
    out.sort((a, b) => a.start.localeCompare(b.start) || (a.o.bundle?.id ?? a.o.id).localeCompare(b.o.bundle?.id ?? b.o.id));
    const firstOf = new Map<string, number>();
    out.forEach((r, i) => r.o.bundle && !firstOf.has(r.o.bundle.id) && firstOf.set(r.o.bundle.id, i));
    return out
      .map((r, i) => ({ r, k: r.o.bundle ? firstOf.get(r.o.bundle.id)! + i / 10000 : i }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, coById, regions, names, range, teamF, q, today]);

  const save = async (o: T, patch: { boxCount?: number; palletQty?: number }) => {
    const next = { ...o, ...patch } as T;
    setPatched((p) => ({ ...p, [`${o.team}|${o.id}`]: next }));
    if (DATA_MODE === 'local') {
      const key = o.team === '2' ? 'global-dashboard:v3' : `global-dashboard:v3:t${o.team}`;
      const all = JSON.parse(localStorage.getItem(key) ?? '{}');
      all.orders = (all.orders ?? []).map((x: Order) => (x.id === o.id ? { ...x, ...patch } : x));
      localStorage.setItem(key, JSON.stringify(all));
      return;
    }
    const upd: Record<string, number | ReturnType<typeof deleteField>> = {};
    for (const [k, v] of Object.entries(patch)) upd[k] = v === undefined ? deleteField() : v;
    await updateDoc(doc(db, physName('orders', o.team), o.id), upd).catch((e) => alert(`못 저장했어요: ${(e as Error).message} (서버 규칙을 새로 올렸는지 확인 — deploy.bat)`));
  };
  const hint = canEditInfo ? undefined : '주문 관리에서 수정해 주세요';
  const loading = [t1, t2, t3].some((s) => !s.ready);

  return (
    <div className="psh">
      {tabs}
      <div className="card toolbar psh-bar">
        <span className="seg">
          {(
            [
              ['open', '출고 전'],
              ['3m', '최근 3개월'],
              ['all', '전체'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={range === k ? 'on' : ''} onClick={() => setRange(k)}>
              {l}
            </button>
          ))}
        </span>
        <select value={teamF} onChange={(e) => setTeamF(e.target.value)}>
          <option value="">조 전체</option>
          {TEAMS.map((t) => (
            <option key={t} value={t}>
              {t}조
            </option>
          ))}
        </select>
        <input className="search" placeholder="🔍 매장 · 업체 · 주문 · 매장코드" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="muted small">{rows.length}줄</span>
      </div>
      <p className="muted small psh-help">
        주문 들어옴 → <b>주문금액</b> · 출고 승인 → <b>패킹 완료</b> · {'ON BOARD (구매확인서 · 특판은 관리부 출고)'} → <b>출고 완료</b> 로 옆으로 넘어가요. 같은 색 = 같은 묶음 · 박스 수 · 팔렛트 수량만 여기서 적어요.
      </p>
      {loading && !orders.length ? (
        <p className="muted small">불러오는 중…</p>
      ) : (
        <div className="psh-wrap">
          <table className="psh-t">
            <thead>
              <tr>
                <th rowSpan={2}>연도</th>
                <th rowSpan={2}>매장코드</th>
                <th rowSpan={2}>매장명</th>
                <th rowSpan={2}>주문일</th>
                <th colSpan={2} className="g1">주문금액</th>
                <th rowSpan={2} className="g1">예정 소요시간</th>
                <th rowSpan={2} className="g1">패킹완료 예정일</th>
                <th colSpan={2} className="g2">패킹 완료 금액</th>
                <th rowSpan={2} className="g2">박스 수</th>
                <th rowSpan={2} className="g2">패킹 완료일</th>
                <th rowSpan={2}>비고</th>
                <th colSpan={2} className="g3">출고 완료 금액</th>
                <th rowSpan={2} className="g3">박스 수</th>
                <th rowSpan={2} className="g3">출고일자</th>
                <th rowSpan={2}>송금일자</th>
                <th rowSpan={2}>동부/서부</th>
                <th rowSpan={2}>팔렛트 수량</th>
              </tr>
              <tr>
                <th className="g1">외화</th>
                <th className="g1">원화</th>
                <th className="g2">외화</th>
                <th className="g2">원화</th>
                <th className="g3">외화</th>
                <th className="g3">원화</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ o, cur, stage, start, plan, packDone, outDay, fxDate, region }) => {
                const fg = (n?: number) => (n === undefined ? '' : `${SYM[cur] ?? cur} ${money(n, cur)}`);
                const kr = (n?: number) => (n === undefined ? '' : `₩ ${money(n, 'KRW')}`);
                const s1 = stage === 1;
                const s2 = stage === 2;
                const s3 = stage === 3;
                const bg = o.bundle?.color ? `${o.bundle.color}2e` : undefined;
                const ro = (v: ReactNode, cls = '') => (
                  <td className={cls} title={hint}>
                    {v}
                  </td>
                );
                const box = (
                  <td className="psh-in">
                    <NumIn v={o.boxCount} step={1} onSave={(v) => void save(o, { boxCount: v })} />
                  </td>
                );
                return (
                  <tr key={`${o.team}|${o.id}`} style={bg ? { background: bg } : undefined} title={o.bundle ? `묶음: ${o.bundle.name || '묶음'} (${o.team}조)` : `${o.team}조`}>
                    {ro((o.orderDate ?? '').slice(0, 4))}
                    {ro(o.storeCode ?? '', 'mono')}
                    {ro(names[o.storeCode ?? ''] || '', 'psh-name')}
                    {ro(md(o.orderDate))}
                    {ro(s1 ? fg(o.planForeign ?? o.amountForeign) : '', 'r')}
                    {ro(s1 ? kr(o.planKRW ?? o.amountKRW) : '', 'r')}
                    {ro(s1 ? `${bizDays(start, plan)}일` : '', 'c')}
                    {ro(s1 ? md(plan) : '', 'c')}
                    {ro(s2 ? fg(o.amountForeign) : '', 'r')}
                    {ro(s2 ? kr(o.amountKRW) : '', 'r')}
                    {s2 ? box : ro('')}
                    {ro(s2 ? md(packDone) : '', 'c')}
                    {ro(
                      <>
                        {o.name}
                        {o.note && <small className="muted"> · {o.note}</small>}
                      </>,
                      'psh-note',
                    )}
                    {ro(s3 ? fg(o.amountForeign) : '', 'r')}
                    {ro(s3 ? kr(o.amountKRW) : '', 'r')}
                    {s3 ? box : ro('')}
                    {ro(s3 ? md(outDay) : '', 'c')}
                    {ro(md(fxDate), 'c')}
                    {ro(region, 'c')}
                    <td className="psh-in">
                      <NumIn v={o.palletQty} step={0.1} onSave={(v) => void save(o, { palletQty: v })} />
                    </td>
                  </tr>
                );
              })}
              {!rows.length && (
                <tr>
                  <td colSpan={20} className="muted small c">
                    해당하는 주문이 없어요
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** 숫자 칸: 다 쓰고 나가거나 Enter 를 누르면 저장 */
function NumIn({ v, step, onSave }: { v?: number; step: number; onSave: (v: number | undefined) => void }) {
  const [t, setT] = useState<string | null>(null);
  const shown = t ?? (v === undefined || v === null ? '' : String(v));
  const done = () => {
    if (t === null) return;
    const n = t.trim() === '' ? undefined : Number(t);
    setT(null);
    if (n !== undefined && !Number.isFinite(n)) return;
    if (n !== v) onSave(n);
  };
  return <input inputMode="decimal" step={step} value={shown} onChange={(e) => setT(e.target.value)} onBlur={done} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}

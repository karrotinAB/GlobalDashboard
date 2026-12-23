// 이사님 홈 › 📰 NEWS FEED: 이번 주(월~일) 1~3조
//   ① 새로 들어온 주문 (+금액)  ② 출항(직수출 · ON BOARD / ETD) · 출고(구매확인서 · 출고일) 하는 건
import { useMemo, useState } from 'react';
import { useSpaceData } from '../data/store';
import { TEAMS, teamLabel } from '../lib/team';
import { addDays, today, weekStart } from '../lib/date';
import { isDomesticExport, type Company, type Order } from '../types';
import { rateOn, toUsd, useFxRates, type FxTable } from '../lib/sales';

type Row = { key: string; team: string; date: string; co: string; color?: string; name: string; bundle?: string; f?: number; cur: string; k?: number; domestic: boolean; done?: boolean };

const SYM: Record<string, string> = { USD: '$', JPY: '¥', CNY: 'CN¥', EUR: '€', GBP: '£' };
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const md = (s: string) => `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))} (${DOW[new Date(`${s}T00:00:00`).getDay()]})`;
const money = (cur: string, n: number) => `${SYM[cur] ?? cur + ' '}${n.toLocaleString('en-US', { minimumFractionDigits: cur === 'JPY' ? 0 : 2, maximumFractionDigits: cur === 'JPY' ? 0 : 2 })}`;
const amt = (r: Row) => [r.f ? money(r.cur, r.f) : '', r.k ? `₩ ${Math.round(r.k).toLocaleString('en-US')}` : ''].filter(Boolean).join(' · ');

const latestUsd = (fx: FxTable) => {
  const ms = Object.keys(fx.USD ?? {}).sort();
  const m = ms[ms.length - 1];
  if (!m) return 0;
  const ds = Object.keys(fx.USD[m]).sort();
  return fx.USD[m][ds[ds.length - 1]] ?? 0;
};
const usdTxt = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const krwTxt = (n: number) => (n ? `₩${Math.round(n).toLocaleString('en-US')}` : '₩ —');

export default function NewsFeed() {
  const t1 = useSpaceData('1', ['orders', 'companies'], { recent: true });
  const t2 = useSpaceData('2', ['orders', 'companies'], { recent: true });
  const t3 = useSpaceData('3', ['orders', 'companies'], { recent: true });
  const sp = { '1': t1, '2': t2, '3': t3 } as const;
  const [wk, setWk] = useState(0); // 0 이번 주 · -1 지난주 · +1 다음 주
  const mon = addDays(weekStart(today()), wk * 7);
  const sun = addDays(mon, 6);
  const inWk = (d?: string) => !!d && d.slice(0, 10) >= mon && d.slice(0, 10) <= sun;

  // 달러로 (패킹스케줄 › 주간보고와 같은 계산): USD 그대로 · 원화 업체는 ERP 외화(USD)가 있으면 그대로, 없으면 원화 ÷ 그날 환율 · 다른 외화는 그날 환율로
  const allRows = (t: '1' | '2' | '3') => (sp[t].data.orders as Order[] | undefined) ?? [];
  const fxCurs = [...new Set(TEAMS.flatMap((t) => ((sp[t].data.companies as Company[] | undefined) ?? []).map((c) => (c.exportCurrency || 'USD').toUpperCase())))].filter((c) => c !== 'USD' && c !== 'KRW');
  const fxMonths = [...new Set([mon.slice(0, 7), sun.slice(0, 7), ...TEAMS.flatMap((t) => allRows(t).map((o) => (o.orderDate ?? '').slice(0, 7)).filter((m) => m >= addDays(mon, -120).slice(0, 7)))])].filter(Boolean);
  const fx: FxTable = useFxRates([...fxCurs, 'USD'], fxMonths);
  const usdOf = (r: Row) => {
    const day = r.date || today();
    if (r.cur === 'USD') return r.f ?? 0;
    if (r.cur === 'KRW') {
      if (r.f && r.f !== r.k) return r.f;
      const u = rateOn(fx, 'USD', day)?.rate ?? latestUsd(fx);
      return r.k && u ? r.k / u : 0;
    }
    return r.f ? (toUsd(fx, r.cur, r.f, day) ?? 0) : 0;
  };
  const sumUsd = (rows: Row[]) => rows.reduce((a, r) => a + usdOf(r), 0);
  const sumKrw = (rows: Row[]) => rows.reduce((a, r) => a + (r.k ?? 0), 0);

  const { news, outs } = useMemo(() => {
    const news: Row[] = [];
    const outs: Row[] = [];
    for (const t of TEAMS) {
      const cos = new Map(((sp[t].data.companies as Company[] | undefined) ?? []).map((c) => [c.id, c]));
      for (const o of (sp[t].data.orders as Order[] | undefined) ?? []) {
        if (!(o.realOrder || o.erp || o.outStatus)) continue; // 오픈 관리 창구(항목)는 빼고 실주문만
        const co = cos.get(o.companyId ?? '');
        const cur = (/^[A-Z]{3}$/i.test(o.fxCode ?? '') ? o.fxCode! : co?.exportCurrency || 'USD').toUpperCase();
        const domestic = isDomesticExport(co?.exportForm);
        const base = { team: t, co: co?.name ?? '', color: co?.color, name: o.name || o.storeCode || '', bundle: o.bundle?.name, f: o.amountForeign || undefined, cur, k: o.amountKRW || undefined, domestic };
        if (inWk(o.orderDate)) news.push({ ...base, key: `n${t}${o.id}`, date: o.orderDate!.slice(0, 10) });
        const ship = (o.bundle ? o.bundle.ship : o.ship) ?? {};
        const shipDate = (o.bundle?.shipDate || o.shipDate || '').slice(0, 10);
        const day = domestic ? shipDate : (ship.onBoardDate || ship.etd || '').slice(0, 10);
        const done = domestic ? !!o.shipped : !!ship.onBoard || (!!ship.onBoardDate && ship.onBoardDate.slice(0, 10) <= addDays(weekStart(today()), 6)); // ON BOARD 날짜가 이번 주 안이면 출항 (다음 주부터는 예정)
        if (inWk(day)) outs.push({ ...base, key: `o${t}${o.id}`, date: day, done });
      }
    }
    const by = (a: Row, b: Row) => a.date.localeCompare(b.date) || a.team.localeCompare(b.team) || a.co.localeCompare(b.co);
    return { news: news.sort(by), outs: outs.sort(by) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t1.data, t2.data, t3.data, mon]);

  const ready = t1.ready && t2.ready && t3.ready;
  // 묶음은 한 줄로 (묶음 이름 · 몇 건 · 합계), 날짜는 가장 이른 날
  type Item = { key: string; date: string; co: string; color?: string; title: string; n: number; rows: Row[]; done: boolean };
  const fold = (rows: Row[]): Item[] => {
    const m = new Map<string, Item>();
    for (const r of rows) {
      const k = r.bundle ? `b|${r.team}|${r.bundle}` : r.key;
      const it = m.get(k);
      if (it) {
        it.rows.push(r);
        it.n++;
        if (r.date < it.date) it.date = r.date;
        it.done = it.done && !!r.done;
      } else m.set(k, { key: k, date: r.date, co: r.co, color: r.color, title: r.bundle ? `📦 ${r.bundle}` : r.name, n: 1, rows: [r], done: !!r.done });
    }
    return [...m.values()].sort((x, y) => x.date.localeCompare(y.date));
  };
  const cols: { key: string; label: string; rows: Row[]; out?: boolean }[] = [
    { key: 'new', label: '🆕 새 주문', rows: news },
    // 출고: 구매확인서는 출고일 · 직수출은 출항(ON BOARD, 아직이면 ETD) 날짜 기준 — 한 칸에 같이
    { key: 'out', label: '🚚 출고', rows: outs, out: true },
  ];
  const Cell = ({ rows, out }: { rows: Row[]; out?: boolean }) => {
    const items = fold(rows);
    if (!items.length) return <span className="nf-none">{ready ? '—' : '…'}</span>;
    return (
      <ul className="nf-list">
        {items.map((it) => (
          <li key={it.key} title={it.rows.map((r) => `${r.name} ${amt(r)}`).join('\n') + `\n원화 ${krwTxt(sumKrw(it.rows))}`}>
            <span className="nf-date">{md(it.date).split(' ')[0]}</span>
            <span className="nf-name">
              <i style={{ background: it.color ?? '#bbb' }} />
              <b>{it.co}</b> {it.title}
              {!it.rows[0].domestic && <span className="nf-kind" title="직수출 — 출항 날짜 기준"> 🚢</span>}
              {it.n > 1 && <small> {it.n}건</small>}
            </span>
            <span className="nf-amt">{usdTxt(sumUsd(it.rows))}</span>
            {out && <span className={`nf-st ${it.done ? 'done' : ''}`}>{it.done ? '✓' : '예정'}</span>}
          </li>
        ))}
      </ul>
    );
  };

  return (
    <section className="section nf">
      <div className="section-head">
        <h2>📰 NEWS FEED</h2>
        <div className="nf-wk">
          <button type="button" onClick={() => setWk(wk - 1)} title="지난주">
            ‹
          </button>
          <b>
            {wk === 0 ? '이번 주' : wk === -1 ? '지난주' : wk === 1 ? '다음 주' : ''} {md(mon).split(' ')[0]} ~ {md(sun).split(' ')[0]}
          </b>
          <button type="button" onClick={() => setWk(wk + 1)} title="다음 주">
            ›
          </button>
          {wk !== 0 && (
            <button type="button" className="link small" onClick={() => setWk(0)}>
              이번 주로
            </button>
          )}
        </div>
      </div>
      <div className="nf-table">
        <div className="nf-row nf-head">
          <span />
          {cols.map((c) => (
            <span key={c.key}>
              {c.label} <b className="nf-n">{fold(c.rows).length}</b>
              {c.rows.length > 0 && (
                <em className="nf-sum">
                  <span>{usdTxt(sumUsd(c.rows))}</span>
                  <span className="nf-sum-k">{krwTxt(sumKrw(c.rows))}</span>
                </em>
              )}
            </span>
          ))}
        </div>
        {TEAMS.map((t) => (
          <div key={t} className="nf-row">
            <span className="nf-team">{teamLabel(t)}</span>
            {cols.map((c) => (
              <div key={c.key} className="nf-cell" data-l={c.label}>
                <Cell rows={c.rows.filter((r) => r.team === t)} out={c.out} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

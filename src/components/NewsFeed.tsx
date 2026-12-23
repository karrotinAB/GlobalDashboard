// 이사님 홈 › 📰 NEWS FEED: 이번 주(월~일) 1~3조
//   ① 새로 들어온 주문 (+금액)  ② 출항(직수출 · ON BOARD / ETD) · 출고(구매확인서 · 출고일) 하는 건
import { useMemo, useState } from 'react';
import { useSpaceData } from '../data/store';
import { TEAMS, teamLabel } from '../lib/team';
import { addDays, today, weekStart } from '../lib/date';
import { isDomesticExport, type Company, type Order } from '../types';

type Row = { key: string; team: string; date: string; co: string; color?: string; name: string; bundle?: string; f?: number; cur: string; k?: number; domestic: boolean; done?: boolean };

const SYM: Record<string, string> = { USD: '$', JPY: '¥', CNY: 'CN¥', EUR: '€', GBP: '£' };
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const md = (s: string) => `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))} (${DOW[new Date(`${s}T00:00:00`).getDay()]})`;
const money = (cur: string, n: number) => `${SYM[cur] ?? cur + ' '}${n.toLocaleString('en-US', { minimumFractionDigits: cur === 'JPY' ? 0 : 2, maximumFractionDigits: cur === 'JPY' ? 0 : 2 })}`;
const amt = (r: Row) => [r.f ? money(r.cur, r.f) : '', r.k ? `₩ ${Math.round(r.k).toLocaleString('en-US')}` : ''].filter(Boolean).join(' · ');
const sumOf = (rows: Row[]) => {
  const m = new Map<string, number>();
  let k = 0;
  for (const r of rows) {
    if (r.f) m.set(r.cur, (m.get(r.cur) ?? 0) + r.f);
    else if (r.k) k += r.k;
  }
  return [...[...m.entries()].map(([c, n]) => money(c, n)), k ? `₩ ${Math.round(k).toLocaleString('en-US')}` : ''].filter(Boolean).join(' · ');
};

/** 위 칸 합계: 외화(통화별) 와 원화를 둘 다 */
const sumBoth = (rows: Row[]) => {
  const m = new Map<string, number>();
  let k = 0;
  for (const r of rows) {
    if (r.f) m.set(r.cur, (m.get(r.cur) ?? 0) + r.f);
    if (r.k) k += r.k;
  }
  return { fx: [...m.entries()].map(([c, n]) => money(c, n)).join(' · '), krw: k ? `₩ ${Math.round(k).toLocaleString('en-US')}` : '' };
};

export default function NewsFeed() {
  const t1 = useSpaceData('1', ['orders', 'companies'], { recent: true });
  const t2 = useSpaceData('2', ['orders', 'companies'], { recent: true });
  const t3 = useSpaceData('3', ['orders', 'companies'], { recent: true });
  const sp = { '1': t1, '2': t2, '3': t3 } as const;
  const [wk, setWk] = useState(0); // 0 이번 주 · -1 지난주 · +1 다음 주
  const mon = addDays(weekStart(today()), wk * 7);
  const sun = addDays(mon, 6);
  const inWk = (d?: string) => !!d && d.slice(0, 10) >= mon && d.slice(0, 10) <= sun;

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
        const done = domestic ? !!o.shipped : !!(ship.onBoard || ship.onBoardDate);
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
    { key: 'exp', label: '🚢 직수출 · 출항', rows: outs.filter((r) => !r.domestic), out: true },
    { key: 'dom', label: '🚚 구매확인서 · 출고', rows: outs.filter((r) => r.domestic), out: true },
  ];
  const Cell = ({ rows, out }: { rows: Row[]; out?: boolean }) => {
    const items = fold(rows);
    if (!items.length) return <span className="nf-none">{ready ? '—' : '…'}</span>;
    return (
      <ul className="nf-list">
        {items.map((it) => (
          <li key={it.key} title={it.rows.map((r) => `${r.name} ${amt(r)}`).join('\n')}>
            <span className="nf-date">{md(it.date).split(' ')[0]}</span>
            <span className="nf-name">
              <i style={{ background: it.color ?? '#bbb' }} />
              <b>{it.co}</b> {it.title}
              {it.n > 1 && <small> {it.n}건</small>}
            </span>
            <span className="nf-amt">{sumOf(it.rows)}</span>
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
              {c.rows.length > 0 &&
                (() => {
                  const b = sumBoth(c.rows);
                  return (
                    <em className="nf-sum">
                      {b.fx && <span>{b.fx}</span>}
                      <span className="nf-sum-k">{b.krw || '₩ —'}</span>
                    </em>
                  );
                })()}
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

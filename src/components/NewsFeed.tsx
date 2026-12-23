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

export default function NewsFeed() {
  const t1 = useSpaceData('1', ['orders', 'companies']);
  const t2 = useSpaceData('2', ['orders', 'companies']);
  const t3 = useSpaceData('3', ['orders', 'companies']);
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
  const exp = outs.filter((r) => !r.domestic);
  const dom = outs.filter((r) => r.domestic);
  const List = ({ rows, kind }: { rows: Row[]; kind: 'new' | 'out' }) =>
    rows.length ? (
      <ul className="nf-list">
        {rows.map((r) => (
          <li key={r.key}>
            <span className="nf-date">{md(r.date)}</span>
            <span className="nf-team">{teamLabel(r.team)}</span>
            <span className="nf-co">
              <i style={{ background: r.color ?? '#bbb' }} />
              {r.co}
            </span>
            <span className="nf-name">
              {r.name}
              {r.bundle && <small> · 📦 {r.bundle}</small>}
            </span>
            <span className="nf-amt">{amt(r)}</span>
            {kind === 'out' && <span className={`nf-st ${r.done ? 'done' : ''}`}>{r.done ? (r.domestic ? '출고 ✓' : '출항 ✓') : '예정'}</span>}
          </li>
        ))}
      </ul>
    ) : (
      <p className="muted small nf-none">{ready ? '없어요' : '불러오는 중…'}</p>
    );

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
      <div className="nf-grid">
        <div className="nf-card">
          <h3>
            🆕 새로 들어온 주문 <span className="nf-n">{news.length}건</span>
            {news.length > 0 && <span className="nf-sum">{sumOf(news)}</span>}
          </h3>
          <List rows={news} kind="new" />
        </div>
        <div className="nf-card">
          <h3>
            🚢 출항 · 출고 <span className="nf-n">{outs.length}건</span>
          </h3>
          <div className="nf-sub">
            직수출 · 출항 <span className="nf-n">{exp.length}건</span>
            {exp.length > 0 && <span className="nf-sum">{sumOf(exp)}</span>}
          </div>
          <List rows={exp} kind="out" />
          <div className="nf-sub">
            구매확인서 · 출고 <span className="nf-n">{dom.length}건</span>
            {dom.length > 0 && <span className="nf-sum">{sumOf(dom)}</span>}
          </div>
          <List rows={dom} kind="out" />
        </div>
      </div>
    </section>
  );
}

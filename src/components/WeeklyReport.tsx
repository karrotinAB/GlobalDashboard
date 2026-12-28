/**
 * 📝 주간보고 mode (패킹스케줄 안)
 *  1) 이번 달 매출 정리 — 주문금액 · 패킹금액 · 출고금액 (업체별 합산)
 *  2) 금주 매출 정리 — 전주 업무(이번 주 발생) · 금주 업무(다음 주 출고 예정)
 *  구매확인서 업체는 매장 나라(거래처 정보 NATION)가 둘 이상이면 「업체 (나라)」로 나눠 씀
 *  외화는 모두 USD 로 (USD 아닌 외화 · 원화 업체는 그날 환율로 바꿈)
 */
import { useMemo, useState } from 'react';
import { TEAMS } from '../lib/team';
import { rateOn, toUsd, useFxRates, type FxTable } from '../lib/sales';

export type RepRow = {
  id: string;
  team?: string;
  coName: string;
  storeCode: string;
  storeName: string;
  nation: string; // 거래처 정보 NATION
  nick: string; // 거래처 정보 STORE_NICK_NAME (업체 약자)
  domestic: boolean; // 구매확인서 · 특판
  cur: string;
  stage: number; // 1 주문 · 2 패킹 · 3 출고
  orderDate: string;
  packDone?: string;
  outDay?: string; // 출고(직수출=출항 · 구매확인서=출고) 된 날
  plannedOut?: string; // 출고 예정일
  f?: number; // 외화
  k?: number; // 원화
  bundle?: string;
};

const SYM: Record<string, string> = { USD: '$', JPY: '¥', CNY: 'CN¥', EUR: '€', GBP: '£' };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const md = (s?: string) => (s ? `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}` : '');
const won = (n: number) => (n ? `₩ ${Math.round(n).toLocaleString('en-US')}` : '');
const fxStr = (m: Map<string, number>) =>
  [...m.entries()]
    .filter(([, n]) => n)
    .map(([c, n]) => `${SYM[c] ?? c + ' '}${n.toLocaleString('en-US', { minimumFractionDigits: c === 'JPY' ? 0 : 2, maximumFractionDigits: c === 'JPY' ? 0 : 2 })}`)
    .join(' · ');

type Group = { label: string; dates: string[]; krw: number; fx: Map<string, number>; bundles: Set<string>; obd: string[]; bObd: Map<string, string[]> };

const latestUsd = (fx: FxTable) => {
  const ms = Object.keys(fx.USD ?? {}).sort();
  const m = ms[ms.length - 1];
  if (!m) return 0;
  const ds = Object.keys(fx.USD[m]).sort();
  return fx.USD[m][ds[ds.length - 1]] ?? 0;
};

export default function WeeklyReport({ rows, team, setTeam }: { rows: RepRow[]; team: string; setTeam: (t: string) => void }) {
  const [msg, setMsg] = useState('');

  const now = new Date();
  const today = iso(now);
  // 주간보고 한 주 = 토 ~ 금 (전주 업무: 지난 토 ~ 이번 금 · 금주 업무: 이번 토 ~ 다음 금)
  const back = (now.getDay() + 1) % 7; // 토=0
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
  const wkFrom = iso(mon);
  const wkTo = iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6));
  const nxFrom = iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 7));
  const nxTo = iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 13));
  const month = today.slice(0, 7);
  const mNo = now.getMonth() + 1;

  // 나라: 거래처 정보 NATION · 구매확인서 업체 매장 나라가 둘 이상일 때만 「업체 (나라)」로 나눔
  const nationOf = (r: RepRow) => (r.nation || '').trim();
  const multi = new Set<string>();
  {
    const seen = new Map<string, Set<string>>();
    for (const r of rows) {
      if (!r.domestic) continue;
      const n = nationOf(r);
      if (!n) continue;
      const s = seen.get(r.coName) ?? new Set<string>();
      s.add(n);
      seen.set(r.coName, s);
    }
    seen.forEach((s, co) => s.size > 1 && multi.add(co));
  }
  // 외화 → USD (그날 환율): USD 업체는 그대로 · 다른 외화는 바꿈 · 원화 업체는 ERP 외화(USD)가 있으면 그대로, 없으면 원화를 달러로
  const curs = [...new Set(rows.map((r) => r.cur).filter((c) => c !== 'USD' && c !== 'KRW'))];
  const months = [...new Set([month, ...rows.flatMap((r) => [r.orderDate, r.outDay, r.packDone, r.plannedOut]).filter(Boolean).map((d) => d!.slice(0, 7))])];
  const fx: FxTable = useFxRates([...curs, 'USD'], months);
  const usdOf = (r: RepRow, d?: string) => {
    const day = (d || r.orderDate || today).slice(0, 10);
    if (r.cur === 'USD') return r.f ?? 0;
    if (r.cur === 'KRW') {
      if (r.f && r.f !== r.k) return r.f;
      const u = rateOn(fx, 'USD', day)?.rate ?? latestUsd(fx);
      return r.k && u ? r.k / u : 0;
    }
    return r.f ? toUsd(fx, r.cur, r.f, day) ?? null : 0;
  };
  // 업체 풀네임: ERP 매장 이름(STORE_NAME) — 업체 매장이 여러 개면 매장 이름들의 공통 앞부분 · 없으면 업체 설정 이름
  const fullName = useMemo(() => {
    const by = new Map<string, Set<string>>();
    for (const r of rows) {
      const n = r.storeName.trim();
      if (!n) continue;
      const s = by.get(r.coName) ?? new Set<string>();
      s.add(n);
      by.set(r.coName, s);
    }
    const out = new Map<string, string>();
    by.forEach((set, co) => {
      const list = [...set];
      let pre = list[0];
      for (const n of list) while (pre && !n.startsWith(pre)) pre = pre.slice(0, -1);
      pre = pre.replace(/[\s\-_(/·.,]+$/, '').trim();
      out.set(co, list.length === 1 ? list[0] : pre.length >= 2 ? pre : '');
    });
    return out;
  }, [rows]);
  const labelOf = (r: RepRow) => {
    const base = (fullName.get(r.coName) || r.coName).trim() || '(업체 없음)';
    const c = r.domestic ? nationOf(r) : '';
    return c && multi.has(r.coName) ? `${base} (${c})` : base;
  };
  const outOf = (r: RepRow) => r.outDay || r.plannedOut;
  const group = (list: RepRow[], dateOf: (r: RepRow) => string | undefined, withObd = false) => {
    const m = new Map<string, Group>();
    for (const r of list) {
      const l = labelOf(r);
      const g: Group = m.get(l) ?? { label: l, dates: [], krw: 0, fx: new Map<string, number>(), bundles: new Set<string>(), obd: [], bObd: new Map<string, string[]>() };
      const d = dateOf(r);
      if (d) g.dates.push(d.slice(0, 10));
      g.krw += r.k ?? 0;
      const u = usdOf(r, d);
      if (u) g.fx.set('USD', (g.fx.get('USD') ?? 0) + u);
      else if (u === null && r.f) g.fx.set(r.cur, (g.fx.get(r.cur) ?? 0) + r.f); // 환율이 아직 없으면 원래 외화 그대로 (예: €)
      if (r.bundle) g.bundles.add(r.bundle);
      // 직수출: ON BOARD 날짜 (출항했으면 그날 · 아직이면 잡힌 ETD)
      const ob = outOf(r);
      if (withObd && !r.domestic && ob) {
        // 묶음이면 그 묶음 옆에 · 묶음 아니면 맨 앞에
        if (r.bundle) g.bObd.set(r.bundle, [...(g.bObd.get(r.bundle) ?? []), ob.slice(0, 10)]);
        else g.obd.push(ob.slice(0, 10));
      }
      m.set(l, g);
    }
    return [...m.values()].sort((a, b) => b.krw - a.krw || a.label.localeCompare(b.label, 'ko'));
  };

  const sec = useMemo(() => {
    // 출고: 출고(출항)한 날, 아직이면 출고 예정일(직수출 ON BOARD · ETD / 구매확인서 관리부 출고일) — 그 날짜가 이번 주(금)까지면 출고로 봄
    const isOut = (r: RepRow) => {
      const d = outOf(r);
      return d ? d.slice(0, 10) <= wkTo : r.stage === 3;
    };
    const notOut = rows.filter((r) => !isOut(r) && r.orderDate <= wkTo);
    const ordered = notOut.filter((r) => !r.packDone); // 아직 패킹 안 된 주문 전부 (지난 달 주문도)
    const packed = notOut.filter((r) => !!r.packDone);
    const out = rows.filter((r) => isOut(r) && (outOf(r) ?? '').slice(0, 7) === month);
    const inWk = (d?: string) => !!d && d.slice(0, 10) >= wkFrom && d.slice(0, 10) <= wkTo;
    return {
      ordered: group(ordered, (r) => r.orderDate),
      packed: group(packed, (r) => r.orderDate, true),
      out: group(out, outOf),
      wkOrder: group(rows.filter((r) => inWk(r.orderDate)), (r) => r.orderDate, true),
      wkPack: group(rows.filter((r) => inWk(r.packDone)), (r) => r.packDone, true),
      wkOut: group(rows.filter((r) => isOut(r) && inWk(outOf(r))), outOf, true),
      next: group(
        rows.filter((r) => !isOut(r) && !!outOf(r) && outOf(r)!.slice(0, 10) >= nxFrom && outOf(r)!.slice(0, 10) <= nxTo),
        outOf,
        true,
      ),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, fx, fullName, wkFrom, wkTo, nxFrom, nxTo, month]);

  const range = (ds: string[]) => {
    if (!ds.length) return '';
    const s = [...ds].sort();
    return s[0] === s[s.length - 1] ? md(s[0]) : `${md(s[0])}~${md(s[s.length - 1])}`;
  };
  /** 출고 · 출항: 날짜마다 따로, 이어진 날만 '~' 로 (예: 12/2, 12/8~12/10, 12/27) */
  const runs = (ds: string[]) => {
    const s = [...new Set(ds.map((d) => d.slice(0, 10)))].sort();
    const out: string[] = [];
    for (let i = 0; i < s.length; ) {
      let j = i;
      while (j + 1 < s.length && Date.parse(s[j + 1]) - Date.parse(s[j]) === 86400000) j++;
      out.push(i === j ? md(s[i]) : `${md(s[i])}~${md(s[j])}`);
      i = j + 1;
    }
    return out.join(', ');
  };
  const total = (gs: Group[]) => {
    const fx = new Map<string, number>();
    let krw = 0;
    for (const g of gs) {
      krw += g.krw;
      g.fx.forEach((n, c) => fx.set(c, (fx.get(c) ?? 0) + n));
    }
    return { krw, fx };
  };

  const copy = async (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const html = el.outerHTML;
    const text = [...el.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => (c as HTMLElement).innerText).join('\t')).join('\n');
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
    } catch {
      await navigator.clipboard.writeText(text);
    }
    setMsg('복사했어요 · 엑셀/메일에 붙여넣기');
    setTimeout(() => setMsg(''), 1800);
  };

  type Part = { name: string; gs: Group[] };
  const B = { border: '1px solid #ccc' } as const;
  const H = { background: '#efe7e4', border: '1px solid #ccc' } as const;
  /** 표 하나: parts 가 여럿이면 맨 앞에 '구분' 칸 (주문 · 패킹 완료 · 출고를 한 표에) */
  const Table = ({ id, title, gs, parts, dateLabel }: { id: string; title: string; gs?: Group[]; parts?: Part[]; dateLabel: string }) => {
    const ps = parts ?? [{ name: '', gs: gs ?? [] }];
    const multi = !!parts;
    const shown = multi ? ps.filter((p) => p.gs.length) : ps;
    const t = total(ps.flatMap((p) => p.gs));
    const cols = multi ? 6 : 5;
    return (
      <div className="wr-block">
        <div className="wr-h">
          <b>{title}</b>
          {!multi && (
            <span className="wr-tot">
              {fxStr(t.fx) && <b>{fxStr(t.fx)}</b>}
              {t.krw ? <b>{won(t.krw)}</b> : null}
            </span>
          )}
          <button type="button" className="wr-copy" onClick={() => void copy(id)}>
            📋 복사
          </button>
        </div>
        <table className="wr-t" id={id}>
          <thead>
            <tr>
              {multi && <th style={H} className="c-kind">구분</th>}
              <th style={H} className="c-co">업체</th>
              <th style={H} className="c-d">{dateLabel}</th>
              <th style={H} className="c-f">외화</th>
              <th style={H} className="c-k">원화</th>
              <th style={H}>비고</th>
            </tr>
          </thead>
          <tbody>
            {shown.every((p) => !p.gs.length) && (
              <tr>
                <td colSpan={cols} className="wr-empty" style={B}>
                  없음
                </td>
              </tr>
            )}
            {shown.map((p) =>
              p.gs.map((g, gi) => (
                <tr key={p.name + g.label} className={multi && gi === 0 ? 'wr-first' : ''}>
                  {multi && gi === 0 && (
                    <td rowSpan={p.gs.length} className="wr-kind" style={{ ...B, background: '#faf6f4', fontWeight: 600 }}>
                      {p.name}
                    </td>
                  )}
                  <td style={B}>{g.label}</td>
                  <td style={B}>{/출고/.test(dateLabel) ? runs(g.dates) : range(g.dates)}</td>
                  <td className="r" style={{ ...B, textAlign: 'right' }}>
                    {fxStr(g.fx)}
                  </td>
                  <td className="r" style={{ ...B, textAlign: 'right' }}>
                    {won(g.krw)}
                  </td>
                  <td style={B}>{[...(g.obd.length ? [`(출항 ${runs(g.obd)})`] : []), ...[...g.bundles].map((b) => (g.bObd.get(b)?.length ? `${b} (출항 ${runs(g.bObd.get(b)!)})` : b))].join(', ')}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="wr">
      <div className="card toolbar wr-bar">
        <select value={team} onChange={(e) => setTeam(e.target.value)}>
          <option value="">전체 조</option>
          {TEAMS.map((t) => (
            <option key={t} value={t}>
              {t}조
            </option>
          ))}
        </select>
        <span className="muted small">
          이번 주 {md(wkFrom)}~{md(wkTo)} · 다음 주 {md(nxFrom)}~{md(nxTo)}
        </span>
        <span style={{ flex: 1 }} />
        {msg && <span className="wr-msg">{msg}</span>}
      </div>

      <section className="wr-card">
        <h3 className="wr-sec">1) {mNo}월 매출 정리</h3>
        <Table id="wr-ord" title={`1. 총 주문 금액 (${md(wkTo)}까지 주문 · 아직 패킹 전)`} gs={sec.ordered} dateLabel="주문일" />
        <Table id="wr-pack" title="2. 총 패킹 금액 (패킹 완료 · 아직 출고 전)" gs={sec.packed} dateLabel="주문일" />
        <Table id="wr-out" title={`3. 총 출고 금액 (${mNo}월 출고 · 직수출=출항 / 구매확인서=출고 · ${md(wkTo)}까지 예정일 포함)`} gs={sec.out} dateLabel="출고일" />
      </section>

      <section className="wr-card">
        <h3 className="wr-sec">2) 금주 매출 정리</h3>
        <Table
          id="wr-wk"
          title={`1. 전주 업무 (${md(wkFrom)}~${md(wkTo)})`}
          parts={[
            { name: '주문', gs: sec.wkOrder },
            { name: '패킹 완료', gs: sec.wkPack },
            { name: '출고', gs: sec.wkOut },
          ]}
          dateLabel="날짜"
        />
        <Table id="wr-nx" title={`2. 금주 업무 (${md(nxFrom)}~${md(nxTo)} 출고 예정)`} gs={sec.next} dateLabel="출고 예정일" />
      </section>
    </div>
  );
}

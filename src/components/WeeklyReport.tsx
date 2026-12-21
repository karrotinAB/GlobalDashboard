/**
 * 📝 주간보고 mode (패킹스케줄 안)
 *  1) 이번 달 매출 정리 — 주문금액 · 패킹금액 · 출고금액 (업체별 합산)
 *  2) 금주 매출 정리 — 전주 업무(이번 주 발생) · 금주 업무(다음 주 출고 예정)
 *  구매확인서 업체 중 나라별로 나눠 써야 하는 곳은 매장코드마다 나라를 적어 두면 따로 묶임 (reportConfig/storeCountry)
 */
import { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';
import { TEAMS } from '../lib/team';

export type RepRow = {
  id: string;
  team?: string;
  coName: string;
  storeCode: string;
  storeName: string;
  nation: string; // 거래처 정보 NATION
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
const LOCAL = 'gd:storeCountry';
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const md = (s?: string) => (s ? `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}` : '');
const won = (n: number) => (n ? `₩ ${Math.round(n).toLocaleString('en-US')}` : '');
const fxStr = (m: Map<string, number>) =>
  [...m.entries()]
    .filter(([, n]) => n)
    .map(([c, n]) => `${SYM[c] ?? c + ' '}${n.toLocaleString('en-US', { minimumFractionDigits: c === 'JPY' ? 0 : 2, maximumFractionDigits: c === 'JPY' ? 0 : 2 })}`)
    .join(' · ');

/** 매장코드 → 나라 (구매확인서 업체 나눠 쓰기) */
function useStoreCountry(): [Record<string, string>, (m: Record<string, string>) => Promise<void>] {
  const [map, setMap] = useState<Record<string, string>>({});
  useEffect(() => {
    if (DATA_MODE === 'local') {
      try {
        setMap(JSON.parse(localStorage.getItem(LOCAL) || '{}'));
      } catch {
        /* 없으면 빈 칸 */
      }
      return;
    }
    return onSnapshot(
      doc(db, 'reportConfig', 'storeCountry'),
      (d) => setMap((d.data()?.map as Record<string, string>) ?? {}),
      () => {},
    );
  }, []);
  const save = async (m: Record<string, string>) => {
    const clean = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    setMap(clean);
    if (DATA_MODE === 'local') {
      localStorage.setItem(LOCAL, JSON.stringify(clean));
      return;
    }
    await setDoc(doc(db, 'reportConfig', 'storeCountry'), { map: clean });
  };
  return [map, save];
}

type Group = { label: string; dates: string[]; krw: number; fx: Map<string, number>; bundles: Set<string> };

export default function WeeklyReport({ rows, team, setTeam }: { rows: RepRow[]; team: string; setTeam: (t: string) => void }) {
  const [country, saveCountry] = useStoreCountry();
  const [setup, setSetup] = useState(false);
  const [msg, setMsg] = useState('');

  const now = new Date();
  const today = iso(now);
  const dow = (now.getDay() + 6) % 7; // 월=0
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow);
  const wkFrom = iso(mon);
  const wkTo = iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6));
  const nxFrom = iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 7));
  const nxTo = iso(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 13));
  const month = today.slice(0, 7);
  const mNo = now.getMonth() + 1;

  // 나라: 직접 적은 것 > 거래처 정보 NATION · 구매확인서 업체 매장 나라가 둘 이상일 때만 「업체 (나라)」로 나눔
  const nationOf = (r: RepRow) => (country[r.storeCode] || r.nation || '').trim();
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
  const labelOf = (r: RepRow) => {
    const m = /\(([^)]+)\)\s*$/.exec(r.coName);
    const base = (m ? m[1] : r.coName).trim() || '(업체 없음)';
    const c = r.domestic ? nationOf(r) : '';
    return c && (multi.has(r.coName) || country[r.storeCode]) ? `${base} (${c})` : base;
  };
  const group = (list: RepRow[], dateOf: (r: RepRow) => string | undefined) => {
    const m = new Map<string, Group>();
    for (const r of list) {
      const l = labelOf(r);
      const g: Group = m.get(l) ?? { label: l, dates: [], krw: 0, fx: new Map<string, number>(), bundles: new Set<string>() };
      const d = dateOf(r);
      if (d) g.dates.push(d.slice(0, 10));
      g.krw += r.k ?? 0;
      if (r.f && r.cur !== 'KRW') g.fx.set(r.cur, (g.fx.get(r.cur) ?? 0) + r.f);
      if (r.bundle) g.bundles.add(r.bundle);
      m.set(l, g);
    }
    return [...m.values()].sort((a, b) => b.krw - a.krw || a.label.localeCompare(b.label, 'ko'));
  };

  const sec = useMemo(() => {
    const ordered = rows.filter((r) => r.stage === 1 && r.orderDate <= wkTo);
    const packed = rows.filter((r) => r.stage === 2 && r.orderDate <= wkTo);
    const out = rows.filter((r) => r.stage === 3 && (r.outDay ?? '').slice(0, 7) === month);
    const inWk = (d?: string) => !!d && d.slice(0, 10) >= wkFrom && d.slice(0, 10) <= wkTo;
    return {
      ordered: group(ordered, (r) => r.orderDate),
      packed: group(packed, (r) => r.orderDate),
      out: group(out, (r) => r.outDay),
      wkOrder: group(rows.filter((r) => inWk(r.orderDate)), (r) => r.orderDate),
      wkPack: group(rows.filter((r) => inWk(r.packDone)), (r) => r.packDone),
      wkOut: group(rows.filter((r) => r.stage === 3 && inWk(r.outDay)), (r) => r.outDay),
      next: group(
        rows.filter((r) => r.stage !== 3 && !!r.plannedOut && r.plannedOut.slice(0, 10) >= nxFrom && r.plannedOut.slice(0, 10) <= nxTo),
        (r) => r.plannedOut,
      ),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, country, wkFrom, wkTo, nxFrom, nxTo, month]);

  const range = (ds: string[]) => {
    if (!ds.length) return '';
    const s = [...ds].sort();
    return s[0] === s[s.length - 1] ? md(s[0]) : `${md(s[0])}~${md(s[s.length - 1])}`;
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

  const Table = ({ id, title, gs, dateLabel }: { id: string; title: string; gs: Group[]; dateLabel: string }) => {
    const t = total(gs);
    return (
      <div className="wr-block">
        <div className="wr-h">
          <b>{title}</b>
          <span className="wr-tot">
            {fxStr(t.fx) && <b>{fxStr(t.fx)}</b>}
            {t.krw ? <b>{won(t.krw)}</b> : null}
          </span>
          <button type="button" className="wr-copy" onClick={() => void copy(id)}>
            📋 복사
          </button>
        </div>
        <table className="wr-t" id={id}>
          <thead>
            <tr>
              <th style={{ background: '#efe7e4', border: '1px solid #ccc' }}>업체</th>
              <th style={{ background: '#efe7e4', border: '1px solid #ccc' }}>{dateLabel}</th>
              <th style={{ background: '#efe7e4', border: '1px solid #ccc' }}>외화</th>
              <th style={{ background: '#efe7e4', border: '1px solid #ccc' }}>원화</th>
              <th style={{ background: '#efe7e4', border: '1px solid #ccc' }}>비고</th>
            </tr>
          </thead>
          <tbody>
            {gs.length === 0 && (
              <tr>
                <td colSpan={5} className="wr-empty" style={{ border: '1px solid #ccc' }}>
                  없음
                </td>
              </tr>
            )}
            {gs.map((g) => (
              <tr key={g.label}>
                <td style={{ border: '1px solid #ccc' }}>{g.label}</td>
                <td style={{ border: '1px solid #ccc' }}>{range(g.dates)}</td>
                <td className="r" style={{ border: '1px solid #ccc', textAlign: 'right' }}>
                  {fxStr(g.fx)}
                </td>
                <td className="r" style={{ border: '1px solid #ccc', textAlign: 'right' }}>
                  {won(g.krw)}
                </td>
                <td style={{ border: '1px solid #ccc' }}>{[...g.bundles].join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  // 나라 나누기 설정: 구매확인서 매장 목록
  const domStores = useMemo(() => {
    const m = new Map<string, { code: string; name: string; co: string; nation: string }>();
    for (const r of rows) if (r.domestic && r.storeCode && !m.has(r.storeCode)) m.set(r.storeCode, { code: r.storeCode, name: r.storeName, co: r.coName, nation: r.nation });
    return [...m.values()].sort((a, b) => a.co.localeCompare(b.co, 'ko') || a.code.localeCompare(b.code));
  }, [rows]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  useEffect(() => setDraft(country), [country, setup]);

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
        <button type="button" className={`wr-setup-btn ${setup ? 'on' : ''}`} onClick={() => setSetup(!setup)}>
          🌏 나라 나누기 설정
        </button>
      </div>

      {setup && (
        <div className="card wr-setup">
          <p className="muted small">나라는 거래처 정보(NATION)에서 자동으로 와요. 한 업체에 나라가 둘 이상이면 「업체 (나라)」로 나눠 써요. 틀렸거나 비어 있는 매장만 여기 적으면 그걸 먼저 써요.</p>
          <div className="wr-setup-list">
            {domStores.length === 0 && <span className="muted small">구매확인서 주문이 없어요</span>}
            {domStores.map((s) => (
              <label key={s.code}>
                <span className="wr-s-co">{s.co}</span>
                <span className="wr-s-name">
                  {s.name || '-'} <small className="muted">{s.code}</small>
                </span>
                <input value={draft[s.code] ?? ''} placeholder={s.nation || '나라 (예: 미국)'} onChange={(e) => setDraft({ ...draft, [s.code]: e.target.value })} />
              </label>
            ))}
          </div>
          <div className="wr-setup-act">
            <button
              type="button"
              className="primary"
              onClick={() =>
                void saveCountry(draft)
                  .then(() => setMsg('저장했어요'))
                  .catch(() => setMsg('저장 못 했어요 (권한)'))
              }
            >
              저장
            </button>
          </div>
        </div>
      )}

      <h3 className="wr-sec">1) {mNo}월 매출 정리</h3>
      <Table id="wr-ord" title={`1. 총 주문 금액 (${md(wkTo)}까지 주문 · 아직 패킹 전)`} gs={sec.ordered} dateLabel="주문일" />
      <Table id="wr-pack" title="2. 총 패킹 금액 (패킹 완료 · 아직 출고 전)" gs={sec.packed} dateLabel="주문일" />
      <Table id="wr-out" title={`3. 총 출고 금액 (${mNo}월 출고 · 직수출=출항 / 구매확인서=출고)`} gs={sec.out} dateLabel="출고일" />

      <h3 className="wr-sec">2) 금주 매출 정리</h3>
      <h4 className="wr-sub">1. 전주 업무 ({md(wkFrom)}~{md(wkTo)})</h4>
      <Table id="wr-wo" title="주문" gs={sec.wkOrder} dateLabel="주문일" />
      <Table id="wr-wp" title="패킹 완료" gs={sec.wkPack} dateLabel="패킹 완료일" />
      <Table id="wr-wx" title="출고 (직수출=출항 / 구매확인서=출고)" gs={sec.wkOut} dateLabel="출고일" />
      <h4 className="wr-sub">2. 금주 업무 ({md(nxFrom)}~{md(nxTo)} 출고 예정)</h4>
      <Table id="wr-nx" title="출고 예정 (직수출=ETD / 구매확인서=출고일)" gs={sec.next} dateLabel="출고 예정일" />
    </div>
  );
}

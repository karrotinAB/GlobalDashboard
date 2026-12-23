// 무역사무 › 🚚 출고 관리 › 🔗 주문 묶기
//   조(1 · 2 · 3) → 업체 → 그 업체 진행 중 주문을 골라 같이 출고로 묶기 · 묶음에서 빼기
//   저장: 그 조 주문 문서의 bundle 만 (조원 주문 관리에도 바로 묶여서 보임)
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { deleteField, doc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE, useSpaceData } from '../data/store';
import { physName, TEAMS } from '../lib/team';
import { pickColor, uid } from '../lib/date';
import { fmtFX, fmtKRW } from './OrderCells';
import type { Company, Order, OrderBundle, ShipLog } from '../types';
import { useAccess } from './AuthGate';

const COLORS = ['#c0587a', '#4f7cae', '#d08a2e', '#5f8a4e', '#8e5a8a', '#3f8f8a', '#b5543c', '#7a6a4f'];
const TEAM_KEY = 'gd:tbundleTeam';

export default function TradeBundler({ tabs }: { tabs?: ReactNode }) {
  const [team, setTeamS] = useState<string>(() => {
    try {
      return localStorage.getItem(TEAM_KEY) || '1';
    } catch {
      return '1';
    }
  });
  const setTeam = (t: string) => {
    setTeamS(t);
    setCo('');
    setSel(new Set());
    try {
      localStorage.setItem(TEAM_KEY, t);
    } catch {
      /* 무시 */
    }
  };
  const [showDone, setShowDone] = useState(false);
  const sp = useSpaceData(team, ['orders', 'companies'], { recent: !showDone }); // '완료 · 출고된 주문도' 를 켜면 옛날 주문까지
  const [patched, setPatched] = useState<Record<string, Order>>({});
  const orders = useMemo(() => ((sp.data.orders as Order[] | undefined) ?? []).map((o) => patched[`${team}|${o.id}`] ?? o), [sp.data.orders, patched, team]);
  const companies = (sp.data.companies as Company[] | undefined) ?? [];
  const coName = (id?: string) => companies.find((c) => c.id === id)?.name ?? '업체 없음';
  // 패킹스케줄 ↗ 로 오면 그 업체 · 주문을 바로 (한 번만)
  const [co, setCo] = useState(() => {
    try {
      const v = localStorage.getItem('gd:tbundleCo') ?? '';
      localStorage.removeItem('gd:tbundleCo');
      return v;
    } catch {
      return '';
    }
  });
  const [focusId] = useState(() => {
    try {
      const v = localStorage.getItem('gd:tbundleFocus') ?? '';
      localStorage.removeItem('gd:tbundleFocus');
      return v;
    } catch {
      return '';
    }
  });
  const [q, setQ] = useState('');
  // ↗ 로 온 주문이 이미 출고 · 완료면 '완료 · 출고된 주문도' 를 켜 둠
  const focusOrder = orders.find((o) => o.id === focusId);
  const focusHidden = !!focusOrder && (focusOrder.closed || focusOrder.shipped);
  useEffect(() => {
    if (focusHidden) setShowDone(true);
  }, [focusHidden]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [name, setName] = useState('');
  // 📜 기록 (관리자만 보임): 무역사무가 묶기 · 이름 바꾸기 · 빼기를 하면 그 묶음 출고 관리 기록에 한 줄
  const acc = useAccess();
  const by = acc.accountName || acc.email.split('@')[0] || '알 수 없음';
  const byRole = acc.role === 'trade' ? '무역사무' : acc.role === 'admin' ? '관리자' : '조원';
  const withLog = (b: OrderBundle, whats: string[]): OrderBundle => {
    if (!whats.length) return b;
    const at = new Date().toISOString();
    const log: ShipLog[] = [...(b.ship?.log ?? []), ...whats.map((what) => ({ at, by, role: byRole, what, admin: true }))].slice(-200);
    return { ...b, ship: { ...(b.ship ?? {}), log } };
  };
  const short = (os: Order[]) => os.map((o) => o.name).slice(0, 4).join(', ') + (os.length > 4 ? ` 외 ${os.length - 4}개` : '');
  const [msg, setMsg] = useState('');

  const live = (o: Order) => showDone || (!o.closed && !o.shipped);
  // 업체별 진행 중 주문 수
  const coList = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of orders) if (live(o)) m.set(o.companyId ?? '', (m.get(o.companyId ?? '') ?? 0) + 1);
    return [...m.entries()].map(([id, n]) => ({ id, n, name: coName(id) })).sort((a, b) => a.name.localeCompare(b.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, companies, showDone]);
  const coShown = coList.filter((c) => !q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase()));
  const list = orders.filter((o) => (o.companyId ?? '') === co && live(o)).sort((a, b) => (b.orderDate ?? '').localeCompare(a.orderDate ?? '') || a.name.localeCompare(b.name));
  // 묶음끼리 모아서 (묶음 먼저 · 그다음 묶음 아닌 주문)
  const units = useMemo(() => {
    const m = new Map<string, Order[]>();
    const singles: Order[] = [];
    for (const o of list) {
      if (o.bundle) m.set(o.bundle.id, [...(m.get(o.bundle.id) ?? []), o]);
      else singles.push(o);
    }
    return [...[...m.values()].map((os) => ({ bundle: os[0].bundle!, orders: os })), ...singles.map((o) => ({ bundle: undefined, orders: [o] }))];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.map((o) => `${o.id}:${o.bundle?.id ?? ''}`).join(',')]);
  const picked = list.filter((o) => sel.has(o.id));
  const toggle = (ids: string[]) =>
    setSel((p) => {
      const n = new Set(p);
      const all = ids.every((id) => n.has(id));
      ids.forEach((id) => (all ? n.delete(id) : n.add(id)));
      return n;
    });

  const write = async (next: Order[]) => {
    setPatched((p) => ({ ...p, ...Object.fromEntries(next.map((o) => [`${team}|${o.id}`, o])) }));
    if (DATA_MODE === 'local') {
      const key = team === '2' ? 'global-dashboard:v3' : `global-dashboard:v3:t${team}`;
      const all = JSON.parse(localStorage.getItem(key) ?? '{}');
      all.orders = (all.orders ?? []).map((x: Order) => {
        const n = next.find((o) => o.id === x.id);
        return n ? { ...x, bundle: n.bundle } : x;
      });
      localStorage.setItem(key, JSON.stringify(all));
      return;
    }
    const b = writeBatch(db);
    for (const o of next) b.update(doc(db, physName('orders', team), o.id), { bundle: o.bundle ? JSON.parse(JSON.stringify(o.bundle)) : deleteField() });
    await b.commit();
  };
  const run = async (f: () => Promise<void>, done: string) => {
    setMsg('저장 중…');
    try {
      await f();
      setSel(new Set());
      setName('');
      setMsg(done);
    } catch (e) {
      setMsg(`못 저장했어요: ${e instanceof Error ? e.message : String(e)} (서버 규칙을 새로 올렸는지 확인 — deploy.bat)`);
    }
  };
  const bundleIt = () => {
    if (picked.length < 1) return;
    // 고른 것 중 묶음이 있으면 그 묶음으로 (여러 묶음이면 첫 묶음으로 합침) · 없으면 새 묶음
    const existing = picked.find((o) => o.bundle)?.bundle;
    const used = orders.map((o) => o.bundle?.color);
    const free = COLORS.filter((c) => !used.includes(c));
    const nm = name.trim();
    const base: OrderBundle = existing
      ? { ...existing, ...(nm ? { name: nm } : {}) }
      : { id: uid(), color: free.length ? free[Math.floor(Math.random() * free.length)] : pickColor(used), ...(nm ? { name: nm } : {}) };
    // 합쳐지는 다른 묶음의 주문도 같이 옮김 · 이미 그 묶음에 있던 주문도 같이 (기록 · 이름이 모든 주문에 똑같이)
    const merging = new Set(picked.map((o) => o.bundle?.id).filter((x) => x && x !== base.id));
    const moving = orders.filter((o) => sel.has(o.id) || (o.bundle && merging.has(o.bundle.id)) || (existing && o.bundle?.id === existing.id));
    const added = moving.filter((o) => o.bundle?.id !== base.id);
    const whats: string[] = [];
    if (!existing) whats.push(`🔗 새 묶음${nm ? ` '${nm}'` : ''} 만들어 묶음 · ${short(moving)}`);
    else {
      if (nm && nm !== (existing.name ?? '')) whats.push(`✏️ 묶음 이름 '${existing.name || '묶음'}' → '${nm}'`);
      if (added.length) whats.push(`🔗 묶음에 더함 · ${short(added)}`);
    }
    const target = withLog(base, whats);
    void run(() => write(moving.map((o) => ({ ...o, bundle: target }))), `${moving.length}개 주문을 '${target.name || '묶음'}'으로 묶었어요`);
  };
  const unbundle = () => {
    const out = picked.filter((o) => o.bundle);
    if (!out.length) return;
    // 남는 주문들의 묶음에 '뺌' 기록 (관리자만 보임)
    const outIds = new Set(out.map((o) => o.id));
    const stay: Order[] = [];
    for (const bid of new Set(out.map((o) => o.bundle!.id))) {
      const rest = orders.filter((o) => o.bundle?.id === bid && !outIds.has(o.id));
      if (!rest.length) continue;
      const nb = withLog(rest[0].bundle!, [`➖ 묶음에서 뺌 · ${short(out.filter((o) => o.bundle!.id === bid))}`]);
      stay.push(...rest.map((o) => ({ ...o, bundle: nb })));
    }
    void run(() => write([...out.map((o) => ({ ...o, bundle: undefined })), ...stay]), `${out.length}개 주문을 묶음에서 뺐어요`);
  };
  const amt = (o: Order) => (o.amountForeign ? fmtFX(o.amountForeign) : o.amountKRW ? fmtKRW(o.amountKRW) : '');

  return (
    <div className="tbd">
      {tabs}
      <div className="card toolbar tbd-bar">
        <span className="seg">
          {TEAMS.map((t) => (
            <button key={t} className={team === t ? 'on' : ''} onClick={() => setTeam(t)}>
              {t}조
            </button>
          ))}
        </span>
        <input className="search" placeholder="🔍 업체 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="small muted tbd-done">
          <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> 완료 · 출고된 주문도
        </label>
      </div>
      {sp.error && <p className="warn small">주문을 못 불러왔어요: {sp.error}</p>}
      {!sp.ready && !orders.length ? (
        <p className="muted small">불러오는 중…</p>
      ) : (
        <div className="tbd-main">
          <aside className="tbd-cos">
            {!coShown.length && <p className="muted small">진행 중 주문이 있는 업체가 없어요</p>}
            {coShown.map((c) => (
              <button key={c.id} className={co === c.id ? 'on' : ''} onClick={() => (setCo(c.id), setSel(new Set()))}>
                <span>{c.name}</span>
                <small>{c.n}</small>
              </button>
            ))}
          </aside>
          <section className="tbd-list card">
            {!co ? (
              <p className="muted">왼쪽에서 업체를 고르면 그 업체 주문이 나와요 · 골라서 🔗 묶기</p>
            ) : (
              <>
                <h3 className="tbd-h">
                  {coName(co)} <span className="muted small">{team}조 · 주문 {list.length}개</span>
                </h3>
                {units.map((u) =>
                  u.bundle ? (
                    <div key={u.bundle.id} className="tbd-bundle" style={{ borderColor: u.bundle.color }}>
                      <label className="tbd-bh" style={{ color: u.bundle.color }}>
                        <input type="checkbox" checked={u.orders.every((o) => sel.has(o.id))} onChange={() => toggle(u.orders.map((o) => o.id))} />
                        🔗 {u.bundle.name || '묶음'} <span className="muted small">· {u.orders.length}개</span>
                      </label>
                      {u.orders.map((o) => (
                        <Row key={o.id} focus={o.id === focusId} o={o} on={sel.has(o.id)} toggle={() => toggle([o.id])} amt={amt(o)} />
                      ))}
                    </div>
                  ) : (
                    <Row key={u.orders[0].id} focus={u.orders[0].id === focusId} o={u.orders[0]} on={sel.has(u.orders[0].id)} toggle={() => toggle([u.orders[0].id])} amt={amt(u.orders[0])} />
                  ),
                )}
              </>
            )}
            {msg && <p className="muted small tbd-msg">{msg}</p>}
          </section>
        </div>
      )}
      {picked.length > 0 && (
        <div className="select-bar tbd-act">
          <b>{picked.length}개 고름</b>
          <input placeholder={picked.find((o) => o.bundle)?.bundle?.name || '묶음 이름 (예: 10-12주문 4번)'} value={name} onChange={(e) => setName(e.target.value)} />
          <button className="primary" onClick={bundleIt}>
            🔗 {picked.some((o) => o.bundle) ? '묶음에 넣기' : '같이 출고로 묶기'}
          </button>
          {picked.some((o) => o.bundle) && <button onClick={unbundle}>묶음에서 빼기</button>}
          <button className="link" onClick={() => setSel(new Set())}>
            선택 해제
          </button>
        </div>
      )}
    </div>
  );
}

function Row({ o, on, toggle, amt, focus }: { o: Order; on: boolean; toggle: () => void; amt: string; focus?: boolean }) {
  return (
    <label className={`tbd-row ${on ? 'on' : ''} ${focus ? 'focus' : ''}`} ref={focus ? (el) => el?.scrollIntoView({ block: 'center' }) : undefined}>
      <input type="checkbox" checked={on} onChange={toggle} />
      <span className="tbd-n">{o.name}</span>
      <span className="muted small mono">{(o.orderDate ?? '').replace(/-/g, '.').slice(2)}</span>
      <span className="tbd-tags">
        {o.packListDone && <i>패킹 완료</i>}
        {o.outStatus === 'approved' && <i>출고 승인</i>}
        {o.shipped && <i>출고</i>}
        {o.closed && <i>완료</i>}
      </span>
      <span className="tbd-amt">{amt}</span>
    </label>
  );
}

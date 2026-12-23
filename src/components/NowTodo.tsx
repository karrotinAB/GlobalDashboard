// 홈 › ✅ 지금 할일 (관리자만 · 만드는 중): PM 은 주문 묶음별 카드 (안에 그 묶음 지금 할 일) · 무역사무는 업무별 칸 (안에 묶음 칩)
//   그 단계를 하면 (체크 · 날짜 · 입금액) 줄이 저절로 빠짐 → 다 하면 카드도 사라짐
//
//   PM (조원)      : ERP 등록 → 패킹 업무협조전 쓰기 (여기서 '완료') → 패킹 중 → 인보이스 제작 → 입금 받기 → 외화정리 · 수출면장 · 배차 → (배차 칸) 출고 대기 → 출항 대기 · 구매확인서는 출고되면 결재서류
//   무역사무       : 패킹 중 → 인보이스 제작 → (입금 받기는 PM 만) 외화정리 · 수출면장 · 배차 → (ON BOARD 후) C/O 작성 → 출고마감 → 결재서류
//   팀장님 · 이사님 : 조마다 단계별 몇 건인지 (흐름 한 줄) — 누르면 그 단계 칩
import { isDomesticExport } from '../types';
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { deleteField, doc, writeBatch } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { DATA_MODE, useSpaceData, useStore, useLookups } from '../data/store';
import { physName, TEAMS } from '../lib/team';
import { useStoreBranches } from '../lib/sales';
import { sendInvoiceAlert } from '../lib/invoiceAlerts';
import { autoInvoiceOf, invoiceOf, isOrderDone, stepOk, type Company, type Order, type ShipInfo } from '../types';

/** 무역사무 홈 › 인보이스 제작 완료: 그 조 주문 관리 '인보이스' ✓ + 인보이스 번호 (묶음이면 묶음 안 주문 모두 · 묶음 번호) */
async function saveInvoiceDone(unit: Unit, no: string) {
  const v = no.trim() || undefined;
  const team = unit.team ?? '';
  const os = unit.orders;
  if (DATA_MODE === 'local') {
    const key = team === '2' || !team ? 'global-dashboard:v3' : `global-dashboard:v3:t${team}`;
    const all = JSON.parse(localStorage.getItem(key) ?? '{}');
    all.orders = (all.orders ?? []).map((x: Order) => (os.some((o) => o.id === x.id) ? (x.bundle ? { ...x, invoice: true, bundle: { ...x.bundle, invoiceNo: v } } : { ...x, invoice: true, invoiceNo: v }) : x));
    localStorage.setItem(key, JSON.stringify(all));
    await sendInvoiceAlert({ team: team || '2', name: unit.name, invoiceNo: v, orders: os.map((o) => ({ id: o.id, name: o.name })), by: '무역사무' });
    window.location.reload();
    return;
  }
  const b = writeBatch(db);
  for (const o of os) b.update(doc(db, physName('orders', team), o.id), o.bundle ? { invoice: true, 'bundle.invoiceNo': v ?? deleteField() } : { invoice: true, invoiceNo: v ?? deleteField() });
  await b.commit();
  // 🧾 그 조로 알림 (실험 · 지금은 관리자만 봄) — 못 보내도 인보이스 저장은 그대로
  void sendInvoiceAlert({ team: team || '2', name: unit.name, invoiceNo: v, orders: os.map((o) => ({ id: o.id, name: o.name })), by: alertBy() });
}
/** 알림에 적을 '누가' — 로그인한 이메일 앞부분 */
function alertBy() {
  try {
    return (auth.currentUser?.email ?? '무역사무').toLowerCase(); // 이메일 → 알림에서 이름으로 바꿔 보여줌
  } catch {
    return '무역사무';
  }
}

type Who = 'pm' | 'trade';
type ActKey = 'erp' | 'coop' | 'packing' | 'invoice' | 'received' | 'fx' | 'license' | 'truck' | 'co' | 'closeOut' | 'papers';
const ACTS: { key: ActKey; label: string; icon: string; who: Who[]; hint: string; wait?: boolean }[] = [
  { key: 'erp', label: 'ERP 등록', icon: '🧾', who: ['pm'], hint: '실주문만 들어간 주문 — 주문 관리에서 ERP 체크하면 빠져요' },
  { key: 'coop', label: '패킹 업무협조전 쓰기', icon: '🤝', who: ['pm'], hint: '업무협조전을 쓰고 여기서 ✓ 완료를 눌러 주세요' },
  { key: 'packing', label: '패킹 중', icon: '📦', who: ['pm', 'trade'], hint: '관리부 패킹 기다리는 중 (할 일 아님)', wait: true },
  { key: 'invoice', label: '인보이스 제작', icon: '📄', who: ['pm', 'trade'], hint: '패킹 끝남 — 인보이스 체크하면 빠져요' },
  { key: 'received', label: '입금 받기', icon: '💰', who: ['pm'], hint: '출고 관리 실제 입금 칸에 금액을 쓰거나 송금일자를 적으면 빠져요' },
  { key: 'fx', label: '외화정리', icon: '💱', who: ['pm', 'trade'], hint: '입금 받음 — 출고 관리 외화정리 ●' },
  { key: 'license', label: '수출면장', icon: '📑', who: ['pm', 'trade'], hint: '출고 관리 수출면장 ●' },
  { key: 'truck', label: '배차', icon: '🚚', who: ['pm', 'trade'], hint: '출고 관리 배차 ●' },
  { key: 'co', label: 'C/O 작성', icon: '📜', who: ['trade'], hint: 'ON BOARD 됨 — C/O 필요한 업체' },
  { key: 'closeOut', label: '출고마감', icon: '🔒', who: ['trade'], hint: 'ON BOARD 후 (C/O 업체는 C/O 다음)' },
  { key: 'papers', label: '결재서류', icon: '🗂', who: ['trade'], hint: '출고마감 다음 — 체크하면 출고 끝' },
];

type O = Order & { team?: string };
type Unit = { key: string; team?: string; name: string; color?: string; companyId: string | null; orders: O[]; ship: ShipInfo; bundleId?: string };
type Chip = { unit: Unit; orders: O[]; href: string; note?: string }; // note: 칩 옆 작은 표시 (배차 칸 '출항대기')

/** 주문들 → 묶음(또는 묶음 아닌 주문) 단위 */
function unitsOf(orders: O[]): Unit[] {
  const m = new Map<string, Unit>();
  for (const o of orders) {
    const key = `${o.team ?? ''}|${o.bundle ? `b:${o.bundle.id}` : `o:${o.id}`}`;
    const u = m.get(key) ?? { key, team: o.team, name: o.bundle ? o.bundle.name || '묶음' : o.name, color: o.bundle?.color, companyId: o.companyId, orders: [], ship: (o.bundle ? o.bundle.ship : o.ship) ?? {}, bundleId: o.bundle?.id };
    u.orders.push(o);
    m.set(key, u);
  }
  return [...m.values()];
}

/** 단위마다 지금 기다리는 할 일 → { 할일: 칩[] } */
//   packAll: 무역사무 · 팀장님 · 이사님 — '패킹 중' = 주문 관리 › 관리부 패킹에 올라 있는 주문 그대로 (업무협조전 썼는지 상관없이)
function actionsOf(units: Unit[], coOf: (id: string | null) => Company | undefined, trade: boolean, packAll = false): Map<ActKey, Chip[]> {
  const out = new Map<ActKey, Chip[]>();
  const shipHref = (u: Unit) => `#/${trade ? 'tship' : 'shipping'}?hl=${u.orders.find((o) => o.outStatus === 'approved')?.id ?? u.orders[0].id}`;
  const orderHref = (o: O) => `#/orders?c=${o.companyId ?? ''}&o=${o.id}`;
  const push = (k: ActKey, unit: Unit, orders: O[], href: string, note?: string) => {
    if (!orders.length) return;
    out.set(k, [...(out.get(k) ?? []), { unit, orders, href, ...(note ? { note } : {}) }]);
  };
  for (const u of units) {
    const live = u.orders.filter((o) => !isOrderDone(o));
    const approved = u.orders.filter((o) => o.outStatus === 'approved');
    const co = coOf(u.companyId);
    const coLeft = !!co?.coRequired && !u.ship.co; // C/O 필요한데 아직 → 결재서류를 눌렀어도 진행중
    const inShip = approved.length > 0 && (!u.ship.papers || coLeft); // 출고 관리 '진행중' 줄
    if (!live.length && !inShip) continue;
    // ── 주문 단계
    push('erp', u, live.filter((o) => o.realOrder && !stepOk(o, 'erp')), orderHref(live.find((o) => o.realOrder && !stepOk(o, 'erp')) ?? live[0] ?? u.orders[0]));
    // PM: 'ERP 등록 → 패킹 업무협조전 쓰기(✓) → 패킹 중' · 무역사무 · 팀장님 · 이사님: 관리부 패킹에 올라 있으면 바로 '패킹 중'
    if (!packAll) push('coop', u, live.filter((o) => o.erp && !o.packCoopDone && !o.packListDone), '#/coop');
    push('packing', u, live.filter((o) => o.erp && !o.packListDone && (packAll ? !o.erpArchive && !!(o.acceptDate || o.orderDate) : o.packCoopDone)), orderHref(live[0] ?? u.orders[0]));
    const inv = u.orders.filter((o) => !o.closed && o.erp && o.packListDone && !stepOk(o, 'invoice'));
    push('invoice', u, inv, orderHref(inv[0] ?? u.orders[0]));
    if (!inShip) continue;
    // ── 출고 단계 (출고 승인된 묶음 · 주문)
    const purchase = isDomesticExport(co?.exportForm); // 외화정리 · 수출면장 · ON BOARD 없음
    // 입금: 출고 관리 '실제 입금' 금액, 또는 송금일자(= 실제 입금일, 패킹스케줄 · 출고 관리 외화정리 날짜)가 있으면 받은 것
    const gotPaid = u.ship.received !== undefined || !!u.ship.fxDate;
    if (!gotPaid) {
      if (approved.every((o) => stepOk(o, 'invoice'))) push('received', u, approved, shipHref(u));
    } else {
      for (const k of ['fx', 'license', 'truck'] as const) if (!u.ship[k] && !(purchase && k !== 'truck')) push(k, u, approved, shipHref(u));
    }
    // 배차까지 끝난 뒤 (구매확인서 · 특판은 외화정리 · 면장 없음):
    //   관리부출고 ● 전 → 배차 칸 '출고 대기' (날짜만 쓴 건 예정일 수 있어서 ● 눌러야 넘어감)
    //   직수출: 출고 후 ON BOARD 전 → 배차 칸 '출항 대기' → ON BOARD 되면 C/O → 출고마감 → 결재서류
    //   구매확인서 · 특판: 출고되면 바로 결재서류
    const truckDone = gotPaid && !!u.ship.truck && (purchase || (!!u.ship.fx && !!u.ship.license));
    if (!truckDone) continue;
    if (!approved.every((o) => o.shipped)) {
      push('truck', u, approved, shipHref(u), '출고 대기');
      continue;
    }
    if (purchase) {
      if (!u.ship.papers) push('papers', u, approved, shipHref(u));
      continue;
    }
    if (!u.ship.onBoard) {
      push('truck', u, approved, shipHref(u), '출항 대기');
      continue;
    }
    if (!!co?.coRequired && !u.ship.co) push('co', u, approved, shipHref(u));
    else if (!u.ship.closeOut) push('closeOut', u, approved, shipHref(u));
    else if (!u.ship.papers) push('papers', u, approved, shipHref(u));
  }
  return out;
}

/** mode: pm = 각 조 홈 (그 조 주문) · trade = 무역사무 홈 · track = 팀장님 · 이사님 홈 */
export default function NowTodo({ mode }: { mode: 'pm' | 'trade' | 'track' }) {
  return (
    <section className="section now-todo">
      <div className="section-head">
        <h2>{mode === 'track' ? '📊 지금 우리 주문' : '✅ 지금 할일'}</h2>
        <span className="muted small">{mode === 'pm' ? '업체별 · 단계마다 멈춰 있는 묶음 · 주문 수' : '조별 · 단계마다 멈춰 있는 묶음 · 주문 수'}</span>
      </div>
      {mode === 'pm' ? <PmTodo /> : <AllTeamsTodo track={mode === 'track'} />}
    </section>
  );
}

/** PM: 우리 조 주문 */
function PmTodo() {
  const { data, saveMany } = useStore();
  const { companyById } = useLookups();
  const acts = useMemo(() => actionsOf(unitsOf(data.orders), (id) => companyById.get(id ?? ''), false), [data.orders, companyById]);
  const coopDone = (os: O[]) => saveMany('orders', os.map((o) => ({ ...o, packCoopDone: true })));
  const coOf = (id: string | null) => companyById.get(id ?? '');
  // 줄 = 아직 안 끝난 주문이 있는 업체 (설정 업체 순서)
  const rows = useMemo(() => {
    const ids = new Set<string>();
    for (const cs of acts.values()) for (const c of cs) ids.add(c.unit.companyId ?? '');
    const order = [...companyById.keys()];
    return [...ids]
      .sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999))
      .map((id) => {
        const m = new Map<ActKey, Chip[]>();
        for (const [k, cs] of acts) {
          const mine = cs.filter((c) => (c.unit.companyId ?? '') === id);
          if (mine.length) m.set(k, mine);
        }
        const co = companyById.get(id);
        return { key: id || 'none', label: co ? co.name.replace(/\s*\(.*\)\s*$/, '') : '업체 없음', color: co?.color, acts: m };
      });
  }, [acts, companyById]);
  return <Track rows={rows} detail={(a, k) => <Board acts={a} who="pm" coOf={coOf} onCoopDone={coopDone} only={[k]} />} empty="지금 할 일이 없어요 🎉" />;
}

/** 무역사무 · 팀장님: 1~3조 주문 (이 칸을 열었을 때만 읽음) */
function AllTeamsTodo({ track }: { track: boolean }) {
  const t1 = useSpaceData('1', ['orders', 'companies'], { recent: true });
  const t2 = useSpaceData('2', ['orders', 'companies'], { recent: true });
  const t3 = useSpaceData('3', ['orders', 'companies'], { recent: true });
  const sp: Record<string, typeof t1> = { '1': t1, '2': t2, '3': t3 };
  const orders = useMemo(
    () => TEAMS.flatMap((t) => ((sp[t].data.orders as Order[] | undefined) ?? []).map((o) => ({ ...o, team: t }) as O)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t1.data.orders, t2.data.orders, t3.data.orders],
  );
  const companies = useMemo(() => {
    const m = new Map<string, Company>();
    for (const t of TEAMS) for (const c of (sp[t].data.companies as Company[] | undefined) ?? []) if (!m.has(c.id)) m.set(c.id, c);
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t1.data.companies, t2.data.companies, t3.data.companies]);
  const coOf = (id: string | null) => companies.get(id ?? '');
  // 인보이스 번호 기본값: 업체 약자.매장 약자.주문일 (ERP 지점 약자)
  const branches = useStoreBranches(track ? [] : [...companies.values()].flatMap((c) => (c.invoiceCode ? c.storeCodes ?? [] : [])));
  // 무역사무도 '패킹 중' 은 관리부 패킹 기준 (업무협조전 썼는지 상관없이)
  if (!t1.ready || !t2.ready || !t3.ready) return <p className="muted small">불러오는 중…</p>;
  return <TeamTrack orders={orders} coOf={coOf} cols={track ? TRACK_LEAD : TRACK_TRADE} invoice={track ? undefined : { branches, onDone: saveInvoiceDone }} />;
}

/** 주문 묶음별 카드: 묶음(또는 묶음 아닌 주문) 하나 = 카드 하나 · 안에 '지금 할 일' 줄 (먼저 할 단계 순) */
function Board({ acts, who, coOf, onCoopDone, only }: { acts: Map<ActKey, Chip[]>; who: Who; coOf: (id: string | null) => Company | undefined; onCoopDone?: (os: O[]) => void; only?: ActKey[] }) {
  // 할 일별 → 묶음별로 뒤집기
  const cards = useMemo(() => {
    const m = new Map<string, { unit: Unit; lines: { act: (typeof ACTS)[number]; c: Chip; idx: number }[] }>();
    ACTS.forEach((act, idx) => {
      if (only ? !only.includes(act.key) : !act.who.includes(who)) return;
      for (const c of acts.get(act.key) ?? []) {
        const card = m.get(c.unit.key) ?? { unit: c.unit, lines: [] };
        card.lines.push({ act, c, idx });
        m.set(c.unit.key, card);
      }
    });
    // 할 일 있는 묶음 먼저 (기다리기만 하는 '패킹 중' 은 뒤로) → 앞 단계에 있는 묶음 먼저
    const rank = (x: { lines: { act: { wait?: boolean }; idx: number }[] }) => (x.lines.every((l) => l.act.wait) ? 100 : 0) + Math.min(...x.lines.map((l) => l.idx));
    return [...m.values()].sort((a, b) => rank(a) - rank(b));
  }, [acts, who, only]);
  if (!cards.length) return <p className="muted small">지금 할 일이 없어요 🎉</p>;
  return (
    <div className="nt-grid">
      {cards.map(({ unit, lines }) => {
        const co = coOf(unit.companyId);
        const bundle = !!unit.bundleId;
        return (
          <div key={unit.key} className="nt-card" style={{ '--c': unit.color || co?.color || '#8c2f3c' } as CSSProperties}>
            <div className="nt-head">
              {unit.team && <span className="nt-team">{unit.team}조</span>}
              <b className="nt-name" title={unit.orders.map((o) => `· ${o.name}`).join('\n')}>
                {bundle ? `📦 ${unit.name}` : unit.name}
              </b>
              {bundle && <span className="muted small">주문 {unit.orders.length}개</span>}
              <span className="muted small nt-co">{(co?.name ?? '').replace(/\s*\(.*\)\s*$/, '')}</span>
            </div>
            <ul className="nt-lines">
              {lines.map(({ act, c }) => {
                const part = bundle && c.orders.length < unit.orders.length; // 묶음 안 일부 주문만
                const check = act.key === 'coop' && onCoopDone;
                // 업무협조전: 묶음 안 주문마다 따로 체크
                if (check && bundle && c.orders.length > 1)
                  return (
                    <li key={act.key} className="nt-coop-multi">
                      <div className="nt-coop-head">
                        <span className="nt-ic">{act.icon}</span>
                        <a href={c.href} title={act.hint}>
                          <b>{act.label}</b>
                        </a>
                        <span className="muted small">주문 {c.orders.length}개</span>
                        <button className="link small nt-coop-all" onClick={() => window.confirm(`${c.orders.length}개 모두 업무협조전 완료로 할까요?`) && onCoopDone(c.orders)}>
                          모두 체크
                        </button>
                      </div>
                      <ul className="nt-coop-sub">
                        {c.orders.map((o) => (
                          <li key={o.id}>
                            <label>
                              <input type="checkbox" checked={false} title="이 주문 업무협조전 다 썼으면 체크 → 패킹 중으로" onChange={() => onCoopDone([o])} />
                              <span>{o.name}</span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </li>
                  );
                return (
                  <li key={act.key} className={act.wait || c.note ? 'wait' : ''}>
                    {check ? (
                      <input type="checkbox" checked={false} title="업무협조전 다 썼으면 체크 → 패킹 중으로" onChange={() => onCoopDone(c.orders)} />
                    ) : (
                      <span className="nt-ic">{act.icon}</span>
                    )}
                    <a href={c.href} title={c.note === '출고 대기' ? '배차까지 끝남 — 관리부출고 날짜를 쓰면 넘어가요' : c.note ? '관리부출고 끝남 — 배가 뜨면 출고 관리 ON BOARD ●' : act.hint}>
                      <b>{act.label}</b>
                    </a>
                    {c.note && <span className={`nt-note ${c.note === '출고 대기' ? 'out' : ''}`}>{c.note}</span>}
                    {part && <span className="muted small nt-which">{c.orders.map((o) => o.name).join(', ')}</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/** 무역사무: 업무(할 일)별 칸 · 안에 묶음 칩 */
type InvoiceOpt = { branches: Record<string, string>; onDone: (u: Unit, no: string) => Promise<void> };
function TaskBoard({ acts, who, coOf, onCoopDone, only, invoice }: { acts: Map<ActKey, Chip[]>; who: Who; coOf: (id: string | null) => Company | undefined; onCoopDone?: (os: O[]) => void; only?: ActKey[]; invoice?: InvoiceOpt }) {
  const list = ACTS.filter((a) => (only ? only.includes(a.key) : a.who.includes(who)) && acts.get(a.key)?.length);
  const todo = list.filter((a) => !a.wait);
  if (!list.length) return <p className="muted small">지금 할 일이 없어요 🎉</p>;
  return (
    <>
      {todo.length > 0 && (
        <p className="nt-sum small">
          지금 할 일 <b>{todo.reduce((n, a) => n + (acts.get(a.key)?.length ?? 0), 0)}</b>건 · 위에서부터 (먼저 할 단계 순)
        </p>
      )}
      <div className="nt-acts">
        {list.map((a) => {
          const chips = acts.get(a.key)!;
          return (
            <div key={a.key} className={`nt-act ${a.wait ? 'wait' : ''}`}>
              <div className="nt-act-head" title={a.hint}>
                <span className="nt-act-ic">{a.icon}</span>
                <b>{a.label}</b>
                <span className="nt-n">{chips.length}</span>
                <span className="muted small nt-hint">{a.hint}</span>
                {a.key === 'coop' && onCoopDone && chips.length > 1 && (
                  <button className="link-btn small" onClick={() => window.confirm(`${chips.length}건 모두 업무협조전 완료로 할까요?`) && onCoopDone(chips.flatMap((c) => c.orders))}>
                    모두 완료
                  </button>
                )}
              </div>
              <div className="nt-chips">
                {chips.map((c) => (
                  <ChipView key={c.unit.key} c={c} co={coOf(c.unit.companyId)} done={a.key === 'coop' && onCoopDone ? () => onCoopDone(c.orders) : undefined} invoice={a.key === 'invoice' ? invoice : undefined} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function ChipView({ c, co, done, invoice }: { c: Chip; co?: Company; done?: () => void; invoice?: InvoiceOpt }) {
  const { unit } = c;
  const bundle = !!unit.bundleId;
  const n = c.orders.length;
  const title = `${unit.team ? `${unit.team}조 · ` : ''}${co?.name ?? ''}\n${c.orders.map((o) => `· ${o.name}`).join('\n')}`;
  return (
    <span className="nt-chip" style={{ '--c': unit.color || co?.color || '#8c2f3c' } as CSSProperties}>
      <a href={c.href} title={title}>
        {unit.team && <span className="nt-team">{unit.team}조</span>}
        <span className="nt-cname">{(co?.name ?? '').replace(/\s*\(.*\)\s*$/, '')}</span>
        <b>{bundle ? `📦 ${unit.name}` : unit.name}</b>
        {bundle && n > 0 && <span className="muted small"> · {n === unit.orders.length ? `${n}건` : `${n}/${unit.orders.length}건`}</span>}
        {c.note && <span className={`nt-note ${c.note === '출고 대기' ? 'out' : ''}`}>{c.note}</span>}
      </a>
      {done && (
        <button className="nt-done" title="업무협조전 다 썼어요 → 완료 (패킹 중으로)" onClick={done}>
          ✓ 완료
        </button>
      )}
      {invoice && <InvoiceDone unit={unit} co={co} opt={invoice} />}
    </span>
  );
}

/** 인보이스 이름 + 완료 체크 → 그 조 주문 관리 '인보이스' ✓ · 번호 (다르면 이 이름으로 고침) */
function InvoiceDone({ unit, co, opt }: { unit: Unit; co?: Company; opt: InvoiceOpt }) {
  const first = unit.orders[0];
  const [no, setNo] = useState(() => invoiceOf(first) || autoInvoiceOf(unit.orders, co, opt.branches));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <span className="nt-inv">
      <input value={no} onChange={(e) => setNo(e.target.value)} placeholder="인보이스 번호" title="인보이스 번호 — 완료하면 그 조 주문 관리 인보이스 번호도 이걸로" />
      <label title="인보이스 다 만들었으면 체크 → 그 조 주문 관리 '인보이스' 칸도 ✓">
        <input
          type="checkbox"
          checked={false}
          disabled={busy}
          onChange={() => {
            setBusy(true);
            setErr('');
            opt.onDone(unit, no).catch((e) => {
              setErr(`저장 못 함: ${(e as Error).message}`);
              setBusy(false);
            });
          }}
        />
        완료
      </label>
      {err && <span className="nt-inv-err">{err}</span>}
    </span>
  );
}

/** 무역사무 · 팀장님 · 이사님: 줄 = 1~3조 */
function TeamTrack({ orders, coOf, cols, invoice }: { orders: O[]; coOf: (id: string | null) => Company | undefined; cols: ActKey[]; invoice?: InvoiceOpt }) {
  const rows = useMemo(() => TEAMS.map((t) => ({ key: t, label: `${t}조`, acts: actionsOf(unitsOf(orders.filter((o) => o.team === t)), coOf, true, true) })), [orders, coOf]);
  return <Track cols={cols} rows={rows} detail={(a, k) => <TaskBoard acts={a} who="trade" coOf={coOf} only={[k]} invoice={invoice} />} />;
}

/** 단계표: 줄(조 · 업체) × 단계 = 그 단계에서 멈춰 있는 묶음 · 주문 수 — 숫자를 누르면 아래에 어떤 건지 */
const TRACK: ActKey[] = ['erp', 'coop', 'packing', 'invoice', 'received', 'fx', 'license', 'truck', 'co', 'closeOut', 'papers'];
const TRACK_LEAD: ActKey[] = TRACK.filter((k) => k !== 'erp' && k !== 'coop'); // 팀장님 · 이사님: 패킹 중부터
const TRACK_TRADE: ActKey[] = TRACK.filter((k) => ACTS.find((a) => a.key === k)!.who.includes('trade')); // 무역사무: 무역사무 할 일만 (입금 받기 빼고)
type Row = { key: string; label: string; color?: string; acts: Map<ActKey, Chip[]> };
function Track({ rows, detail, empty, cols = TRACK }: { cols?: ActKey[]; rows: Row[]; detail: (acts: Map<ActKey, Chip[]>, k: ActKey) => ReactNode; empty?: string }) {
  const [pick, setPick] = useState<{ row: string; key: ActKey } | null>(null);
  const label = (k: ActKey) => ACTS.find((a) => a.key === k)!;
  if (!rows.length && empty) return <p className="muted small">{empty}</p>;
  const picked = pick && rows.find((r) => r.key === pick.row);
  return (
    <>
      <div className="nt-track-wrap">
        <table className="nt-track">
          <thead>
            <tr>
              <th />
              {cols.map((k) => (
                <th key={k} title={label(k).hint}>
                  {label(k).icon}
                  <br />
                  {label(k).label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <th className="nt-row-h">
                  {r.color && <span className="dot" style={{ background: r.color }} />}
                  {r.label}
                </th>
                {cols.map((k) => {
                  const cs = r.acts.get(k) ?? [];
                  const n = cs.length;
                  const waitN = cs.filter((c) => c.note).length; // 배차 칸 '출고 대기' · '출항 대기' (할 일 아님)
                  const notes = [...new Set(cs.map((c) => c.note).filter(Boolean))] as string[];
                  const on = pick?.row === r.key && pick.key === k;
                  return (
                    <td key={k}>
                      {n ? (
                        <>
                          {n > waitN ? (
                            <button className={`nt-cnt ${label(k).wait ? 'wait' : ''} ${on ? 'on' : ''}`} onClick={() => setPick(on ? null : { row: r.key, key: k })}>
                              {n - waitN}
                            </button>
                          ) : null}
                          {notes.map((nt) => (
                            <button key={nt} className={`nt-wait ${nt === '출고 대기' ? 'out' : ''} ${on ? 'on' : ''}`} title={nt === '출고 대기' ? '배차까지 끝남 — 관리부출고 날짜 기다리는 중' : '관리부출고 끝남 — ON BOARD 기다리는 중'} onClick={() => setPick(on ? null : { row: r.key, key: k })}>
                              {nt} {cs.filter((c) => c.note === nt).length}
                            </button>
                          ))}
                        </>
                      ) : (
                        <span className="muted">·</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">왼쪽 → 오른쪽 순서로 진행돼요. 숫자 = 그 단계에서 멈춰 있는 묶음 · 주문 수 (누르면 어떤 건지)</p>
      {picked && pick && detail(picked.acts, pick.key)}
    </>
  );
}

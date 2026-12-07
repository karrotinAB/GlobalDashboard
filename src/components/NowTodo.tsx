// 홈 › ✅ 지금 할일 (관리자만 · 만드는 중): PM 은 주문 묶음별 카드 (안에 그 묶음 지금 할 일) · 무역사무는 업무별 칸 (안에 묶음 칩)
//   그 단계를 하면 (체크 · 날짜 · 입금액) 줄이 저절로 빠짐 → 다 하면 카드도 사라짐
//
//   PM (조원)      : ERP 등록 → 패킹 업무협조전 쓰기 (여기서 '완료') → 패킹 중 → 인보이스 제작 → 입금 받기 → 외화정리 · 수출면장 · 배차
//   무역사무       : 패킹 중 → 인보이스 제작 → (입금 받기는 PM 만) 외화정리 · 수출면장 · 배차 → (ON BOARD 후) C/O 작성 → 출고마감 → 결재서류
//   팀장님 · 이사님 : 조마다 단계별 몇 건인지 (흐름 한 줄) — 누르면 그 단계 칩
import { useMemo, useState, type CSSProperties } from 'react';
import { useSpaceData, useStore, useLookups } from '../data/store';
import { TEAMS } from '../lib/team';
import { isOrderDone, type Company, type Order, type ShipInfo } from '../types';

type Who = 'pm' | 'trade';
type ActKey = 'erp' | 'coop' | 'packing' | 'invoice' | 'received' | 'fx' | 'license' | 'truck' | 'co' | 'closeOut' | 'papers';
const ACTS: { key: ActKey; label: string; icon: string; who: Who[]; hint: string; wait?: boolean }[] = [
  { key: 'erp', label: 'ERP 등록', icon: '🧾', who: ['pm'], hint: '실주문만 들어간 주문 — 주문 관리에서 ERP 체크하면 빠져요' },
  { key: 'coop', label: '패킹 업무협조전 쓰기', icon: '🤝', who: ['pm'], hint: '업무협조전을 쓰고 여기서 ✓ 완료를 눌러 주세요' },
  { key: 'packing', label: '패킹 중', icon: '📦', who: ['pm', 'trade'], hint: '관리부 패킹 기다리는 중 (할 일 아님)', wait: true },
  { key: 'invoice', label: '인보이스 제작', icon: '📄', who: ['pm', 'trade'], hint: '패킹 끝남 — 인보이스 체크하면 빠져요' },
  { key: 'received', label: '입금 받기', icon: '💰', who: ['pm'], hint: '출고 관리 실제 입금 칸에 금액을 쓰면 빠져요' },
  { key: 'fx', label: '외화정리', icon: '💱', who: ['pm', 'trade'], hint: '입금 받음 — 출고 관리 외화정리 ●' },
  { key: 'license', label: '수출면장', icon: '📑', who: ['pm', 'trade'], hint: '출고 관리 수출면장 ●' },
  { key: 'truck', label: '배차', icon: '🚚', who: ['pm', 'trade'], hint: '출고 관리 배차 ●' },
  { key: 'co', label: 'C/O 작성', icon: '📜', who: ['trade'], hint: 'ON BOARD 됨 — C/O 필요한 업체' },
  { key: 'closeOut', label: '출고마감', icon: '🔒', who: ['trade'], hint: 'ON BOARD 후 (C/O 업체는 C/O 다음)' },
  { key: 'papers', label: '결재서류', icon: '🗂', who: ['trade'], hint: '출고마감 다음 — 체크하면 출고 끝' },
];

type O = Order & { team?: string };
type Unit = { key: string; team?: string; name: string; color?: string; companyId: string | null; orders: O[]; ship: ShipInfo; bundleId?: string };
type Chip = { unit: Unit; orders: O[]; href: string };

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
function actionsOf(units: Unit[], coOf: (id: string | null) => Company | undefined, trade: boolean): Map<ActKey, Chip[]> {
  const out = new Map<ActKey, Chip[]>();
  const shipHref = (u: Unit) => `#/${trade ? 'tship' : 'shipping'}?hl=${u.orders.find((o) => o.outStatus === 'approved')?.id ?? u.orders[0].id}`;
  const orderHref = (o: O) => `#/orders?c=${o.companyId ?? ''}&o=${o.id}`;
  const push = (k: ActKey, unit: Unit, orders: O[], href: string) => {
    if (!orders.length) return;
    out.set(k, [...(out.get(k) ?? []), { unit, orders, href }]);
  };
  for (const u of units) {
    const live = u.orders.filter((o) => !isOrderDone(o));
    const approved = u.orders.filter((o) => o.outStatus === 'approved');
    const inShip = approved.length > 0 && !u.ship.papers; // 출고 관리 '진행중' 줄
    if (!live.length && !inShip) continue;
    const co = coOf(u.companyId);
    // ── 주문 단계
    push('erp', u, live.filter((o) => o.realOrder && !o.erp), orderHref(live.find((o) => o.realOrder && !o.erp) ?? live[0] ?? u.orders[0]));
    push('coop', u, live.filter((o) => o.erp && !o.packCoopDone && !o.packListDone), '#/coop');
    push('packing', u, live.filter((o) => o.erp && o.packCoopDone && !o.packListDone), orderHref(live[0] ?? u.orders[0]));
    const inv = u.orders.filter((o) => !o.closed && o.erp && o.packListDone && !o.invoice);
    push('invoice', u, inv, orderHref(inv[0] ?? u.orders[0]));
    if (!inShip) continue;
    // ── 출고 단계 (출고 승인된 묶음 · 주문)
    const purchase = co?.exportForm === '구매확인서'; // 외화정리 · 수출면장 · ON BOARD 없음
    if (u.ship.received === undefined) {
      if (approved.every((o) => o.invoice)) push('received', u, approved, shipHref(u));
    } else {
      for (const k of ['fx', 'license', 'truck'] as const) if (!u.ship[k] && !(purchase && k !== 'truck')) push(k, u, approved, shipHref(u));
    }
    const boarded = purchase || !!u.ship.onBoard;
    if (!boarded) continue;
    const needCo = !!co?.coRequired && !purchase;
    if (needCo && !u.ship.co) push('co', u, approved, shipHref(u));
    else if (!u.ship.closeOut) push('closeOut', u, approved, shipHref(u));
    else if (!u.ship.papers) push('papers', u, approved, shipHref(u));
  }
  return out;
}

export default function NowTodo() {
  const [who, setWho] = useState<'pm' | 'trade' | 'track'>('pm');
  return (
    <section className="section now-todo">
      <div className="section-head">
        <h2>✅ 지금 할일</h2>
        <div className="nt-who">
          {(
            [
              ['pm', '👩‍💼 PM (우리 조)'],
              ['trade', '🚢 무역사무 (1~3조)'],
              ['track', '👀 팀장님 · 이사님'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={`chip ${who === k ? 'on' : ''}`} onClick={() => setWho(k)}>
              {l}
            </button>
          ))}
          <span className="tag gray small">관리자만 · 미리보기</span>
        </div>
      </div>
      {who === 'pm' ? <PmTodo /> : <AllTeamsTodo track={who === 'track'} />}
    </section>
  );
}

/** PM: 우리 조 주문 */
function PmTodo() {
  const { data, saveMany } = useStore();
  const { companyById } = useLookups();
  const acts = useMemo(() => actionsOf(unitsOf(data.orders), (id) => companyById.get(id ?? ''), false), [data.orders, companyById]);
  const coopDone = (os: O[]) => saveMany('orders', os.map((o) => ({ ...o, packCoopDone: true })));
  return <Board acts={acts} who="pm" coOf={(id) => companyById.get(id ?? '')} onCoopDone={coopDone} />;
}

/** 무역사무 · 팀장님: 1~3조 주문 (이 칸을 열었을 때만 읽음) */
function AllTeamsTodo({ track }: { track: boolean }) {
  const t1 = useSpaceData('1', ['orders', 'companies']);
  const t2 = useSpaceData('2', ['orders', 'companies']);
  const t3 = useSpaceData('3', ['orders', 'companies']);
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
  const acts = useMemo(() => actionsOf(unitsOf(orders), (id) => companies.get(id ?? ''), true), [orders, companies]);
  if (!t1.ready || !t2.ready || !t3.ready) return <p className="muted small">불러오는 중…</p>;
  return track ? <Track orders={orders} coOf={coOf} /> : <TaskBoard acts={acts} who="trade" coOf={coOf} />;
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
                return (
                  <li key={act.key} className={act.wait ? 'wait' : ''}>
                    {check ? (
                      <input type="checkbox" checked={false} title="업무협조전 다 썼으면 체크 → 패킹 중으로" onChange={() => onCoopDone(c.orders)} />
                    ) : (
                      <span className="nt-ic">{act.icon}</span>
                    )}
                    <a href={c.href} title={act.hint}>
                      <b>{act.label}</b>
                    </a>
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
function TaskBoard({ acts, who, coOf, onCoopDone, only }: { acts: Map<ActKey, Chip[]>; who: Who; coOf: (id: string | null) => Company | undefined; onCoopDone?: (os: O[]) => void; only?: ActKey[] }) {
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
                  <ChipView key={c.unit.key} c={c} co={coOf(c.unit.companyId)} done={a.key === 'coop' && onCoopDone ? () => onCoopDone(c.orders) : undefined} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function ChipView({ c, co, done }: { c: Chip; co?: Company; done?: () => void }) {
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
      </a>
      {done && (
        <button className="nt-done" title="업무협조전 다 썼어요 → 완료 (패킹 중으로)" onClick={done}>
          ✓ 완료
        </button>
      )}
    </span>
  );
}

/** 팀장님 · 이사님: 조마다 단계별 몇 건 (흐름 한 줄) — 숫자를 누르면 그 단계 칩 */
const TRACK: ActKey[] = ['erp', 'coop', 'packing', 'invoice', 'received', 'fx', 'license', 'truck', 'co', 'closeOut', 'papers'];
function Track({ orders, coOf }: { orders: O[]; coOf: (id: string | null) => Company | undefined }) {
  const [pick, setPick] = useState<{ team: string; key: ActKey } | null>(null);
  const byTeam = useMemo(() => Object.fromEntries(TEAMS.map((t) => [t, actionsOf(unitsOf(orders.filter((o) => o.team === t)), coOf, true)])), [orders, coOf]);
  const label = (k: ActKey) => ACTS.find((a) => a.key === k)!;
  return (
    <>
      <div className="nt-track-wrap">
        <table className="nt-track">
          <thead>
            <tr>
              <th />
              {TRACK.map((k) => (
                <th key={k} title={label(k).hint}>
                  {label(k).icon}
                  <br />
                  {label(k).label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TEAMS.map((t) => (
              <tr key={t}>
                <th>{t}조</th>
                {TRACK.map((k) => {
                  const n = byTeam[t].get(k)?.length ?? 0;
                  const on = pick?.team === t && pick.key === k;
                  return (
                    <td key={k}>
                      {n ? (
                        <button className={`nt-cnt ${label(k).wait ? 'wait' : ''} ${on ? 'on' : ''}`} onClick={() => setPick(on ? null : { team: t, key: k })}>
                          {n}
                        </button>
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
      {pick && <TaskBoard acts={byTeam[pick.team]} who="trade" coOf={coOf} only={[pick.key]} />}
    </>
  );
}

// 주문 관리 › 🏪 오픈주문관리: 새로 여는 매장마다 한 장 — 항목(매장 초도 · 재고 · 비품 · …)마다 주문을 연결
//   매장 여러 개를 골라 한 화면에 같이 보기 (매장 3개 주문을 하나로 넣을 때: 같은 주문을 여러 매장에 연결 → '🔗 N매장 같이' 표시)
import { useMemo, useState, type ReactNode } from 'react';
import { useStore } from '../data/store';
import { useAccess } from '../components/AuthGate';
import { Modal } from '../components/ui';
import { useStoreBranches, useStoreLeads } from '../lib/sales';
import { uid } from '../lib/date';
import { isActive, useCompanyShares } from '../lib/companyShares';
import { canRemoveSec, DEFAULT_SECTIONS, deleteOpenStore, newSections, orderDueOf, templateOf, type SectionTpl, releaseDate, saveOpenStore, useOpenStores, type OpenSection, type OpenStore } from '../lib/openStores';
import { isOrderDone, ORDER_STEPS, type Company, type Order } from '../types';

const dot = (s?: string) => (s ? s.slice(0, 10).replace(/-/g, '.') : '');
const won = (n?: number) => (n ? `₩${Math.round(n).toLocaleString()}` : '');
const PICK = 'gd:openPick';
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** 'N.DD까지 주문 필요' — 지났는데 아직 연결한 주문이 없으면 빨갛게 */
//   눌러서 날짜를 직접 고칠 수 있음 (항목마다 · 누구나) — 고친 날짜는 진하게, ↺ 로 자동 계산으로 되돌리기
function DueTag({ kind, openDate, lead, linked, own, onSave }: { kind: string; openDate?: string; lead?: number; linked: boolean; own?: string; onSave?: (v: string | undefined) => void }) {
  const [edit, setEdit] = useState(false);
  const auto = orderDueOf(kind, openDate, lead);
  const due = own || auto;
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  if (edit && onSave)
    return (
      <span className="op-due-edit" onClick={stop} onKeyDown={stop}>
        <input
          type="date"
          autoFocus
          defaultValue={due}
          onBlur={(e) => {
            setEdit(false);
            const v = e.target.value;
            if (v && v !== due) onSave(v === auto ? undefined : v);
          }}
          onKeyDown={(e) => (e.key === 'Enter' ? (e.target as HTMLInputElement).blur() : e.key === 'Escape' && setEdit(false))}
        />
      </span>
    );
  if (!due)
    return onSave ? (
      <button type="button" className="op-due add" onClick={(e) => (stop(e), setEdit(true))} title="주문 기한 직접 넣기">
        + 기한
      </button>
    ) : null;
  const late = !linked && due < todayIso();
  const why = own ? `직접 고친 날짜${auto ? ` (자동 계산: ${dot(auto)})` : ''}` : `오픈일 ${dot(openDate)} − 1주 − 리드타임 ${lead}일 = release ${dot(releaseDate(openDate, lead))} → 이 항목은 거기서 더 빼서 ${dot(due)}`;
  return (
    <span className="op-due-wrap">
      <span
        className={`op-due ${late ? 'late' : ''} ${linked ? 'ok' : ''} ${own ? 'own' : ''} ${onSave ? 'can' : ''}`}
        title={onSave ? `${why} · 눌러서 날짜 고치기` : why}
        onClick={onSave ? (e) => (stop(e), setEdit(true)) : undefined}
      >
        {Number(due.slice(5, 7))}.{Number(due.slice(8, 10))}까지 주문 필요{onSave && ' ✎'}
      </span>
      {own && onSave && (
        <button type="button" className="op-due-reset" title={auto ? `자동 계산(${dot(auto)})으로 되돌리기` : '직접 넣은 기한 지우기'} onClick={(e) => (stop(e), onSave(undefined))}>
          ↺
        </button>
      )}
    </span>
  );
}
/** 오픈일 옆: release date · 리드타임 (ERP 값 · 눌러서 직접 고치기 — 예측이라 누구나) */
function ReleaseInfo({ openDate, lead, erpLead, onSave }: { openDate?: string; lead?: number; erpLead?: number; onSave?: (v: number | undefined) => void }) {
  const [edit, setEdit] = useState(false);
  const [t, setT] = useState('');
  const own = lead !== undefined && lead !== erpLead;
  const open = () => {
    if (!onSave) return;
    setT(lead === undefined ? '' : String(lead));
    setEdit(true);
  };
  const done = () => {
    setEdit(false);
    const n = t.trim() === '' ? undefined : Math.round(Number(t));
    if (n !== undefined && (!Number.isFinite(n) || n < 0)) return;
    if (n !== lead) onSave?.(n === erpLead ? undefined : n);
  };
  const leadBox = edit ? (
    <input className="op-lead-in" autoFocus inputMode="numeric" value={t} onChange={(e) => setT(e.target.value)} onBlur={done} onKeyDown={(e) => (e.key === 'Enter' ? (e.target as HTMLInputElement).blur() : e.key === 'Escape' && setEdit(false))} placeholder="일" />
  ) : (
    <button type="button" className={`op-lead ${own ? 'own' : ''}`} disabled={!onSave} onClick={open} title={onSave ? `리드타임은 예측이라 직접 고칠 수 있어요${erpLead !== undefined ? ` (ERP ${erpLead}일)` : ''}` : undefined}>
      리드타임 {lead === undefined ? '?' : `${lead}일`}
      {onSave && ' ✎'}
    </button>
  );
  if (!openDate)
    return (
      <span className="muted small op-rel">
        오픈일을 넣으면 항목마다 '언제까지 주문' 이 나와요 · {leadBox}
      </span>
    );
  return (
    <span className="muted small op-rel" title="release date = 오픈일 − 1주 − 리드타임">
      {lead === undefined ? 'ERP 리드타임이 없어서 주문 기한을 못 정해요 — 직접 넣어 주세요' : `release ${dot(releaseDate(openDate, lead))}`} · {leadBox}
      {own && onSave && (
        <button type="button" className="link small" onClick={() => onSave(undefined)} title="ERP 리드타임으로 되돌리기">
          ↺ ERP {erpLead === undefined ? '없음' : `${erpLead}일`}
        </button>
      )}
    </span>
  );
}

export default function OpenOrders({ tabs }: { tabs: ReactNode }) {
  const access = useAccess();
  const { data, save: saveItem } = useStore();
  const team = access.viewTeam;
  const [tplOpen, setTplOpen] = useState(false);
  // 업체 공유받은 조: 그 업체의 오픈 매장도 같이 (공유 기간 안)
  const shares = useCompanyShares().filter((s) => s.toTeam === team && isActive(s));
  const stores = useOpenStores(team, shares);
  const canEdit = !access.auditor && (access.role === 'admin' || access.role === 'member' || access.role === null);
  const companies = useMemo(() => new Map((data.companies as Company[]).map((c) => [c.id, c])), [data.companies]);
  const orders = data.orders as Order[];
  const orderById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);
  // 같은 주문이 몇 매장에 연결됐나 (합쳐서 넣은 주문)
  const linkCount = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const s of stores ?? []) for (const sec of s.sections) for (const oid of sec.orderIds) m.set(oid, new Set([...(m.get(oid) ?? []), s.id]));
    return m;
  }, [stores]);
  const [pick, setPickState] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(PICK) ?? '[]') as string[];
    } catch {
      return [];
    }
  });
  const setPick = (ids: string[]) => {
    setPickState(ids);
    try {
      localStorage.setItem(PICK, JSON.stringify(ids));
    } catch {
      /* 무시 */
    }
  };
  const [creating, setCreating] = useState(false);
  const shown = (stores ?? []).filter((s) => pick.includes(s.id));
  // ERP 거래처 정보의 리드타임 (매장코드 앞 4자리로 불러온 지점별 LEAD_TIME_DAYS)
  const leads = useStoreLeads([...shown.map((s) => s.storeId.slice(0, 4)).filter((c) => c.length === 4), ...shown.flatMap((s) => companies.get(s.companyId)?.storeCodes ?? [])]);
  //   임시 매장(ERP 코드 없음)은 그 업체 다른 매장들의 리드타임 (가장 많은 값)
  const leadOf = (st: OpenStore): number | undefined => (typeof st.leadDays === 'number' ? st.leadDays : erpLeadOf(st));
  const erpLeadOf = (st: OpenStore): number | undefined => {
    if (st.storeId && typeof leads[st.storeId] === 'number') return leads[st.storeId];
    const codes = companies.get(st.companyId)?.storeCodes ?? [];
    const n = new Map<number, number>();
    for (const [sid, v] of Object.entries(leads)) if (typeof v === 'number' && codes.some((c) => sid.startsWith(c))) n.set(v, (n.get(v) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  const flip = (id: string) => setPick(pick.includes(id) ? pick.filter((x) => x !== id) : [...pick, id]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>주문 관리</h1>
          <p className="muted">새로 여는 매장마다 항목(매장 초도 · 재고 · 비품 · 아크릴장 · 샘플 · 매대 · 고리)별로 주문을 연결해 두고 진행을 같이 봐요. 매장을 여러 개 고르면 한 화면에 같이 보여요 (주문 하나를 여러 매장에 같이 연결할 수 있어요).</p>
        </div>
      </div>
      {tabs}
      <div className="card toolbar op-toolbar">
        <span className="op-chips">
          {(stores ?? []).map((s) => {
            const c = companies.get(s.companyId);
            return (
              <button key={s.id} className={`cchip ${pick.includes(s.id) ? 'on' : ''}`} onClick={() => flip(s.id)} title={`${c?.name ?? ''} · ${s.storeId}${s.openDate ? ` · 오픈 ${dot(s.openDate)}` : ''}`}>
                <span className="dot" style={{ background: c?.color ?? '#999' }} />
                {s.storeName}
                {s.openDate && <small className="muted"> {dot(s.openDate).slice(5)}</small>}
                {s.team !== team && <span className="tag shared small">🔗{s.team}조</span>}
              </button>
            );
          })}
          {stores && stores.length > 1 && (
            <button className="link small" onClick={() => setPick(pick.length === stores.length ? [] : stores.map((s) => s.id))}>
              {pick.length === stores.length ? '모두 해제' : '모두 보기'}
            </button>
          )}
        </span>
        {canEdit && (
          <span className="op-tool-btns">
            <button onClick={() => setTplOpen(true)} title="업체마다 매장을 만들 때 들어갈 항목 · 지울 수 있는 항목">
              ⚙ 업체별 항목 설정
            </button>
            <button className="primary" onClick={() => setCreating(true)}>
              + 매장 생성
            </button>
          </span>
        )}
      </div>
      {stores === null ? (
        <p className="muted small">불러오는 중…</p>
      ) : !stores.length ? (
        <p className="muted">아직 오픈 매장이 없어요. <b>+ 매장 생성</b>으로 시작해요.</p>
      ) : !shown.length ? (
        <p className="muted">위에서 볼 매장을 골라 주세요 (여러 개 고르면 같이 보여요).</p>
      ) : (
        shown.length > 1 ? (
          // 여러 매장: 한 표로 (항목 = 줄 · 매장 = 칸) — 여러 매장에 같이 넣은 주문은 그 매장 칸들을 가로질러 하나로
          <MultiView stores={shown} all={stores ?? []} leadOf={leadOf} erpLeadOf={erpLeadOf} companies={companies} orders={orders} orderById={orderById} linkCount={linkCount} canEdit={canEdit} onClose={flip} />
        ) : (
          <div className="op-grid">
            {shown.map((s) => (
              <StoreCard key={s.id} s={s} all={stores ?? []} lead={leadOf(s)} erpLead={erpLeadOf(s)} c={companies.get(s.companyId)} orders={orders} orderById={orderById} linkCount={linkCount} canEdit={canEdit} sharedFrom={s.team !== team ? s.team : undefined} onClose={() => flip(s.id)} />
            ))}
          </div>
        )
      )}
      {tplOpen && (
        <SectionTemplates
          companies={(data.companies as (Company & { _src?: string })[]).filter((c) => !c.team && !c._src && c.kind !== 'other')}
          first={shown[0]?.companyId}
          onSave={(c) => saveItem('companies', c)}
          onClose={() => setTplOpen(false)}
        />
      )}
      {creating && (
        <CreateStore
          team={team}
          companies={(data.companies as (Company & { _src?: string })[]).filter((c) => !c.team && !c._src && c.kind !== 'other')}
          existing={stores ?? []}
          by={access.accountName || access.email || undefined}
          onClose={() => setCreating(false)}
          onMade={(id) => (setPick([...pick, id]), setCreating(false))}
        />
      )}
    </div>
  );
}

/** 매장 한 장: 항목마다 연결한 주문 · 진행 단계 */
function StoreCard({ s, all, lead, erpLead, c, orders, orderById, linkCount, canEdit, sharedFrom, onClose }: { s: OpenStore; all: OpenStore[]; lead?: number; erpLead?: number; c?: Company; orders: Order[]; orderById: Map<string, Order>; linkCount: Map<string, Set<string>>; canEdit: boolean; sharedFrom?: string; onClose: () => void }) {
  const save = (next: Partial<OpenStore>) => void saveOpenStore({ ...s, ...next });
  const [picking, setPicking] = useState<string | null>(null); // 주문 고르는 창을 연 항목
  const [adding, setAdding] = useState<string | null>(null); // '+ 주문 항목 추가' 를 누르면 그 자리에 이름 칸
  // 항목 추가 · (원하면) 바로 주문 고르기 창
  const addSec = (link = false) => {
    const label = (adding ?? '').trim();
    if (label) {
      const id = uid();
      save({ sections: [...s.sections, { id, kind: 'custom', label, orderIds: [] }] });
      if (link) setPicking(id);
    }
    setAdding(null);
  };
  const pickSec = picking ? s.sections.find((x) => x.id === picking) : undefined;
  const setSec = (id: string, f: (x: OpenSection) => OpenSection | null) => save({ sections: s.sections.map((x) => (x.id === id ? f(x) : x)).filter((x): x is OpenSection => !!x) });
  // 연결할 주문 후보: 이 업체 주문 (최근 것 먼저)
  const candidates = orders.filter((o) => o.companyId === s.companyId).sort((a, b) => String(b.orderDate ?? b.createdAt ?? '').localeCompare(String(a.orderDate ?? a.createdAt ?? '')));
  const linked = s.sections.flatMap((x) => x.orderIds);
  const total = [...new Set(linked)].reduce((a, id) => a + (orderById.get(id)?.amountKRW ?? 0), 0);
  return (
    <section className="card op-card">
      <div className="op-head">
        <span className="dot" style={{ background: c?.color ?? '#999' }} />
        <div className="op-title">
          <b>{s.storeName}</b>
          <span className="muted small">
            <ErpLink st={s} c={c} all={all} canEdit={canEdit} />
            {c?.name ?? ''} {s.storeId && `· ${s.storeId}`}
            {sharedFrom && <span className="tag shared small" title="다른 조가 공유한 업체의 매장 — 같이 보고 고칠 수 있어요 (기간 동안)"> 🔗 {sharedFrom}조 공유</span>}
          </span>
        </div>
        <label className="small op-open">
          오픈일 <input type="date" value={s.openDate ?? ''} disabled={!canEdit} onChange={(e) => save({ openDate: e.target.value || undefined })} />
        </label>
        <ReleaseInfo openDate={s.openDate} lead={lead} erpLead={erpLead} onSave={canEdit ? (v) => save({ leadDays: v }) : undefined} />
        <button className="icon-btn" title="이 매장 닫기 (화면에서만)" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="op-sum small muted">
        연결한 주문 {new Set(linked).size}건{total ? ` · ${won(total)}` : ''}
      </div>
      {/* 항목 한 줄: 왼쪽 이름 · 오른쪽 연결한 주문 + 연결 버튼 */}
      <div className="op-secs">
        {s.sections.map((sec) => (
          <div key={sec.id} className="op-sec">
            <div className="op-sec-name">
              <b>{sec.label}</b>
              {canRemoveSec(sec, c) && sec.kind !== 'custom' && <span className="tag gray small">선택</span>}
              <DueTag kind={sec.kind} openDate={s.openDate} lead={lead} linked={!!sec.orderIds.length} own={sec.due} onSave={canEdit ? (v) => setSec(sec.id, (x) => ({ ...x, due: v })) : undefined} />
            </div>
            {/* 주문 칸: 칸 전체를 누르면 주문 고르기 창 */}
            <div
              className={`op-orders op-slot ${canEdit ? 'can' : ''} ${sec.orderIds.length ? '' : 'empty'}`}
              role={canEdit ? 'button' : undefined}
              tabIndex={canEdit ? 0 : undefined}
              title={canEdit ? '눌러서 주문 연결' : undefined}
              onClick={() => canEdit && setPicking(sec.id)}
              onKeyDown={(e) => canEdit && e.key === 'Enter' && setPicking(sec.id)}
            >
              {sec.orderIds.map((oid) => {
                const o = orderById.get(oid);
                const n = linkCount.get(oid)?.size ?? 1;
                return (
                  <span key={oid} className={`op-order ${o && isOrderDone(o) ? 'done' : ''}`} title={o ? `${o.name} · 주문일 ${dot(o.orderDate)}${o.amountKRW ? ` · ${won(o.amountKRW)}` : ''}\n${ORDER_STEPS.map((st) => `${o[st.key] ? '✓' : '·'} ${st.label}`).join('  ')}` : ''}>
                    {o ? (
                      <>
                        <span className="op-steps">
                          {ORDER_STEPS.map((st) => (
                            <i key={st.key} className={o[st.key] ? 'on' : ''} />
                          ))}
                        </span>
                        <span className="op-o-name">{o.name}</span>
                        {o.packListDone && <span className="op-tag ok">패킹 ✓</span>}
                        {n > 1 && <span className="op-tag multi">🔗{n}</span>}
                      </>
                    ) : (
                      <span className="muted small">지워진 주문</span>
                    )}
                    {canEdit && (
                      <button
                        className="op-x"
                        title="연결 끊기"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSec(sec.id, (x) => ({ ...x, orderIds: x.orderIds.filter((id) => id !== oid) }));
                        }}
                      >
                        ✕
                      </button>
                    )}
                  </span>
                );
              })}
              {!sec.orderIds.length && <span className="op-slot-ph">{canEdit ? '+ 주문 연결' : '-'}</span>}
              {canEdit && !!sec.orderIds.length && <span className="op-slot-more">+</span>}
            </div>
            <div className="op-sec-act">
              {canEdit && canRemoveSec(sec, c) && (
                <button className="op-x" title="이 항목 지우기 (연결한 주문은 그대로)" onClick={() => confirm(`'${sec.label}' 항목을 지울까요? (연결한 주문은 그대로 있어요)`) && setSec(sec.id, () => null)}>
                  🗑
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {pickSec && (
        <OrderPick
          title={`${s.storeName} · ${pickSec.label}`}
          candidates={candidates}
          picked={pickSec.orderIds}
          linkCount={linkCount}
          onToggle={(oid) => setSec(pickSec.id, (x) => ({ ...x, orderIds: x.orderIds.includes(oid) ? x.orderIds.filter((id) => id !== oid) : [...x.orderIds, oid] }))}
          onClose={() => setPicking(null)}
        />
      )}
      {canEdit && (
        <div className="op-foot">
          {adding === null ? (
            <button className="small" onClick={() => setAdding('')}>
              + 주문 항목 추가
            </button>
          ) : (
            <span className="op-add-sec">
              <input
                autoFocus
                placeholder="항목 이름 (예: 추가 재고, 포스터)"
                value={adding}
                onChange={(e) => setAdding(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) addSec(true);
                  if (e.key === 'Escape') setAdding(null);
                }}
              />
              <button className="primary small" disabled={!adding.trim()} onClick={() => addSec(true)} title="항목을 만들고 바로 주문 고르기">
                추가 + 주문 연결
              </button>
              <button className="small" disabled={!adding.trim()} onClick={() => addSec()} title="주문은 나중에 연결">
                추가만
              </button>
              <button className="link small" onClick={() => setAdding(null)}>
                취소
              </button>
            </span>
          )}
          {!sharedFrom && (
            <button className="link small danger-text" onClick={() => confirm(`'${s.storeName}' 오픈 매장을 지울까요? (주문은 그대로 있어요)`) && void deleteOpenStore(s.id)}>
              매장 지우기
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** + 매장 생성: 업체 → 설정 › 매장 설정의 지점 목록에서 고르기 (없으면 직접) */
function CreateStore({ team, companies, existing, by, onClose, onMade }: { team: string; companies: Company[]; existing: OpenStore[]; by?: string; onClose: () => void; onMade: (id: string) => void }) {
  const withCodes = companies.filter((c) => c.storeCodes?.length);
  const [cid, setCid] = useState(withCodes[0]?.id ?? companies[0]?.id ?? '');
  const c = companies.find((x) => x.id === cid);
  const branches = useStoreBranches(c?.storeCodes ?? []);
  const list = useMemo(() => {
    const m = new Map<string, string>();
    for (const [sid, name] of Object.entries(branches)) if ((c?.storeCodes ?? []).some((code) => sid.startsWith(code))) m.set(sid, name);
    for (const sid of Object.keys(c?.storeAreas ?? {})) if (!m.has(sid)) m.set(sid, '');
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [branches, c]);
  const [q, setQ] = useState('');
  const [manual, setManual] = useState({ id: '', name: '' });
  // 매장을 누르면 바로 만들지 않고 아래에서 한 번 더 확인
  const [sel, setSel] = useState<{ sid: string; name: string; manual?: boolean } | null>(null);
  const tpl = templateOf(c);
  const have = new Set(existing.filter((x) => x.companyId === cid).map((x) => x.storeId));
  const make = async (storeId: string, storeName: string, manual = false) => {
    const s: OpenStore = { id: uid(), team, companyId: cid, storeId, storeName: storeName || storeId, ...(manual ? { manual: true } : {}), sections: newSections(tpl), createdAt: new Date().toISOString(), by };
    try {
      await saveOpenStore(s);
      onMade(s.id);
    } catch (e) {
      alert(`만들지 못했어요: ${(e as Error).message}\n(서버 규칙을 새로 올렸는지 확인해 주세요 — deploy.bat)`);
    }
  };
  const nq = q.trim().toLowerCase();
  return (
    <Modal title="🏪 매장 생성" onClose={onClose}>
      <div className="op-create">
        <label className="small">
          업체{' '}
          <select value={cid} onChange={(e) => (setCid(e.target.value), setSel(null))}>
            {companies.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
                {x.storeCodes?.length ? ` (${x.storeCodes.join(', ')})` : ''}
              </option>
            ))}
          </select>
        </label>
        <input className="search" placeholder="🔍 매장 이름 · 코드" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="op-branches">
          {list.filter(([sid, name]) => !nq || `${sid} ${name}`.toLowerCase().includes(nq)).length ? (
            list
              .filter(([sid, name]) => !nq || `${sid} ${name}`.toLowerCase().includes(nq))
              .map(([sid, name]) => (
                <button key={sid} className={`op-branch ${sel && !sel.manual && sel.sid === sid ? 'on' : ''}`} disabled={have.has(sid)} onClick={() => setSel({ sid, name })}>
                  <b>{name || sid}</b> <span className="muted small">{sid}</span>
                  {have.has(sid) && <span className="tag gray small">이미 있음</span>}
                </button>
              ))
          ) : (
            <p className="muted small">설정 › 매장 설정에 이 업체 매장이 없어요. 아래에 직접 넣어 주세요.</p>
          )}
        </div>
        <div className="op-manual small">
          <span className="muted">ERP 에 아직 없는 매장은 임시로:</span>
          <input placeholder="매장 이름 (임시)" value={manual.name} onChange={(e) => setManual({ ...manual, name: e.target.value })} />
          <input placeholder="매장코드 (알면)" value={manual.id} onChange={(e) => setManual({ ...manual, id: e.target.value.trim() })} style={{ width: 110 }} />
          <button className="small" disabled={!manual.name.trim() && !manual.id} onClick={() => setSel({ sid: manual.id, name: manual.name.trim(), manual: true })}>
            임시 매장으로 고르기
          </button>
          <span className="muted">— 나중에 ERP 에 생기면 매장 이름 옆 🔗 ERP 매장과 연결 (ERP 코드 · 이름으로 바뀜)</span>
        </div>
        {sel ? (
          <div className="op-confirm">
            <div>
              <b>이 매장을 만들까요?</b>
              <div className="small">
                {c?.name} · <b>{sel.name || sel.sid}</b> {sel.sid && <span className="muted">{sel.sid}</span>} {sel.manual && <span className="tag gray small">임시</span>}
              </div>
              <div className="small muted">들어갈 항목: {tpl.map((t) => `${t.label}${t.optional ? '(선택)' : ''}`).join(' · ')}</div>
            </div>
            <span className="op-confirm-btns">
              <button className="link small" onClick={() => setSel(null)}>
                취소
              </button>
              <button className="primary" onClick={() => void make(sel.sid, sel.name, !!sel.manual)}>
                만들기
              </button>
            </span>
          </div>
        ) : (
          <p className="muted small" style={{ margin: 0 }}>
            매장을 누르면 아래에서 한 번 더 확인해요. 들어갈 항목: {tpl.map((t) => `${t.label}${t.optional ? '(선택)' : ''}`).join(' · ')} — 위 <b>⚙ 업체별 항목 설정</b>에서 바꿔요.
          </p>
        )}
      </div>
    </Modal>
  );
}

/** 여러 매장 한 표: 항목마다 한 줄 · 매장마다 한 칸
 *  - 한 매장에만 연결한 주문 = 그 매장 칸에
 *  - 여러 매장에 같이 연결한 주문 (합쳐서 넣은 주문) = 그 매장들 칸을 가로지르는 띠 하나
 *  - '합쳐서 연결': 주문 하나를 이 줄의 모든 매장에 한 번에 */
function MultiView({ stores, all, leadOf, erpLeadOf, companies, orders, orderById, linkCount, canEdit, onClose }: { stores: OpenStore[]; all: OpenStore[]; leadOf: (st: OpenStore) => number | undefined; erpLeadOf: (st: OpenStore) => number | undefined; companies: Map<string, Company>; orders: Order[]; orderById: Map<string, Order>; linkCount: Map<string, Set<string>>; canEdit: boolean; onClose: (id: string) => void }) {
  // 줄: 첫 매장 항목 순서 → 다른 매장에만 있는 항목은 뒤에 (이름이 같으면 같은 줄)
  const rows: string[] = [];
  for (const st of stores) for (const sec of st.sections) if (!rows.includes(sec.label)) rows.push(sec.label);
  const secOf = (st: OpenStore, label: string) => st.sections.find((x) => x.label === label);
  const [pick, setPick] = useState<{ label: string; store?: string } | null>(null); // store 가 없으면 '합쳐서 연결'
  const saveSec = (st: OpenStore, label: string, f: (ids: string[]) => string[]) => {
    const sec = secOf(st, label);
    const sections = sec ? st.sections.map((x) => (x.label === label ? { ...x, orderIds: f(x.orderIds) } : x)) : [...st.sections, { id: uid(), kind: 'custom', label, orderIds: f([]) }];
    void saveOpenStore({ ...st, sections });
  };
  const companyIds = new Set(stores.map((x) => x.companyId));
  const candAll = orders.filter((o) => companyIds.has(o.companyId ?? '')).sort((a, b) => String(b.orderDate ?? b.createdAt ?? '').localeCompare(String(a.orderDate ?? a.createdAt ?? '')));
  const cols = `200px repeat(${stores.length}, minmax(150px, 1fr))${canEdit ? ' 104px' : ''}`;
  const chip = (oid: string, onX?: () => void) => {
    const o = orderById.get(oid);
    return (
      <span key={oid} className={`op-order ${o && isOrderDone(o) ? 'done' : ''}`} title={o ? `${o.name} · 주문일 ${dot(o.orderDate)}${o.amountKRW ? ` · ${won(o.amountKRW)}` : ''}` : ''}>
        {o ? (
          <>
            <span className="op-steps">
              {ORDER_STEPS.map((st) => (
                <i key={st.key} className={o[st.key] ? 'on' : ''} />
              ))}
            </span>
            <span className="op-o-name">{o.name}</span>
            {o.packListDone && <span className="op-tag ok">패킹 ✓</span>}
          </>
        ) : (
          <span className="muted small">지워진 주문</span>
        )}
        {canEdit && onX && (
          <button
            className="op-x"
            title="연결 끊기"
            onClick={(e) => {
              e.stopPropagation();
              onX();
            }}
          >
            ✕
          </button>
        )}
      </span>
    );
  };
  const pickStores = pick ? (pick.store ? stores.filter((x) => x.id === pick.store) : stores) : [];
  return (
    <section className="card op-multi">
      <div className="op-mgrid" style={{ gridTemplateColumns: cols }}>
        {/* 머리줄: 매장 */}
        <div className="op-mh" />
        {stores.map((st) => {
          const c = companies.get(st.companyId);
          return (
            <div key={st.id} className="op-mh">
              <span className="dot" style={{ background: c?.color ?? '#999' }} />
              <div className="op-title">
                <b>{st.storeName}</b>
                <span className="muted small">
                  <ErpLink st={st} c={c} all={all} canEdit={canEdit} />
                  {c?.name ?? ''} {st.storeId && `· ${st.storeId}`}
                </span>
                <label className="small op-open">
                  오픈 <input type="date" value={st.openDate ?? ''} disabled={!canEdit} onChange={(e) => void saveOpenStore({ ...st, openDate: e.target.value || undefined })} />
                </label>
                <ReleaseInfo openDate={st.openDate} lead={leadOf(st)} erpLead={erpLeadOf(st)} onSave={canEdit ? (v) => void saveOpenStore({ ...st, leadDays: v }) : undefined} />
              </div>
              <button className="icon-btn" title="이 매장 빼고 보기" onClick={() => onClose(st.id)}>
                ✕
              </button>
            </div>
          );
        })}
        {canEdit && <div className="op-mh" />}
        {rows.map((label, ri) => {
          const r = 2 + ri * 2; // 줄마다 2칸: 위 = 매장별 · 아래 = 같이 넣은 주문 띠
          // 이 줄에서 매장마다 연결한 주문 → 2곳 이상에 있는 주문은 '같이'
          const per = stores.map((st) => secOf(st, label)?.orderIds ?? []);
          const together = [...new Set(per.flat())].filter((oid) => per.filter((ids) => ids.includes(oid)).length > 1);
          return (
            <div key={label} className="op-mrow" style={{ display: 'contents' }}>
              <div className="op-mname" style={{ gridRow: `${r} / span 2`, gridColumn: 1 }}>
                {label}
              </div>
              {stores.map((st, ci) => {
                const sec = secOf(st, label);
                const own = (sec?.orderIds ?? []).filter((oid) => !together.includes(oid));
                return (
                  <div
                    key={st.id}
                    className={`op-orders op-slot ${canEdit ? 'can' : ''} ${own.length ? '' : 'empty'} ${sec ? '' : 'none'}`}
                    style={{ gridRow: r, gridColumn: ci + 2 }}
                    role={canEdit ? 'button' : undefined}
                    tabIndex={canEdit ? 0 : undefined}
                    onClick={() => canEdit && setPick({ label, store: st.id })}
                  >
                    {sec && <DueTag kind={sec.kind} openDate={st.openDate} lead={leadOf(st)} linked={!!sec.orderIds.length} own={sec.due} onSave={canEdit ? (v) => void saveOpenStore({ ...st, sections: st.sections.map((x) => (x.id === sec.id ? { ...x, due: v } : x)) }) : undefined} />}
                    {own.map((oid) => chip(oid, () => saveSec(st, label, (ids) => ids.filter((x) => x !== oid))))}
                    {!own.length && <span className="op-slot-ph">{canEdit ? (sec ? '+ 이 매장만' : '+ (항목 없음)') : '-'}</span>}
                  </div>
                );
              })}
              {canEdit && (
                <div className="op-mact" style={{ gridRow: r, gridColumn: stores.length + 2 }}>
                  <button className="op-add" onClick={() => setPick({ label })} title="주문 하나를 이 줄의 모든 매장에 한 번에 연결 (합쳐서 넣은 주문)">
                    🔗 합쳐서 연결
                  </button>
                </div>
              )}
              {/* 같이 넣은 주문: 그 매장 칸들을 가로질러 */}
              {together.map((oid) => {
                const idx = stores.map((st, i) => (secOf(st, label)?.orderIds.includes(oid) ? i : -1)).filter((i) => i >= 0);
                return (
                  <div key={oid} className="op-mband" style={{ gridRow: r + 1, gridColumn: `${idx[0] + 2} / ${idx[idx.length - 1] + 3}` }} title={`같이 넣은 주문: ${idx.map((i) => stores[i].storeName).join(' · ')}`}>
                    {chip(oid, () => idx.forEach((i) => saveSec(stores[i], label, (ids) => ids.filter((x) => x !== oid))))}
                    <span className="op-mband-who">🔗 {idx.map((i) => stores[i].storeName).join(' · ')}</span>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      {pick && (
        <OrderPick
          title={`${pick.store ? stores.find((x) => x.id === pick.store)?.storeName : stores.map((x) => x.storeName).join(' + ')} · ${pick.label}${pick.store ? '' : ' (합쳐서)'}`}
          candidates={pick.store ? candAll.filter((o) => o.companyId === stores.find((x) => x.id === pick.store)?.companyId) : candAll}
          // 합쳐서: 모든 매장에 다 연결된 주문만 체크된 걸로
          picked={(() => {
            const lists = pickStores.map((st) => secOf(st, pick.label)?.orderIds ?? []);
            return lists.length ? lists.reduce((a, b) => a.filter((x) => b.includes(x))) : [];
          })()}
          linkCount={linkCount}
          onToggle={(oid) => {
            const allHave = pickStores.every((st) => (secOf(st, pick.label)?.orderIds ?? []).includes(oid));
            for (const st of pickStores) saveSec(st, pick.label, (ids) => (allHave ? ids.filter((x) => x !== oid) : ids.includes(oid) ? ids : [...ids, oid]));
          }}
          onClose={() => setPick(null)}
        />
      )}
    </section>
  );
}

/** 주문 고르기 창: 주문마다 주문일 · 매장코드 · 금액 · 진행 단계 · 패킹 · 다른 매장 연결을 보면서 체크 */
function OrderPick({ title, candidates, picked, linkCount, onToggle, onClose }: { title: string; candidates: Order[]; picked: string[]; linkCount: Map<string, Set<string>>; onToggle: (oid: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [hideDone, setHideDone] = useState(true);
  const nq = q.trim().toLowerCase();
  const list = candidates.filter(
    (o) => (picked.includes(o.id) || !hideDone || !isOrderDone(o)) && (!nq || `${o.name} ${o.storeCode ?? ''} ${o.expNo ?? ''} ${o.orderDate ?? ''} ${dot(o.orderDate)}`.toLowerCase().includes(nq)),
  );
  return (
    <Modal title={`🔗 주문 연결 · ${title}`} onClose={onClose} wide>
      <div className="op-pick">
        <div className="op-pick-tools">
          <input className="search" autoFocus placeholder="🔍 주문명 · 매장코드 · 수출번호 · 주문일" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="small">
            <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> 완료된 주문 숨기기
          </label>
          <span className="muted small">{picked.length}건 연결됨</span>
        </div>
        <div className="table-scroll">
          <table className="op-pick-table">
            <thead>
              <tr>
                <th />
                <th>주문</th>
                <th>주문일</th>
                <th>매장코드</th>
                <th className="num">원화</th>
                <th>진행</th>
                <th>관리부</th>
                <th>다른 매장</th>
              </tr>
            </thead>
            <tbody>
              {list.map((o) => {
                const on = picked.includes(o.id);
                const n = linkCount.get(o.id)?.size ?? 0;
                return (
                  <tr key={o.id} className={`${on ? 'on' : ''} ${isOrderDone(o) ? 'done' : ''}`} onClick={() => onToggle(o.id)}>
                    <td>
                      <input type="checkbox" checked={on} readOnly />
                    </td>
                    <td className="op-pick-name">
                      <b>{o.name}</b>
                      {o.expNo && <span className="muted small"> {o.expNo}</span>}
                    </td>
                    <td className="nowrap">{dot(o.orderDate) || '-'}</td>
                    <td>{o.storeCode || '-'}</td>
                    <td className="num nowrap">{won(o.amountKRW) || '-'}</td>
                    <td>
                      <span className="op-steps" title={ORDER_STEPS.map((st) => `${o[st.key] ? '✓' : '·'} ${st.label}`).join('\n')}>
                        {ORDER_STEPS.map((st) => (
                          <i key={st.key} className={o[st.key] ? 'on' : ''} />
                        ))}
                      </span>
                      <span className="muted small"> {ORDER_STEPS.filter((st) => o[st.key]).length}/5</span>
                    </td>
                    <td className="nowrap small">{o.packListDone ? <span className="op-tag ok">패킹 ✓</span> : o.packListDone === false ? <span className="muted">패킹 중</span> : '-'}</td>
                    <td className="small">{n ? <span className="op-tag multi">🔗 {n}매장</span> : '-'}</td>
                  </tr>
                );
              })}
              {!list.length && (
                <tr>
                  <td colSpan={8} className="muted small">
                    맞는 주문이 없어요.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
          <button className="primary" onClick={onClose}>
            완료
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** 임시 매장 → ERP 매장과 연결: 그 업체 지점 목록(설정 › 매장 설정 · ERP 거래처 정보)에서 고르면 ERP 코드 · 이름으로 바뀜 */
function ErpLink({ st, c, all, canEdit }: { st: OpenStore; c?: Company; all: OpenStore[]; canEdit: boolean }) {
  const [open, setOpen] = useState(false);
  const unlinked = !!st.manual || !st.storeId;
  if (!unlinked) return null;
  return (
    <>
      <span className="tag small op-temp" title={st.manualName ? `원래 이름 ${st.manualName}` : 'ERP 매장과 아직 연결 안 된 임시 매장'}>
        임시
      </span>{' '}
      {canEdit && (
        <button className="link small op-link-erp" onClick={() => setOpen(true)}>
          🔗 ERP 매장과 연결
        </button>
      )}{' '}
      {open && <ErpLinkModal st={st} c={c} all={all} onClose={() => setOpen(false)} />}
    </>
  );
}
function ErpLinkModal({ st, c, all, onClose }: { st: OpenStore; c?: Company; all: OpenStore[]; onClose: () => void }) {
  const branches = useStoreBranches(c?.storeCodes ?? []);
  const [q, setQ] = useState('');
  const used = new Set(all.filter((x) => x.id !== st.id && x.companyId === st.companyId && !x.manual).map((x) => x.storeId));
  const nq = q.trim().toLowerCase();
  const list = Object.entries(branches)
    .filter(([sid]) => (c?.storeCodes ?? []).some((code) => sid.startsWith(code)))
    .filter(([sid, name]) => !nq || `${sid} ${name}`.toLowerCase().includes(nq))
    .sort((a, b) => a[0].localeCompare(b[0]));
  const link = async (sid: string, name: string) => {
    if (!confirm(`'${st.storeName}' 을(를) ERP 매장 ${name || sid} (${sid}) 와 연결할까요? 이름이 ERP 이름으로 바뀌어요.`)) return;
    try {
      await saveOpenStore({ ...st, storeId: sid, storeName: name || sid, manual: undefined, manualName: st.manualName ?? st.storeName });
      onClose();
    } catch (e) {
      alert(`연결하지 못했어요: ${(e as Error).message}`);
    }
  };
  return (
    <Modal title={`🔗 ERP 매장과 연결 · ${st.storeName}`} onClose={onClose}>
      <div className="op-create">
        <p className="muted small" style={{ margin: 0 }}>
          {c?.name ?? ''} 의 ERP 매장 (설정 › 🏬 매장 설정의 지점 목록) 중에서 골라요. 연결하면 매장코드 · 이름이 ERP 것으로 바뀌고, 연결한 주문 · 오픈일은 그대로예요.
        </p>
        <input className="search" autoFocus placeholder="🔍 매장 이름 · 코드" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="op-branches">
          {list.length ? (
            list.map(([sid, name]) => (
              <button key={sid} className="op-branch" disabled={used.has(sid)} onClick={() => void link(sid, name)}>
                <b>{name || sid}</b> <span className="muted small">{sid}</span>
                {used.has(sid) && <span className="tag gray small">이미 있음</span>}
              </button>
            ))
          ) : (
            <p className="muted small">아직 ERP 에 이 업체 매장이 안 보여요. 설정 › 🏬 매장 설정에서 ↻ 다시 불러온 뒤 해 주세요.</p>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** ⚙ 업체별 항목 설정: 매장을 만들 때 들어갈 항목 · 순서 · 지울 수 있는지(선택) */
function SectionTemplates({ companies, first, onSave, onClose }: { companies: Company[]; first?: string; onSave: (c: Company) => void; onClose: () => void }) {
  const [cid, setCid] = useState(first && companies.some((x) => x.id === first) ? first : companies[0]?.id ?? '');
  const c = companies.find((x) => x.id === cid);
  type Row = SectionTpl & { on: boolean };
  // 기본 항목은 늘 목록에 (꺼 두면 안 들어감) · 직접 넣은 항목은 뒤에
  const rowsOf = (co?: Company): Row[] => {
    const cur = templateOf(co);
    const rows: Row[] = cur.map((t) => ({ ...t, on: true }));
    for (const d of DEFAULT_SECTIONS) if (!rows.some((r) => r.kind === d.kind)) rows.push({ ...d, on: false });
    return rows;
  };
  const [rows, setRows] = useState<Row[]>(() => rowsOf(c));
  const [add, setAdd] = useState('');
  const pickCo = (id: string) => {
    setCid(id);
    setRows(rowsOf(companies.find((x) => x.id === id)));
  };
  const set = (i: number, p: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const n = [...rows];
    [n[i], n[j]] = [n[j], n[i]];
    setRows(n);
  };
  const isDefault = (k: string) => DEFAULT_SECTIONS.some((d) => d.kind === k);
  const saveIt = () => {
    if (!c) return;
    const tpl = rows.filter((r) => r.on && r.label.trim()).map((r) => ({ kind: r.kind, label: r.label.trim(), ...(r.optional ? { optional: true } : {}) }));
    if (!tpl.length) return alert('항목을 하나 이상 넣어 주세요.');
    onSave({ ...c, openSections: tpl });
    onClose();
  };
  return (
    <Modal title="⚙ 업체별 항목 설정" onClose={onClose}>
      <div className="op-create">
        <label className="small">
          업체{' '}
          <select value={cid} onChange={(e) => pickCo(e.target.value)}>
            {companies.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
                {x.openSections?.length ? ' ✓' : ''}
              </option>
            ))}
          </select>
        </label>
        <p className="muted small" style={{ margin: 0 }}>
          <b>넣기</b>: 이 업체 매장을 만들 때 들어가는 항목 · <b>지울 수 있음</b>: 매장 화면에 '선택'이 붙고 🗑 로 지울 수 있어요 (끄면 꼭 있어야 하는 항목). 지울 수 있는지는 이미 만든 매장에도 바로 적용돼요.
        </p>
        <table className="op-tpl">
          <thead>
            <tr>
              <th>넣기</th>
              <th>항목 이름</th>
              <th>지울 수 있음</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.kind} className={r.on ? '' : 'off'}>
                <td>
                  <input type="checkbox" checked={r.on} onChange={(e) => set(i, { on: e.target.checked })} />
                </td>
                <td>
                  <input value={r.label} onChange={(e) => set(i, { label: e.target.value })} />
                </td>
                <td>
                  <input type="checkbox" checked={!!r.optional} disabled={!r.on} onChange={(e) => set(i, { optional: e.target.checked })} />
                </td>
                <td className="op-tpl-act">
                  <button className="op-x" title="위로" onClick={() => move(i, -1)}>
                    ▲
                  </button>
                  <button className="op-x" title="아래로" onClick={() => move(i, 1)}>
                    ▼
                  </button>
                  {!isDefault(r.kind) && (
                    <button className="op-x" title="이 항목 빼기" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                      🗑
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <span className="op-add-sec">
          <input
            placeholder="항목 더 넣기 (예: 포스터)"
            value={add}
            onChange={(e) => setAdd(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && add.trim()) (setRows([...rows, { kind: `t-${uid()}`, label: add.trim(), on: true, optional: true }]), setAdd(''));
            }}
          />
          <button className="small" disabled={!add.trim()} onClick={() => (setRows([...rows, { kind: `t-${uid()}`, label: add.trim(), on: true, optional: true }]), setAdd(''))}>
            + 추가
          </button>
        </span>
        <div className="op-confirm-btns" style={{ justifyContent: 'space-between' }}>
          <button className="link small" onClick={() => setRows(rowsOf(undefined))} title="기본 항목으로 되돌리기 (저장해야 적용)">
            기본으로 되돌리기
          </button>
          <span className="op-confirm-btns">
            <button className="link small" onClick={onClose}>
              닫기
            </button>
            <button className="primary" disabled={!c} onClick={saveIt}>
              저장
            </button>
          </span>
        </div>
      </div>
    </Modal>
  );
}

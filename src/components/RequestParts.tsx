// 무역사무 요청: 새 요청 창, 상세 창(수정·취소·기록), 작은 표시들
import { MarkArea, MarkView } from './MarkText';
import { fmtCur, useOrderUsd } from '../lib/sales';
import { viewH, viewW } from '../lib/zoom';
import { useWorkTypes } from '../lib/workTypes';
import { useEffect, useRef, useState, type ClipboardEvent, type CSSProperties } from 'react';
import { isOrderDone, ORDER_STEPS, PRIORITIES, REQUEST_STATUS, type Member, type Order, type OrderLink, type Priority, type RequestFile, type RequestStatus, type TradeRequest } from '../types';
import { useSpaceData, useStore } from '../data/store';
import { isLeader, useAccess } from './AuthGate';
import OrderLinkPicker from './OrderLinkPicker';
import { ClaimLinker, LinkedClaims } from './RequestClaims';
import { characterSrc, Modal, Ring } from './ui';
import DateInput from './DateInput';
import { DateCell } from './OrderCells';
import { toISO, today, uid } from '../lib/date';
import { holidayName } from '../lib/holidays';
import { deleteRequestFile, memberLabel, PRIORITY_CLASS, tradeChar, uploadRequestFile, workload, isLeaderRequester, requesterPatch, isOpen } from '../lib/trade';

const dot = (iso?: string) => (iso ? iso.replace(/-/g, '.') : '');

export function PriorityTag({ p }: { p: string }) {
  return <span className={`prio ${PRIORITY_CLASS[p] ?? ''}`}>{p}</span>;
}
export function StatusTag({ s }: { s: RequestStatus }) {
  return <span className={`rstat rs-${s}`}>{REQUEST_STATUS[s]}</span>;
}

/** 사진 넣기: 파일 고르기 + 붙여넣기(Ctrl+V) */
/** 사진이면 true (창 안에서 크게 보기) */
export const isImageFile = (f: RequestFile) => /\.(png|jpe?g|gif|webp|bmp)$/i.test(f.name) || f.url.startsWith('data:image');

/** 사진 크게 보기 (새 창 말고 이 화면 위에) — 바깥·✕·Esc 로 닫기 */
export function ImageZoom({ f, onClose }: { f: RequestFile; onClose: () => void }) {
  // 확대: Ctrl(⌘) + / - / 0, Ctrl+휠, 아래 버튼 — 브라우저 화면 확대 대신 사진만
  const [scale, setScale] = useState(1);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const zoomBy = (k: number) => setScale((x) => Math.min(8, Math.max(0.2, Math.round(x * k * 100) / 100)));
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === '+' || e.key === '=') zoomBy(1.25);
      else if (e.key === '-' || e.key === '_') zoomBy(1 / 1.25);
      else if (e.key === '0') setScale(1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', k, true);
    const el = stage.current;
    const w = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15);
    };
    el?.addEventListener('wheel', w, { passive: false });
    return () => {
      window.removeEventListener('keydown', k, true);
      el?.removeEventListener('wheel', w);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);
  // 화면에 맞는 크기 × 확대 배율
  const fit = nat ? Math.min(1, (viewW() * 0.96) / nat.w, (viewH() - 110) / nat.h) : 1;
  const width = nat ? Math.round(nat.w * fit * scale) : undefined;
  return (
    <div className="img-zoom" role="dialog" aria-label={f.name}>
      <div className="img-zoom-stage" ref={stage} onClick={onClose}>
        <img
          src={f.url}
          alt={f.name}
          style={width ? { width, maxWidth: 'none', maxHeight: 'none' } : undefined}
          onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={() => setScale((x) => (x === 1 ? 2 : 1))}
        />
      </div>
      <div className="img-zoom-bar">
        <span className="img-zoom-name">{f.name}</span>
        <span className="img-zoom-ctl">
          <button onClick={() => zoomBy(1 / 1.25)} aria-label="축소" title="축소 (Ctrl -)">
            −
          </button>
          <button className="pct" onClick={() => setScale(1)} title="화면에 맞추기 (Ctrl 0)">
            {Math.round(scale * 100)}%
          </button>
          <button onClick={() => zoomBy(1.25)} aria-label="확대" title="확대 (Ctrl +)">
            +
          </button>
        </span>
        <a href={f.url} target="_blank" rel="noreferrer">
          원본 새 창 ↗
        </a>
        <button onClick={onClose} aria-label="닫기">
          ✕
        </button>
      </div>
    </div>
  );
}

export function FileBox({ reqId, files, onChange, uploader }: { reqId: string; files: RequestFile[]; onChange: (f: RequestFile[]) => void; uploader?: (f: File) => Promise<RequestFile> }) {
  const [zoom, setZoom] = useState<RequestFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [over, setOver] = useState(false); // 파일을 끌어다 올리는 중
  const add = async (list: File[]) => {
    if (!list.length) return;
    setBusy(true);
    setErr('');
    try {
      const up: RequestFile[] = [];
      for (const f of list) up.push(await (uploader ? uploader(f) : uploadRequestFile(reqId, f)));
      onChange([...files, ...up]);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const onPaste = (e: ClipboardEvent) => {
    const imgs = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'));
    if (imgs.length) {
      e.preventDefault();
      void add(imgs);
    }
  };
  return (
    <div
      className={`rq-files ${over ? 'drag-over' : ''}`}
      onPaste={onPaste}
      tabIndex={0}
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        if (!over) setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setOver(false);
        void add([...e.dataTransfer.files]);
      }}
    >
      {zoom && <ImageZoom f={zoom} onClose={() => setZoom(null)} />}
      {files.map((f, i) => (
        <div key={f.url + i} className="rq-thumb">
          <a
            href={f.url}
            target="_blank"
            rel="noreferrer"
            title={f.name}
            onClick={(e) => {
              if (isImageFile(f)) {
                e.preventDefault();
                setZoom(f);
              }
            }}
          >
            {isImageFile(f) ? <img src={f.url} alt={f.name} /> : <span>📄 {f.name}</span>}
          </a>
          <button
            className="rq-thumb-x"
            title="삭제"
            onClick={() => {
              if (!confirm('이 파일을 지울까요?')) return;
              void deleteRequestFile(f);
              onChange(files.filter((_, j) => j !== i));
            }}
          >
            ×
          </button>
        </div>
      ))}
      <label className="rq-add-file">
        {busy ? '올리는 중…' : '＋ 사진/파일'}
        <input type="file" multiple accept="image/*,.pdf,.xlsx,.xls,.doc,.docx" onChange={(e) => void add([...(e.target.files ?? [])])} hidden />
      </label>
      <span className="muted small">{over ? '여기에 놓으면 올라가요' : '파일을 여기로 끌어다 놓거나, 캡처한 사진은 여기를 누르고 Ctrl+V 로 붙여넣어도 돼요'}</span>
      {err && <span className="rq-err">{err}</span>}
    </div>
  );
}

type Draft = Pick<TradeRequest, 'title' | 'body' | 'storeCode' | 'orderDate' | 'orderDateTo' | 'orderLink' | 'moreLinks' | 'claimLinks' | 'longTerm' | 'dueDate' | 'workType' | 'requesterId' | 'assigneeId' | 'files'> & { priority?: Priority };

export const SAME_DAY_MSG = '당일 업무는 팀장님께 확인 받은 후 의뢰 가능합니다.\n팀장님 및 무역사무팀원에게 확인 부탁드립니다.';
/** 무역사무 요청 페이지·요청 창 위 고정 안내 */
export function SameDayNotice() {
  return (
    <div className="rq-sameday">
      원칙적으로 당일 업무 의뢰는 불가합니다.❌ 급한 사유가 있을 경우에 한하여, 당일업무는 락연팀장님을 통해서 의뢰 부탁드립니다😃
    </div>
  );
}

/** 필수: 마감일 · 우선순위 · 작업유형 (창 제목 오른쪽) */
function HeadFields({ d, set, showMissing, longOk, dueLocked }: { d: Draft; set: (p: Partial<Draft>) => void; showMissing?: boolean; longOk?: boolean; dueLocked?: boolean }) {
  const miss = (v: unknown) => (showMissing && !v ? 'missing' : '');
  // 당일 마감은 무역사무 담당자·팀장님·이사님만 (나머지는 팀장님 확인 후 의뢰)
  const { role } = useAccess();
  const canToday = role === 'trade' || isLeader(role);
  return (
    <div className="rq-head-fields">
      {longOk && (
        <label className={`rq-long ${d.longTerm ? 'on' : ''}`} title="장기 업무: 세부 업무를 나눠 적고 진행률(%)을 직접 올려요. 100% 가 되면 완료">
          <input type="checkbox" checked={!!d.longTerm} onChange={(e) => set({ longTerm: e.target.checked || undefined })} />
          장기
        </label>
      )}
      <div className={`rq-f req ${miss(d.dueDate)}`}>
        <span>마감일 *</span>
        {dueLocked ? (
          <span className="rq-due-locked" title="마감일은 요청한 사람만 바꿀 수 있어요">{d.dueDate ? d.dueDate.replace(/-/g, '.') : '-'} 🔒</span>
        ) : (
          <DateInput
          value={d.dueDate}
          placeholder="예: 20261110"
          reject={(v) => (v === today() && !canToday ? SAME_DAY_MSG : null)}
          onChange={(v) => set({ dueDate: v })}
        />
        )}
      </div>
      <label className={`rq-f req ${miss(d.priority)}`}>
        <span>우선순위 *</span>
        <select value={d.priority ?? ''} onChange={(e) => set({ priority: (e.target.value || undefined) as Priority })}>
          <option value="">(고르기)</option>
          {PRIORITIES.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      <div className={`rq-f req wide ${miss(d.workType)}`}>
        <span>작업유형 *</span>
        <WorkTypePicker value={d.workType} onChange={(v) => set({ workType: v })} placeholder="고르거나 쳐서 찾기" />
      </div>
    </div>
  );
}

function Fields({
  d,
  set,
  reqId,
  team,
  trade,
  side,
  showMissing,
}: {
  d: Draft;
  set: (p: Partial<Draft>) => void;
  reqId: string;
  team: Member[];
  trade: Member[];
  side: 'team' | 'trade';
  showMissing?: boolean;
}) {
  const reqRequester = side === 'team'; // 무역사무가 넣는 자체 업무는 요청자 없어도 됨
  const [linking, setLinking] = useState<false | 'main' | 'add'>(false);
  const [linkingClaim, setLinkingClaim] = useState(false);
  return (
    <div className="rq-form">
      <label className={`rq-f req rq-title-f ${showMissing && !d.title.trim() ? 'missing' : ''}`}>
        <span>업무 내용 (제목) *</span>
        <input value={d.title} autoFocus placeholder="예: 몽골 10월 주문 CI/PL 작성 부탁드려요" onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label className={`rq-f req ${showMissing && reqRequester && !d.requesterId ? 'missing' : ''}`}>
        <span>요청자{reqRequester ? ' *' : ''}</span>
        <select value={d.requesterId ?? ''} onChange={(e) => set({ requesterId: e.target.value || undefined })}>
          <option value="">{reqRequester ? '(고르기)' : '(없음 · 무역사무 자체 업무)'}</option>
          {/* 팀장님·이사님은 무역사무 쪽에서만 */}
          {team.filter((m) => side === 'trade' || !isLeaderRequester(m.id)).map((m) => (
            <option key={m.id} value={m.id}>
              {memberLabel(m)}
            </option>
          ))}
        </select>
      </label>
      <label className="rq-f full">
        <span>자세한 내용</span>
        <MarkArea rows={4} value={d.body ?? ''} placeholder="필요한 내용을 자유롭게 적어 주세요" onChange={(v) => set({ body: v })} />
      </label>
      <div className="rq-f full">
        <span>사진 · 파일</span>
        <FileBox reqId={reqId} files={d.files ?? []} onChange={(files) => set({ files })} />
      </div>
      <div className="rq-optional full">
        <span className="rq-opt-label">선택</span>
        <label className="rq-f">
          <span>매장번호</span>
          <input value={d.storeCode ?? ''} onChange={(e) => set({ storeCode: e.target.value })} />
        </label>
        <div className="rq-f">
          <span>주문일자</span>
          {/* 하루 또는 기간 (끝 날짜는 비워도 돼요) */}
          <span className="rq-date-range">
            <DateInput value={d.orderDate} placeholder="예: 20261110" onChange={(v) => set({ orderDate: v })} />
            <span className="muted">~</span>
            <DateInput value={d.orderDateTo} placeholder="(기간이면) 끝" onChange={(v) => set({ orderDateTo: v })} />
          </span>
        </div>
        {(
          <div className="rq-f rq-order-f">
            <span>주문 연결</span>
            {d.orderLink ? (
              <span className="rq-order-chip">
                📦 {d.orderLink.label}
                <button type="button" className="link" onClick={() => setLinking('main')}>
                  바꾸기
                </button>
                <button type="button" className="link" onClick={() => set(dropMainPatch(d))}>
                  끊기
                </button>
              </span>
            ) : (
              <button type="button" className="rq-order-btn" onClick={() => setLinking('main')}>
                📦 주문 연결하기
              </button>
            )}
          </div>
        )}
        {/* 더 연결한 주문: 한 줄씩 (그 주문의 매장번호 · 주문일자 · 주문) */}
        {(d.moreLinks ?? []).map((l, i) => {
          const setL = (p: Partial<OrderLink>) => set({ moreLinks: d.moreLinks!.map((x, j) => (j === i ? { ...x, ...p } : x)) });
          return (
            <div key={i} className="rq-more-row">
              <label className="rq-f">
                <input value={l.storeCode ?? ''} placeholder="매장번호" onChange={(e) => setL({ storeCode: e.target.value || undefined })} />
              </label>
              <div className="rq-f">
                <span className="rq-date-range">
                  <DateInput value={l.orderDate} placeholder="예: 20261110" onChange={(v) => setL({ orderDate: v })} />
                  <span className="muted">~</span>
                  <DateInput value={l.orderDateTo} placeholder="(기간이면) 끝" onChange={(v) => setL({ orderDateTo: v })} />
                </span>
              </div>
              <div className="rq-f rq-order-f">
                <span className="rq-order-chip">
                  📦 {l.label}
                  <button type="button" className="link" onClick={() => set({ moreLinks: d.moreLinks!.filter((_, j) => j !== i).length ? d.moreLinks!.filter((_, j) => j !== i) : undefined })}>
                    끊기
                  </button>
                </span>
              </div>
            </div>
          );
        })}
        {d.orderLink && (
          <div className="rq-more-add">
            <button type="button" className="link rq-order-add" onClick={() => setLinking('add')}>
              + 주문 추가하기
            </button>
          </div>
        )}
        {/* 클레임 기록 연결 (여러 건) */}
        <div className="rq-claim-row">
          <span className="rq-claim-label">클레임 연결</span>
          {(d.claimLinks ?? []).map((l, i) => (
            <span key={`${l.team}-${l.claimId}`} className="rq-order-chip">
              🧾 {l.label}
              <button type="button" className="link" onClick={() => set({ claimLinks: d.claimLinks!.filter((_, j) => j !== i).length ? d.claimLinks!.filter((_, j) => j !== i) : undefined })}>
                끊기
              </button>
            </span>
          ))}
          <button type="button" className="rq-order-btn" onClick={() => setLinkingClaim(true)}>
            🧾 {d.claimLinks?.length ? '클레임 더 연결' : '클레임 연결하기'}
          </button>
        </div>
        <label className="rq-f">
          <span>처리자</span>
          <select value={d.assigneeId ?? ''} onChange={(e) => set({ assigneeId: e.target.value || undefined })}>
            <option value="">미정 (무역사무가 정함)</option>
            {trade.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {linkingClaim && (
        <ClaimLinker
          side={side}
          picked={d.claimLinks ?? []}
          onPick={(l) => {
            set({ claimLinks: [...(d.claimLinks ?? []), l] });
            setLinkingClaim(false);
          }}
          onClose={() => setLinkingClaim(false)}
        />
      )}
      {linking && (
        <RequestOrderLinker
          title={d.title || '이 요청'}
          current={linking === 'main' ? d.orderLink : undefined}
          side={side}
          onPick={(link, first, range) => {
            if (linking === 'add') {
              set(addLinkPatch(d, link, first, range));
              setLinking(false);
              return;
            }
            set({
              orderLink: link,
              // 비어 있으면 주문의 매장번호로 채움 · 주문일자: 묶음이면 묶음 안 가장 빠른 날 ~ 가장 늦은 날, 아니면 (비어 있을 때) 그 주문 날짜
              storeCode: d.storeCode || first?.storeCode,
              ...(range ? { orderDate: range.from, orderDateTo: range.to } : { orderDate: d.orderDate || first?.orderDate }),
            });
            setLinking(false);
          }}
          onClose={() => setLinking(false)}
        />
      )}
    </div>
  );
}

/** 주문일자: 요청 칸 + 더 연결한 주문들 날짜를 다 모아 가장 빠른 날 ~ 가장 늦은 날 */
export function orderSpan(r: { orderDate?: string; orderDateTo?: string; moreLinks?: OrderLink[] }): { from: string; to: string } | null {
  const ds = [r.orderDate, r.orderDateTo, ...(r.moreLinks ?? []).flatMap((l) => [l.orderDate, l.orderDateTo])].filter((x): x is string => !!x).sort();
  return ds.length ? { from: ds[0], to: ds[ds.length - 1] } : null;
}
/** 연결한 주문 전부 (처음 연결 + 더 연결) */
export const linksOf = (r: { orderLink?: OrderLink; moreLinks?: OrderLink[] }): OrderLink[] => [r.orderLink, ...(r.moreLinks ?? [])].filter((x): x is OrderLink => !!x);
const sameLink = (a: OrderLink, b: OrderLink) => a.team === b.team && (a.bundleId ? a.bundleId === b.bundleId : !b.bundleId && a.orderId === b.orderId);
/** 주문을 더 연결: 같은 주문이면 안 넣음 · 그 주문의 매장번호 · 주문일자(묶음이면 기간)를 그 줄에 따로 */
function addLinkPatch(r: { orderLink?: OrderLink; moreLinks?: OrderLink[]; storeCode?: string; orderDate?: string; orderDateTo?: string }, link: OrderLink, first?: Order, range?: { from?: string; to?: string }) {
  if (linksOf(r).some((x) => sameLink(x, link))) return {};
  const fields = { storeCode: first?.storeCode, orderDate: range ? range.from : first?.orderDate, orderDateTo: range?.to };
  if (!r.orderLink) return { orderLink: link, storeCode: r.storeCode || fields.storeCode, orderDate: fields.orderDate ?? r.orderDate, orderDateTo: fields.orderDateTo };
  return { moreLinks: [...(r.moreLinks ?? []), JSON.parse(JSON.stringify({ ...link, ...fields })) as OrderLink] };
}
/** 처음 연결한 주문을 끊으면: 더 연결한 첫 주문이 그 자리로 (매장번호 · 주문일자도) */
function dropMainPatch(r: { moreLinks?: OrderLink[] }) {
  const [next, ...rest] = r.moreLinks ?? [];
  if (!next) return { orderLink: undefined };
  const { storeCode, orderDate, orderDateTo, ...link } = next;
  return { orderLink: link, moreLinks: rest.length ? rest : undefined, storeCode, orderDate, orderDateTo };
}

/** 요청에 연결된 주문 (요청한 조의 주문 관리에서 실시간) — 무역사무도 봄 */
/** 연결한 주문들: 조마다 불러와서, 같은 업체(매장번호 앞 4자리)끼리 한 표로 */
function LinkedOrderGroups({ links, side }: { links: OrderLink[]; side: 'team' | 'trade' }) {
  const teams = [...new Set(links.map((l) => l.team))];
  return (
    <>
      {teams.map((t) => (
        <LinkedTeamOrders key={t} links={links.filter((l) => l.team === t)} side={side} />
      ))}
    </>
  );
}
function LinkedTeamOrders({ links, side }: { links: OrderLink[]; side: 'team' | 'trade' }) {
  const space = useSpaceData(links[0].team, ['orders', 'companies']);
  const orders = (space.data.orders as Order[] | undefined) ?? [];
  const companies = (space.data.companies as { id: string; name: string; exportCurrency?: string }[] | undefined) ?? [];
  if (links.length === 1) return <LinkedOrders link={links[0]} side={side} space={space} orders={orders} companies={companies} />;
  // 연결 순서대로 주문 모으기 (같은 주문은 한 번)
  const seen = new Set<string>();
  const all: Order[] = [];
  for (const l of links)
    for (const o of l.bundleId ? orders.filter((x) => x.bundle?.id === l.bundleId) : orders.filter((x) => x.id === l.orderId))
      if (!seen.has(o.id)) {
        seen.add(o.id);
        all.push(o);
      }
  const keyOf = (o: Order) => (o.storeCode?.trim().slice(0, 4) || '') || `c:${o.companyId ?? ''}`;
  const groups = new Map<string, Order[]>();
  for (const o of all) groups.set(keyOf(o), [...(groups.get(keyOf(o)) ?? []), o]);
  if (!space.ready || !all.length) return <LinkedOrders link={links[0]} side={side} space={space} orders={orders} companies={companies} label={links.map((l) => l.label).join(' · ')} />;
  return (
    <>
      {[...groups.values()].map((g) => {
        const co = companies.find((c) => c.id === g[0].companyId)?.name;
        return <LinkedOrders key={g[0].id} link={links[0]} side={side} space={space} orders={orders} companies={companies} list={g} label={`${co ?? '주문'} · 주문 ${g.length}개`} />;
      })}
    </>
  );
}

function LinkedOrders({
  link,
  side,
  space,
  orders,
  companies,
  list: given,
  label,
}: {
  link: OrderLink;
  side: 'team' | 'trade';
  space: ReturnType<typeof useSpaceData>;
  orders: Order[];
  companies: { id: string; name: string; exportCurrency?: string }[];
  list?: Order[]; // 여러 주문을 한 표로 (같은 업체)
  label?: string;
}) {
  const fxc = useOrderUsd(companies, orders);
  const list = given ?? (link.bundleId ? orders.filter((o) => o.bundle?.id === link.bundleId) : orders.filter((o) => o.id === link.orderId));
  const won = (n?: number) => (n !== undefined ? `₩${Math.round(n).toLocaleString()}` : '-');
  // 묶음은 처음엔 이름만 — 눌러야 주문 표가 펼쳐짐
  const [open, setOpen] = useState(!!given || !link.bundleId);
  const bundle = list[0]?.bundle;
  const sumK = list.reduce((a, o) => a + (o.amountKRW ?? 0), 0);
  const doneN = list.filter((o) => isOrderDone(o)).length;
  // 외화 합계: 묶음 안 주문이 모두 같은 수출 통화일 때
  const fgnCur = (o: Order) => (fxc.curOf(o) === 'KRW' ? 'USD' : fxc.curOf(o)); // 원화 거래 업체면 ERP 외화는 USD
  const fCurs = [...new Set(list.map(fgnCur))];
  const fgnSum = fCurs.length === 1 && list.some((o) => o.amountForeign !== undefined && o.amountForeign !== null) ? fmtCur(fCurs[0], list.reduce((a, o) => a + (o.amountForeign ?? 0), 0)) : '';
  const foldBar = (isOpen: boolean) => (
    <button className={`rq-bundle-fold ${isOpen ? 'open' : ''}`} onClick={() => setOpen(!isOpen)} style={{ '--c': bundle?.color ?? '#8c2f3c' } as CSSProperties}>
      <span className="rq-bundle-dot" />
      <b>{bundle?.name || '묶음 주문'}</b>
      <span className="muted small">
        주문 {list.length}개 · 완료 {doneN} · {won(sumK)}
        {fgnSum && ` · ${fgnSum}`}
      </span>
      <span className="rq-bundle-more">{isOpen ? '접기 ▴' : '주문 보기 ▾'}</span>
    </button>
  );
  return (
    <div className="rq-linked">
      <div className="rq-linked-head">
        <b>📦 연결된 주문</b> <span className="muted small">{label ?? link.label}</span>
      </div>
      {!space.ready ? (
        <p className="muted small">불러오는 중…</p>
      ) : list.length === 0 ? (
        <p className="muted small">{space.error ? '주문을 볼 권한이 없어요 (서버 규칙을 새로 올렸는지 확인 — deploy.bat)' : '주문이 지워졌거나 묶음이 풀렸어요.'}</p>
      ) : !open ? (
        foldBar(false)
      ) : (
        <div className={link.bundleId && !given ? 'rq-bundle-box' : 'rq-plain-box'} style={{ '--c': bundle?.color ?? '#8c2f3c' } as CSSProperties}>
          {/* 묶음: 펼쳐도 위에 묶음 머리줄 (누르면 접힘) · 머리줄과 주문 표를 묶음 색 테두리로 감쌈 */}
          {link.bundleId && !given && foldBar(true)}
          <div className="sales-table-wrap">
          <table className="mini-table rq-linked-table">
            <thead>
              <tr>
                <th>주문</th>
                <th>업체</th>
                <th>매장코드</th>
                <th>주문일</th>
                <th>진행</th>
                <th>출고</th>
                <th className="r">원화</th>
                <th className="r">외화</th>
              </tr>
            </thead>
            <tbody>
              {list.map((o) => (
                <tr key={o.id}>
                  <td>
                    {side === 'team' ? (
                      <a href={`#/orders?c=${o.companyId ?? ''}&o=${o.id}`} title="주문 관리에서 보기">
                        {o.name}
                      </a>
                    ) : (
                      o.name
                    )}
                  </td>
                  <td>{companies.find((c) => c.id === o.companyId)?.name ?? ''}</td>
                  <td>{o.storeCode ?? ''}</td>
                  <td>{dot(o.orderDate)}</td>
                  <td className="rq-steps">
                    {ORDER_STEPS.map((st) => (
                      <span key={st.key} className={o[st.key] ? 'on' : ''} title={st.label}>
                        {st.label}
                      </span>
                    ))}
                  </td>
                  <td>{o.outStatus === 'approved' ? `승인${o.outDate ? ` ${dot(o.outDate)}` : ''}` : o.outStatus === 'partial' ? '일부 승인' : isOrderDone(o) ? '완료' : '대기'}</td>
                  <td className="r">{won(o.amountKRW)}</td>
                  <td className="r">
                    {/* 그 업체와 거래하는 수출 통화 그대로 (엔화 업체면 ¥) */}
                    {o.amountForeign !== undefined && o.amountForeign !== null ? fmtCur(fgnCur(o), o.amountForeign) : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}
    </div>
  );
}

/** 필수 칸이 다 찼는지 */
const missingOf = (d: Draft, side: 'team' | 'trade') =>
  [!d.title.trim() && '업무 내용', !d.dueDate && '마감일', !d.priority && '우선순위', !d.workType && '작업유형', side === 'team' && !d.requesterId && '요청자'].filter(
    Boolean,
  ) as string[];

/** 새 요청 */
export function NewRequest({
  team,
  trade,
  me,
  myEmail,
  side = 'team',
  teamId,
  teamName,
  onCreate,
  onClose,
}: {
  team: Member[];
  trade: Member[];
  me?: Member;
  myEmail: string;
  side?: 'team' | 'trade'; // trade = 무역사무가 직접 넣는 업무 (처리자 기본 = 나, 요청자는 비워도 됨)
  teamId?: string; // 요청하는 조 (조 화면에서)
  teamName?: string; // '1조', '팀장님 (홍길동)' …
  onCreate: (r: TradeRequest) => void;
  onClose: () => void;
}) {
  const [id] = useState(uid);
  const isTrade = side === 'trade';
  const [d, setD] = useState<Draft>({
    title: '',
    requesterId: !isTrade && me && team.some((m) => m.id === me.id) ? me.id : undefined,
    assigneeId: isTrade && me && trade.some((m) => m.id === me.id) ? me.id : undefined,
    files: [],
  });
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const [tried, setTried] = useState(false); // 보내기를 한 번 누르면 빈 필수 칸을 빨갛게
  const missing = missingOf(d, side);
  const submit = () => {
    setTried(true);
    if (missing.length || !d.priority) return;
    const now = new Date().toISOString();
    const by = me?.name ?? myEmail ?? '';
    onCreate({
      ...d,
      priority: d.priority,
      id,
      title: d.title.trim(),
      body: d.body?.trim() || undefined,
      storeCode: d.storeCode?.trim() || undefined,
      requestedAt: today(),
      requesterEmail: team.find((m) => m.id === d.requesterId)?.email ?? (isTrade ? undefined : myEmail || undefined),
      createdByEmail: myEmail || undefined,
      team: isTrade ? team.find((m) => m.id === d.requesterId)?.team : teamId,
      teamName: isTrade ? (isLeaderRequester(d.requesterId) ? team.find((m) => m.id === d.requesterId)?.name : undefined) : teamName,
      requesterName: team.find((m) => m.id === d.requesterId)?.name ?? (isTrade ? undefined : me?.name),
      status: 'requested',
      createdAt: now,
      log: [{ at: now, by, text: isTrade ? '무역사무에서 업무 추가' : '요청함' }],
    });
    onClose();
  };
  return (
    <Modal title={isTrade ? '업무 추가' : '무역사무 요청하기'} onClose={onClose} wide headExtra={<HeadFields d={d} set={set} showMissing={tried} longOk={isTrade} />}>
      <Fields d={d} set={set} reqId={id} team={team} trade={trade} side={side} showMissing={tried} />
      <div className="rq-actions">
        {tried && missing.length > 0 && <span className="rq-missing-msg">필수 칸을 채워 주세요: {missing.join(', ')}</span>}
        <button onClick={onClose}>닫기</button>
        <button className="primary" onClick={submit}>
          {isTrade ? '추가' : '요청 보내기'}
        </button>
      </div>
    </Modal>
  );
}

/** 요청 상세: 내용 보기/수정, 상태·처리자, 취소, 기록 */
export function RequestDetail({
  r,
  team,
  trade,
  side,
  canEditContent,
  onDelete,
  onSave,
  onClose,
}: {
  r: TradeRequest;
  team: Member[];
  trade: Member[];
  side: 'team' | 'trade';
  canEditContent: boolean; // 제목·내용 고치기 / 취소 (요청자·관리자·무역사무)
  onSave: (patch: Partial<TradeRequest>) => void;
  onDelete?: () => void; // 요청한 사람(또는 관리자)만: 요청을 아예 지움
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const access = useAccess();
  // 마감일은 요청을 쓴 사람만 (무역사무가 직접 넣은 업무는 넣은 사람) · 관리자는 가능
  const author = (r.createdByEmail || r.requesterEmail || '').toLowerCase();
  const canEditDue = access.role === 'admin' || (!!access.email && !!author && author === access.email) || (!author && access.role !== 'trade');
  const [zoom, setZoom] = useState<RequestFile | null>(null); // 사진 크게 보기
  const [linkingOrder, setLinkingOrder] = useState<false | 'main' | 'add'>(false);
  const [linkingClaimD, setLinkingClaimD] = useState(false);
  const [d, setD] = useState<Draft>(r);
  // 주문 여러 개 연결: 연결한 주문들의 실제 주문일도 모아서 주문일자 기간으로 (예전에 날짜 없이 연결한 것까지)
  const multiLinked = !!r.orderLink && !!r.moreLinks?.length;
  const linkSpace = useSpaceData(r.orderLink?.team ?? '', multiLinked ? ['orders'] : []);
  const linkedDates = multiLinked
    ? ((linkSpace.data.orders as Order[] | undefined) ?? [])
        .filter((o) => linksOf(r).some((l) => (l.bundleId ? o.bundle?.id === l.bundleId : o.id === l.orderId)))
        .map((o) => o.orderDate)
        .filter((x): x is string => !!x)
    : [];
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const requester = team.find((m) => m.id === r.requesterId);
  const assignee = trade.find((m) => m.id === r.assigneeId);
  const saveEdit = () => {
    if (!d.title.trim()) return;
    const patch: Partial<TradeRequest> = {};
    for (const k of ['title', 'body', 'storeCode', 'orderDate', 'orderDateTo', 'orderLink', 'moreLinks', 'claimLinks', 'longTerm', 'dueDate', 'priority', 'workType', 'requesterId', 'assigneeId', 'files'] as const) {
      const v = typeof d[k] === 'string' ? (d[k] as string).trim() || undefined : d[k];
      if (JSON.stringify(v) !== JSON.stringify(r[k])) (patch as Record<string, unknown>)[k] = v;
    }
    // 요청자를 바꿨으면 요청 쪽 (조 · 팀장님 · 이사님) 도 같이
    if ('requesterId' in patch) Object.assign(patch, requesterPatch(patch.requesterId, team, r));
    if (Object.keys(patch).length) onSave(patch);
    setEditing(false);
  };
  return (
    <Modal title={r.title} onClose={onClose} wide>
      <div className="rq-head">
        <StatusTag s={r.status} />
        <PriorityTag p={r.priority} />
        {r.workType && <span className="tag gray">{r.workType}</span>}
        <span className="muted small">
          {requester
            ? memberLabel(requester)
            : r.requesterName ??
              (() => {
                // 이메일만 있으면 담당자 목록에서 이름 찾기 (없으면 @ 앞부분)
                const byMail = team.find((m) => m.email && m.email.toLowerCase() === r.requesterEmail?.toLowerCase());
                return byMail ? memberLabel(byMail) : r.requesterEmail ? r.requesterEmail.split('@')[0] : '무역사무 자체 업무';
              })()} · {dot(r.requestedAt)} {r.requesterId || r.requesterEmail ? '의뢰' : '등록'}
        </span>
      </div>

      {editing ? (
        <>
          <HeadFields d={d} set={set} longOk={side === 'trade'} dueLocked={!canEditDue} />
          <Fields d={d} set={set} reqId={r.id} team={team} trade={trade} side={side} />
          <div className="rq-actions">
            <button
              onClick={() => {
                setD(r);
                setEditing(false);
              }}
            >
              취소
            </button>
            <button className="primary" onClick={saveEdit}>
              저장 (기록 남김)
            </button>
          </div>
        </>
      ) : (
        <>
          {r.body ? (
            r.longTerm ? (
              // 장기 업무: 자세한 내용은 기본 접어 둠
              <details className="rq-body-fold">
                <summary>세부업무 전체보기</summary>
                <div className="rq-body">
                  <MarkView text={r.body} />
                </div>
              </details>
            ) : (
              <div className="rq-body">
                <MarkView text={r.body} />
              </div>
            )
          ) : (
            <p className="muted small">자세한 내용 없음</p>
          )}
          {zoom && <ImageZoom f={zoom} onClose={() => setZoom(null)} />}
          {(r.files ?? []).length > 0 && (
            <div className="rq-files view">
              {r.files!.map((f, i) => (
                <a
                  key={i}
                  className="rq-thumb"
                  href={f.url}
                  target="_blank"
                  rel="noreferrer"
                  title={f.name}
                  onClick={(e) => {
                    if (isImageFile(f)) {
                      e.preventDefault();
                      setZoom(f);
                    }
                  }}
                >
                  {isImageFile(f) ? <img src={f.url} alt={f.name} /> : <span>📄 {f.name}</span>}
                </a>
              ))}
            </div>
          )}
          {r.orderLink && <LinkedOrderGroups links={linksOf(r)} side={side} />}
          {!!r.claimLinks?.length && <LinkedClaims links={r.claimLinks} />}
          {linkingClaimD && (
            <ClaimLinker
              side={side}
              defaultTeam={r.team}
              picked={r.claimLinks ?? []}
              onPick={(l) => {
                onSave({ claimLinks: [...(r.claimLinks ?? []), l] });
                setLinkingClaimD(false);
              }}
              onClose={() => setLinkingClaimD(false)}
            />
          )}
          {linkingOrder && (
            <RequestOrderLinker
              title={r.title}
              current={linkingOrder === 'main' ? r.orderLink : undefined}
              side={side}
              defaultTeam={r.team}
              onPick={(link, first, range) => {
                if (linkingOrder === 'add') {
                  const p = addLinkPatch(r, link, first, range);
                  if (Object.keys(p).length) onSave(p);
                  setLinkingOrder(false);
                  return;
                }
                onSave({ orderLink: link, storeCode: r.storeCode || first?.storeCode, ...(range ? { orderDate: range.from, orderDateTo: range.to } : { orderDate: r.orderDate || first?.orderDate }) });
                setLinkingOrder(false);
              }}
              onClose={() => setLinkingOrder(false)}
            />
          )}
          {r.longTerm && <LongTermBox r={r} canEdit={side === 'trade' || canEditContent} onSave={onSave} />}
          <dl className="rq-info">
            <div>
              <dt>매장번호</dt>
              <dd>{[r.storeCode, ...(r.moreLinks ?? []).map((l) => l.storeCode)].filter(Boolean).join(', ') || '-'}</dd>
            </div>
            <div>
              <dt>주문일자</dt>
              <dd>
                {(() => {
                  const g0 = orderSpan(r);
                  const ds = [g0?.from, g0?.to, ...linkedDates].filter((x): x is string => !!x).sort();
                  const g = ds.length ? { from: ds[0], to: ds[ds.length - 1] } : null;
                  return g ? `${dot(g.from)}${g.to !== g.from ? ` ~ ${dot(g.to)}` : ''}` : '-';
                })()}
              </dd>
            </div>
            <div>
              <dt>마감일</dt>
              <dd>{dot(r.dueDate) || '-'}</dd>
            </div>
            <div>
              <dt>처리 예상일</dt>
              <dd>
                {side === 'trade' ? <DateCell value={r.eta} onSave={(v) => onSave({ eta: v })} /> : dot(r.eta) || '-'}
              </dd>
            </div>
            <div>
              <dt>처리자</dt>
              <dd>
                <select value={r.assigneeId ?? ''} onChange={(e) => onSave({ assigneeId: e.target.value || undefined })}>
                  <option value="">미정</option>
                  {trade.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </dd>
            </div>
            <div>
              <dt>상태</dt>
              <dd>
                {side === 'trade' ? (
                  <select value={r.status} onChange={(e) => onSave({ status: e.target.value as RequestStatus })}>
                    {(['requested', 'progress', 'done'] as const).map((s) => (
                      <option key={s} value={s}>
                        {REQUEST_STATUS[s]}
                      </option>
                    ))}
                    {r.status === 'cancelled' && <option value="cancelled">취소</option>}
                  </select>
                ) : (
                  <>
                    <StatusTag s={r.status} />
                    {assignee && <span className="muted small"> · {assignee.name}</span>}
                  </>
                )}
              </dd>
            </div>
          </dl>
          <div className="rq-actions left">
            {canEditContent && r.status !== 'cancelled' && <button onClick={() => setEditing(true)}>✎ 수정</button>}
            {side === 'trade' && r.status !== 'cancelled' && (
              <button className="rq-link-btn" onClick={() => setLinkingOrder('main')}>
                📦 {r.orderLink ? '주문 바꾸기' : '주문 연결'}
              </button>
            )}
            {side === 'trade' && r.orderLink && r.status !== 'cancelled' && (
              <button className="rq-link-btn" onClick={() => setLinkingOrder('add')}>
                ＋ 주문 추가
              </button>
            )}
            {side === 'trade' && r.status !== 'cancelled' && (
              <button className="rq-link-btn" onClick={() => setLinkingClaimD(true)}>
                🧾 클레임 연결
              </button>
            )}
            {side === 'trade' && !!r.claimLinks?.length && r.status !== 'cancelled' && (
              <button onClick={() => confirm('연결한 클레임을 모두 끊을까요?') && onSave({ claimLinks: undefined })}>클레임 연결 끊기</button>
            )}
            {side === 'trade' && r.orderLink && r.status !== 'cancelled' && (
              <button onClick={() => confirm(r.moreLinks?.length ? '연결한 주문을 모두 끊을까요?' : '주문 연결을 끊을까요?') && onSave({ orderLink: undefined, moreLinks: undefined })}>
                주문 연결 끊기
              </button>
            )}
            {side === 'trade' && r.status !== 'cancelled' && (
              <button
                className={r.longTerm ? '' : 'rq-to-long'}
                onClick={() => (r.longTerm ? confirm('장기 업무를 해제할까요? (세부 업무·진행률은 남아 있어요)') && onSave({ longTerm: undefined }) : onSave({ longTerm: true }))}
              >
                {r.longTerm ? '장기 해제' : '📌 장기 업무로'}
              </button>
            )}
            {canEditContent && r.status !== 'cancelled' && r.status !== 'done' && (
              <button className="danger" onClick={() => confirm('이 요청을 취소할까요? (기록은 남아요)') && onSave({ status: 'cancelled' })}>
                요청 취소
              </button>
            )}
            {canEditContent && r.status === 'cancelled' && <button onClick={() => onSave({ status: 'requested' })}>취소 되돌리기</button>}
            {onDelete && (
              <button
                className="danger rq-delete"
                title="요청을 아예 지워요 (기록도 같이 사라져요). 기록을 남기려면 '요청 취소'를 써요."
                onClick={() => {
                  if (!confirm(`"${r.title}" 요청을 지울까요?\n지우면 기록과 사진도 같이 사라지고 되돌릴 수 없어요.\n(기록을 남기려면 '요청 취소'를 눌러 주세요)`)) return;
                  for (const f of r.files ?? []) void deleteRequestFile(f);
                  onDelete();
                }}
              >
                🗑 요청 삭제
              </button>
            )}
          </div>
        </>
      )}

    </Modal>
  );
}

/**
 * 작업유형 고르기: 누르면 목록이 펼쳐지고(토글), 글자를 치면 맞는 것만 남음 (↑↓ Enter 로 고르기)
 * allLabel 이 있으면 맨 위에 '전체' 같은 빈 값 항목
 */
export function WorkTypePicker({
  value,
  onChange,
  allLabel,
  placeholder = '작업유형',
  compact,
}: {
  value?: string;
  onChange: (v: string | undefined) => void;
  allLabel?: string;
  placeholder?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [hi, setHi] = useState(0);
  const q = text.trim().toLowerCase().replace(/\s+/g, '');
  const types = useWorkTypes();
  const list = types.filter((w) => !q || w.toLowerCase().replace(/\s+/g, '').includes(q));
  const items: { v?: string; label: string }[] = [...(allLabel && !q ? [{ v: undefined, label: allLabel }] : []), ...list.map((w) => ({ v: w, label: w }))];
  const pick = (v?: string) => {
    onChange(v);
    setOpen(false);
    setText('');
  };
  return (
    <div
      className={`wt-picker ${compact ? 'compact' : ''} ${open ? 'open' : ''}`}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
          setText('');
        }
      }}
    >
      <input
        className="wt-input"
        value={open ? text : value ?? ''}
        placeholder={open ? value || '쳐서 찾기…' : value ? '' : allLabel ?? placeholder}
        onFocus={() => {
          setOpen(true);
          setHi(0);
        }}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setHi(0);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setHi((h) => Math.min(h + 1, items.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHi((h) => Math.max(h - 1, 0));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            if (items[hi]) pick(items[hi].v);
            (e.target as HTMLInputElement).blur();
          } else if (e.key === 'Escape') {
            setOpen(false);
            setText('');
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      <button type="button" className="wt-caret" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((v) => !v)}>
        {open ? '▴' : '▾'}
      </button>
      {open && (
        <ul className="wt-list" tabIndex={-1}>
          {items.length === 0 && <li className="muted small wt-none">맞는 작업유형이 없어요</li>}
          {items.map((it, i) => (
            <li key={it.label}>
              <button
                type="button"
                className={`${i === hi ? 'hi' : ''} ${it.v === value ? 'on' : ''}`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHi(i)}
                onClick={() => pick(it.v)}
              >
                {it.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 무역사무 담당자별 요약 카드 (주간 할일 카드와 같은 모양): 캐릭터 · 남은 업무 링 · 급한 표시 */
export function TradeSummaryCards({
  requests,
  trade,
  selected,
  onSelect,
}: {
  requests: TradeRequest[];
  trade: Member[];
  selected?: string;
  onSelect: (id: string) => void;
}) {
  const load = workload(requests, trade);
  const fresh = useNewUnassigned(requests);
  return (
    <div className="team compact trade-sum">
      {load.rows.map((w) => {
        const m = w.member!;
        const total = w.open + w.doneThisMonth;
        return (
          <button
            key={m.id}
            className={`member-card ${selected === m.id ? 'selected' : ''}`}
            style={{ '--c': m.color } as CSSProperties}
            onClick={() => onSelect(m.id)}
            title="눌러서 이 사람의 업무 보기"
          >
            <div className="mc-top">
              <img className="mc-mini-char" src={characterSrc(tradeChar(m, trade))} alt="" />
              <div className="mc-name">
                <b>{m.name}</b>
                <span className="muted small">
                  요청됨 {w.requested} · 진행중 {w.progress} · 이번 달 완료 {w.doneThisMonth}
                </span>
              </div>
              <Ring value={w.doneThisMonth} total={total} size={56} stroke={6} color={m.color} label={w.open} sub="남음" />
            </div>
            <div className="mc-flags">
              <span className={`flag ${w.hot ? 'hot' : ''}`}>초긴급 {w.hot}</span>
              <span className={`flag ${w.overdue ? 'warn' : ''}`}>마감 지남 {w.overdue}</span>
              <span className={`flag ${w.dueToday ? 'hot' : ''}`}>오늘 마감 {w.dueToday}</span>
            </div>
          </button>
        );
      })}
      <button
        className={`member-card unassigned ${selected === '-' ? 'selected' : ''} ${fresh.count ? 'has-new' : ''}`}
        onClick={() => onSelect('-')}
        title={fresh.count ? `새로 들어온 요청 ${fresh.count}건 (들어온 날 · 다음 영업일까지 NEW) · 눌러서 보기` : '처리자가 아직 안 정해진 요청'}
      >

        <div className="mc-top">
          <span className="tw-q big">?</span>
          <div className="mc-name">
            <b>처리자 미정</b>
            <span className="muted small">무역사무가 정하기 전</span>
          </div>
          <span className="un-num">
            {load.unassigned}
            <small>건</small>
          </span>
        </div>
        {/* NEW: 이름 아래 (다른 카드의 표시 줄 자리) */}
        {fresh.count > 0 && (
          <div className="un-new-row">
            {/* NEW 를 누르면 NEW 요청만 */}
            <span
              role="button"
              tabIndex={0}
              className={`un-new ${selected === 'new' ? 'on' : ''}`}
              title="NEW 요청만 보기"
              onClick={(e) => {
                e.stopPropagation();
                onSelect('new');
              }}
            >
              NEW <b>{fresh.count}</b>
            </span>
          </div>
        )}
      </button>
    </div>
  );
}

/** 장기 업무: 세부 업무 체크리스트 + 진행률 (직접 조절) — 100% 면 완료 */
function LongTermBox({ r, canEdit, onSave }: { r: TradeRequest; canEdit: boolean; onSave: (patch: Partial<TradeRequest>) => void }) {
  const subs = r.subtasks ?? [];
  const [text, setText] = useState('');
  const [pct, setPct] = useState(r.progress ?? 0);
  const saveProgress = (v: number) => {
    const p = Math.max(0, Math.min(100, Math.round(v)));
    if (p === (r.progress ?? 0)) return;
    // 100% → 완료, 100% 에서 내리면 다시 진행중
    onSave({ progress: p, ...(p === 100 && r.status !== 'done' ? { status: 'done' as const } : p < 100 && r.status === 'done' ? { status: 'progress' as const } : p > 0 && r.status === 'requested' ? { status: 'progress' as const } : {}) });
  };
  const setSubs = (next: { id: string; title: string; done: boolean }[]) => onSave({ subtasks: next.length ? next : undefined });
  return (
    <div className="rq-long-box">
      <div className="rq-long-head">
        <b>📌 장기 업무 · {pct}%</b>
        <span className="muted small">진행률은 직접 조절해요 · 100% 가 되면 완료로 바뀌어요</span>
      </div>
      {/* 진행률: 막대 하나 (끌어서 조절) */}
      <div className="rq-progress">
        {canEdit ? (
          <input
            type="range"
            className="rq-prange"
            min={0}
            max={100}
            step={5}
            value={pct}
            style={{ '--p': `${pct}%` } as CSSProperties}
            onChange={(e) => setPct(Number(e.target.value))}
            onMouseUp={() => saveProgress(pct)}
            onTouchEnd={() => saveProgress(pct)}
            onKeyUp={() => saveProgress(pct)}
            aria-label="진행률"
            title={`${pct}% — 끌어서 조절`}
          />
        ) : (
          <div className="rq-pbar">
            <span style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>
      <ul className="rq-subs">
        {subs.length === 0 && <li className="muted small">세부 업무가 아직 없어요.</li>}
        {subs.map((x) => (
          <li key={x.id} className={x.done ? 'done' : ''}>
            <label>
              <input type="checkbox" checked={x.done} disabled={!canEdit} onChange={() => setSubs(subs.map((y) => (y.id === x.id ? { ...y, done: !y.done } : y)))} />
              <span>{x.title}</span>
            </label>
            {canEdit && (
              <button className="icon-btn" title="세부 업무 지우기" onClick={() => setSubs(subs.filter((y) => y.id !== x.id))}>
                ✕
              </button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <form
          className="rq-sub-add"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            setSubs([...subs, { id: uid(), title: text.trim(), done: false }]);
            setText('');
          }}
        >
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="세부 업무 추가 (Enter)" />
          <button type="submit" disabled={!text.trim()}>
            + 추가
          </button>
        </form>
      )}
    </div>
  );
}

/**
 * 요청 ↔ 주문 연결 창: 조 화면은 우리 조 주문, 무역사무는 1·2·3조를 골라서 (개별 또는 묶음)
 */
function RequestOrderLinker({
  title,
  current,
  side,
  defaultTeam,
  onPick,
  onClose,
}: {
  title: string;
  current?: OrderLink;
  side: 'team' | 'trade';
  defaultTeam?: string;
  onPick: (link: OrderLink, first?: Order, range?: { from?: string; to?: string }) => void;
  onClose: () => void;
}) {
  const access = useAccess();
  const { data } = useStore();
  const isTrade = side === 'trade';
  const [team, setTeam] = useState(current?.team && /^[123]$/.test(current.team) ? current.team : defaultTeam && /^[123]$/.test(defaultTeam) ? defaultTeam : '2');
  const space = useSpaceData(isTrade ? team : access.viewTeam, ['orders', 'companies']);
  const orders = isTrade ? ((space.data.orders as Order[] | undefined) ?? []) : data.orders;
  const companies = isTrade ? ((space.data.companies as { id: string; name: string }[] | undefined) ?? []) : data.companies;
  const companyName = (id?: string | null) => companies.find((c) => c.id === id)?.name;
  const linkTeam = isTrade ? team : access.viewTeam;
  return (
    <OrderLinkPicker
      key={linkTeam}
      title={title}
      hint={
        isTrade ? (
          <span className="rq-link-teams">
            <span>어느 조 주문인가요?</span>
            <span className="seg">
              {['1', '2', '3'].map((t) => (
                <button key={t} className={team === t ? 'on' : ''} onClick={() => setTeam(t)}>
                  {t}조
                </button>
              ))}
            </span>
            {!space.ready && <span className="muted small">불러오는 중…</span>}
            {space.error && <span className="warn small">주문을 못 읽었어요 (보안 규칙을 올렸는지 확인 — deploy.bat)</span>}
          </span>
        ) : (
          '이 요청에 연결할 주문(또는 묶음)을 골라 주세요. 무역사무가 요청을 열면 그 주문 정보를 바로 볼 수 있어요.'
        )
      }
      currentOrderId={current?.team === linkTeam ? current?.orderId : undefined}
      currentBundleId={current?.team === linkTeam ? current?.bundleId : undefined}
      orders={orders}
      companyName={companyName}
      onPick={({ orderId, bundleId }) => {
        const list = bundleId ? orders.filter((o) => o.bundle?.id === bundleId) : orders.filter((o) => o.id === orderId);
        const first = list[0];
        const co = first ? companyName(first.companyId) : undefined;
        const label = bundleId ? `${first?.bundle?.name || '묶음'} (주문 ${list.length}개${co ? ` · ${co}` : ''})` : `${first?.name ?? '주문'}${co ? ` · ${co}` : ''}`;
        // 묶음이면 그 안 주문들의 가장 빠른 주문일 ~ 가장 늦은 주문일
        const dates = list.map((o) => o.orderDate).filter((x): x is string => !!x).sort();
        const range = bundleId && dates.length ? { from: dates[0], to: dates[dates.length - 1] !== dates[0] ? dates[dates.length - 1] : undefined } : undefined;
        onPick({ team: linkTeam, orderId, bundleId, label: isTrade ? `${linkTeam}조 · ${label}` : label }, first, range);
      }}
      onClose={onClose}
    />
  );
}

/** 처리자 미정 카드의 NEW: 처리자가 정해지기 전 + 들어온 날과 그 다음 영업일까지 (주말 · 공휴일 빼고) */
const isWorkday = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`).getDay();
  return d !== 0 && d !== 6 && !holidayName(iso);
};
const nextDay = (iso: string) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return toISO(d);
};
const nextWorkday = (iso: string) => {
  let d = nextDay(iso);
  for (let i = 0; i < 20 && !isWorkday(d); i++) d = nextDay(d);
  return d;
};
/** NEW 가 보이는 마지막 날: 들어온 날 (주말·공휴일이면 다음 영업일) 의 다음 영업일 */
const newUntil = (created: string) => nextWorkday(isWorkday(created) ? created : nextWorkday(created));
/** NEW 인 요청: 진행중 · 처리자가 아직 없음 · 들어온 날과 그 다음 영업일까지 */
export const isNewReq = (r: TradeRequest, t = today()) => isOpen(r) && !r.assigneeId && !(r.assignees ?? []).length && !!r.createdAt && t <= newUntil(toISO(new Date(r.createdAt)));
function useNewUnassigned(requests: TradeRequest[]) {
  const t = today();
  const fresh = requests.filter((r) => isNewReq(r, t));
  return { count: fresh.length };
}

import OpenOrders from './OpenOrders';
import { useLsTab } from '../lib/lsTab';
import OrdersPacking from './OrdersPacking';
import { useOrderUsd, useStoreBranches } from '../lib/sales';
import { useStoreNames } from '../lib/storeNames';
import { rectOf } from '../lib/zoom';
import { useIsMobile } from '../lib/useMobile';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { DATA_MODE, useLookups, useStore } from '../data/store';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';
import { useAccess } from '../components/AuthGate';
import CompanyPicker from '../components/CompanyPicker';
import { AllTeamsOrders, LinkedTeamView } from './Overview';
import { Modal } from '../components/ui';
import { autoInvoiceOf, invoiceOf, invoiceRule, storeAbbrOfOrder, isOrderDone, ORDER_STEPS, stepOk, stepSkipped, type ConfigDoc, type Order, type OrderBundle, type OrderStepKey } from '../types';
import { pickColor, uid } from '../lib/date';
import { packShownOf } from '../lib/packDone';
import { EditableText, MoreMenu, type MenuItem } from '../components/SheetCells';
import { AddOrderRow, AmountCell, CompanyCell, DateCell, fmtFX, fmtKRW } from '../components/OrderCells';

type Tab = 'open' | 'done' | 'all';

// 진행 순서: 실주문 → ERP 등록 → 입고처리 → 인보이스 → 출고 (출고 체크 = 완료)
const MID_STEPS = ORDER_STEPS;
const BUNDLE_COLORS = ['#c0587a', '#4f7cae', '#d08a2e', '#5f8a4e', '#8e5a8a', '#3f8f8a', '#b5543c', '#7a6a4f'];

/** 순서 기준값: 직접 옮긴 순서가 있으면 그것, 없으면 주문일자 (작을수록 위 → 새 주문은 맨 아래) */
/** 주문일자를 여러 모양으로: 2026-09-29 · 20260929 · 2026.09.29 · 9/29 · 9.29 · 0929 · 9월 29일 */
function dateForms(iso?: string): string[] {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso ? [iso] : [];
  const [, y, mm, dd] = m;
  const M = String(+mm);
  const D = String(+dd);
  return [iso!, `${y}${mm}${dd}`, `${y}.${mm}.${dd}`, `${y}/${mm}/${dd}`, `${M}/${D}`, `${M}.${D}`, `${mm}${dd}`, `${M}월 ${D}일`, `${M}월${D}일`, `${y}년 ${M}월`];
}
const keyOf = (o: Order) => o.sort ?? Date.parse(o.orderDate ?? o.createdAt) ?? 0;

type Unit = { bundle?: OrderBundle; orders: Order[] };
/** 묶음은 한 덩어리로: 묶음 안 가장 위(가장 오래된) 주문 기준으로 자리 잡고, 안에서는 순서대로 */
function toUnits(rows: Order[]): Unit[] {
  const units: Unit[] = [];
  const byBundle = new Map<string, Unit>();
  for (const o of rows) {
    if (o.bundle) {
      let u = byBundle.get(o.bundle.id);
      if (!u) {
        u = { bundle: o.bundle, orders: [] };
        byBundle.set(o.bundle.id, u);
        units.push(u);
      }
      u.orders.push(o);
    } else units.push({ orders: [o] });
  }
  const top = (u: Unit) => Math.min(...u.orders.map(keyOf));
  for (const u of units) u.orders.sort((a, b) => keyOf(a) - keyOf(b));
  // 완료된 주문(묶음은 다 완료)은 맨 위로 — 그 안에서는 최신(묶음 안 가장 나중 주문 기준)이 위 · 진행 중은 원래 순서
  const done = (u: Unit) => (u.orders.every(isOrderDone) ? 0 : 1);
  // 최신 = 관리부 출고일(묶음 출고일) · 없으면 가장 늦은 주문일 (끌어서 바꾼 순서는 안 봄)
  const last = (u: Unit) =>
    Math.max(...u.orders.map((o) => Date.parse((o.bundle?.shipDate || o.shipDate || o.orderDate || o.createdAt || '').slice(0, 10)) || 0));
  return units.sort((a, b) => done(a) - done(b) || (done(a) === 0 ? last(b) - last(a) : top(a) - top(b)));
}

function OrdersList({ tabs }: { tabs: ReactNode }) {
  const auditorView = !!useAccess().auditor; // IT 검토용 계정
  const { data, save, saveMany, remove } = useStore();
  const { myCompanies: companies, companyById, hasMirror } = useLookups();
  const leaderAll = hasMirror && !auditorView; // 팀장님 · 이사님: 첫 화면에 1~3조 모든 업체 주문 (보기만)
  // 수출 통화가 USD 가 아닌 업체: 외화는 USD 로 바꿔 보여주고 원래 외화는 아래 작게
  const fxc = useOrderUsd(companies, data.orders);
  // 주문 이름 보이기
  //   · 자동 등록된 '새 주문' 은 주문번호로 (ERP 번호)
  //   · 업체 설정 '주문 이름을 매장 약자로' 를 켠 업체: 자동 이름(ERP/EXP 번호 · 새 주문)은 그 매장코드의 지점 약자로 — 직접 바꾼 이름은 그대로
  // 업체마다: 'abbr' = 매장 약자 · 'storeName' = 매장명 (회사 API STORE_NAME) — 관리자 설정에서 고름
  const modeOf = (c?: { orderNameMode?: 'abbr' | 'storeName'; orderNameByStore?: boolean }) => c?.orderNameMode ?? (c?.orderNameByStore ? 'abbr' : undefined);
  const byStoreIds = useMemo(() => new Set(companies.filter((c) => modeOf(c)).map((c) => c.id)), [companies]);
  const byStoreCodes = useMemo(() => companies.filter((c) => modeOf(c)).flatMap((c) => c.storeCodes ?? []), [companies]);
  const byStoreBranches = useStoreBranches(byStoreCodes);
  const nameModeIds = useMemo(() => new Set(companies.filter((c) => modeOf(c) === 'storeName').map((c) => c.id)), [companies]);
  const storeIdsForName = useMemo(() => data.orders.filter((o) => nameModeIds.has(o.companyId ?? '') && !isOrderDone(o) && o.storeCode).map((o) => o.storeCode!.trim()), [data.orders, nameModeIds]);
  const storeNames = useStoreNames(storeIdsForName, nameModeIds.size > 0);
  // 자동 이름: ERP/EXP 번호 · 새 주문 · 사이트가 자동으로 바꿔 둔 이름 (사람이 직접 바꾼 이름은 아님)
  const isAutoName = (o: Order) => o.name === '새 주문' || /^(ERP|EXP)\s*\d+$/i.test(o.name.trim()) || (!!o.autoNamed && o.name === o.autoNamed) || (!!o.autoName && o.name === o.autoName) || isOldAbbr(o);
  // 예전에 매장 약자로 바꿔 둔 이름 (표시가 없던 때): 지금 그 매장의 약자와 같으면 자동 이름으로 봄
  function isOldAbbr(o: Order) {
    if (!o.storeCode) return false;
    const co = companies.find((c) => c.id === o.companyId);
    const sc = o.storeCode.trim();
    const ab = co?.storeAbbr?.[sc] || byStoreBranches[sc];
    return !!ab && o.name === ab;
  }
  const shownName = (o: Order) => {
    if (byStoreIds.has(o.companyId ?? '') && isAutoName(o) && o.storeCode) {
      const co = companies.find((c) => c.id === o.companyId);
      const sc = o.storeCode.trim();
      const v = modeOf(co) === 'storeName' ? storeNames[sc] : co?.storeAbbr?.[sc] || byStoreBranches[sc];
      if (v) return v;
    }
    if (o.name === '새 주문' && o.expNo) return `ERP ${o.expNo}`;
    return o.name;
  };
  // 매장 약자 이름 업체: 진행중 주문 중 자동 이름인 것은 지점 약자를 이름으로 저장 (완료된 것 · 직접 바꾼 이름은 그대로) — 한 번씩만
  const byStoreDone = useRef(new Set<string>());
  useEffect(() => {
    if (!byStoreIds.size) return;
    const fix = data.orders.filter((o) => byStoreIds.has(o.companyId ?? '') && !isOrderDone(o) && isAutoName(o) && !byStoreDone.current.has(o.id) && shownName(o) !== o.name && !/^(ERP|새 주문)/.test(shownName(o)));
    if (!fix.length) return;
    fix.forEach((o) => byStoreDone.current.add(o.id));
    void saveMany(
      'orders',
      fix.map((o) => {
        const name = shownName(o);
        const fresh = isFreshAuto(o);
        return { ...o, name, autoNamed: name, ...(fresh ? { autoName: name } : {}) };
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.orders, byStoreIds, byStoreBranches, storeNames]);
  /** 아직 아무도 이름을 안 바꾼 자동 등록 주문 → NEW (자동 이름 그대로 쓰는 데 씀) */
  const isFreshAuto = (o: Order) => !!o.autoImported && (o.name === '새 주문' || (!!o.autoName && o.name === o.autoName));
  /** NEW 표시: 자동 등록 + 이름 안 바꿈 + 들어온 지 1주일 안 */
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const showNew = (o: Order) => isFreshAuto(o) && (!o.createdAt || o.createdAt.slice(0, 10) > weekAgo);
  // 외화 금액 보이기: 보통은 USD 크게 + 원래 통화 작게 · 엔화(JPY)가 주요 통화인 업체는 엔화 크게 + USD 연하게
  const yenFirst = (o: { companyId?: string | null }) => fxc.curOf(o) === 'JPY';
  const fxShow = (o: Order, v: number) =>
    yenFirst(o) ? (
      <>
        {fxc.orig(o, v)}
        <small className="fx-orig">{fmtFX(fxc.usd(o, v))}</small>
      </>
    ) : (
      <>
        {fmtFX(fxc.usd(o, v))}
        <small className="fx-orig">{fxc.orig(o, v)}</small>
      </>
    );
  const [tab, setTab] = useState<Tab>('open');
  // ERP 내역 보기: 모두 (저장된 값 — API 안 부름) · 'ERP 에서 다시 조회'는 관리자만 (API 2~3번)
  const canQuery = DATA_MODE === 'firestore' && useAccess().role === 'admin';
  // 주문 이름 칸 폭: 머리줄 오른쪽 끝을 끌어서 (사람마다 이 브라우저에 기억 · 두 번 누르면 원래대로)
  // 표가 카드보다 넓어지면 (주문 칸을 늘렸을 때) 아래에 가로 스크롤바 → 옆까지 보기 (그때만: 스크롤 상자는 머리줄 고정을 막음)
  const scrollRef = useRef<HTMLDivElement>(null);
  // ⋯ 메뉴를 표 밖 오른쪽에: 줄마다 메뉴 항목을 모아 두고 (renderRow) · 줄 위치를 재서 표 옆에 띄움
  const rowMenus = useRef(new Map<string, MenuItem[]>());
  rowMenus.current = new Map();
  const [menuTops, setMenuTops] = useState<{ id: string; top: number; h: number }[]>([]);
  const [hoverOid, setHoverOid] = useState<string | null>(null); // 마우스가 올라간 줄 → 옆 ⋯ 를 진하게
  useLayoutEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const measure = () => {
      const base = box.getBoundingClientRect().top;
      const next = Array.from(box.querySelectorAll<HTMLTableRowElement>('tr[data-oid]:not(.m-row)')).map((tr) => {
        const r = tr.getBoundingClientRect();
        return { id: tr.dataset.oid!, top: Math.round(r.top - base + box.offsetTop), h: Math.round(r.height) };
      });
      setMenuTops((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    const tbl = box.querySelector('table');
    if (tbl) ro.observe(tbl);
    return () => ro.disconnect();
  });
  const [tableWide, setTableWide] = useState(false);
  useEffect(() => {
    const box = scrollRef.current;
    const tbl = box?.querySelector('table');
    if (!box || !tbl) return;
    const check = () => setTableWide(tbl.offsetWidth > box.clientWidth + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(box);
    ro.observe(tbl);
    return () => ro.disconnect();
  });
  const [nameW, setNameW] = useState<number | null>(() => {
    try {
      const v = Number(localStorage.getItem('gd:orderNameW'));
      return v >= 100 && v <= 600 ? v : null;
    } catch {
      return null;
    }
  });
  const startResize = (ev: React.PointerEvent<HTMLSpanElement>) => {
    ev.preventDefault();
    ev.stopPropagation();
    const th = ev.currentTarget.parentElement as HTMLElement;
    const x0 = ev.clientX;
    const w0 = th.getBoundingClientRect().width;
    let w = w0;
    const move = (e: PointerEvent) => {
      w = Math.round(Math.min(600, Math.max(100, w0 + e.clientX - x0)));
      setNameW(w);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      try {
        localStorage.setItem('gd:orderNameW', String(w));
      } catch {
        /* 무시 */
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  // 1조: 매장코드를 주문 이름 바로 옆에 (다른 조는 그대로)
  const codeFirst = useAccess().viewTeam === '1';
  const canInspect = DATA_MODE === 'firestore';
  const [inspecting, setInspecting] = useState<Order | null>(null);
  // 업체 = 시트: 고른 업체를 이 브라우저에 기억해서 다음에 열어도 그 시트로
  const [companyFilter, setCompanyFilterState] = useState<string>(() => {
    // 홈에서 업체 카드의 '주문'을 누르고 오면 #/orders?c=업체id
    const fromLink = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('c');
    try {
      if (fromLink) localStorage.setItem('gd:orders:sheet', fromLink);
      return fromLink ?? localStorage.getItem('gd:orders:sheet') ?? '';
    } catch {
      return fromLink ?? '';
    }
  });
  const setCompanyFilter = (id: string) => {
    setCompanyFilterState(id);
    try {
      localStorage.setItem('gd:orders:sheet', id);
    } catch {
      /* 저장 안 돼도 괜찮음 */
    }
  };
  const [showCompanies, setShowCompanies] = useState(false);
  // 검색 줄 높이를 재서, 표 제목 줄이 그 밑에 붙게 (--toolbar-h)
  // 검색 줄은 업체를 고를 때마다 새로 그려지므로, 새로 생길 때마다 다시 잼 (예전 높이가 남지 않게)
  const toolbarRO = useRef<ResizeObserver | null>(null);
  const toolbarRef = useCallback((el: HTMLDivElement | null) => {
    toolbarRO.current?.disconnect();
    toolbarRO.current = null;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty('--toolbar-h', `${Math.round(rectOf(el).height)}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    toolbarRO.current = ro;
  }, []);
  useEffect(() => () => toolbarRO.current?.disconnect(), []);
  const [missingStep, setMissingStep] = useState<OrderStepKey | null>(null);
  // 주간 할일에서 ↗ 로 오면 #/orders?c=업체&o=주문 → 그 주문으로 내려가서 반짝
  const focusId = useMemo(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('o'), []);
  const focusOrder = focusId ? data.orders.find((x) => x.id === focusId) : undefined;
  const focusBundle = useMemo(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('b'), []); // 묶음으로 오면 묶음 전체 반짝
  useEffect(() => {
    if (!focusOrder) return;
    const group = focusBundle ? data.orders.filter((x) => x.bundle?.id === focusBundle) : [focusOrder];
    if (group.some(isOrderDone)) setTab('all');
    const t = setTimeout(() => {
      const els = group.map((x) => document.querySelector(`tr[data-oid="${x.id}"]`)).filter((x): x is Element => !!x);
      if (!els.length) return;
      els[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
      els.forEach((el) => el.classList.add('flash'));
      setTimeout(() => els.forEach((el) => el.classList.remove('flash')), 2600);
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusOrder?.id]);
  const [q, setQ] = useState('');

  // 기간: 주문일자 기준 연도 / 연도+월
  const [year, setYear] = useState('');
  const [month, setMonth] = useState('');
  const years = useMemo(
    () => [...new Set(data.orders.map((o) => (o.orderDate ?? o.createdAt).slice(0, 4)))].sort().reverse(),
    [data.orders],
  );
  const period = year ? (month ? `${year}-${month}` : year) : '';
  const base = useMemo(
    () =>
      data.orders.filter(
        (o) =>
          (!companyFilter || !companyById.has(companyFilter) || (o.companyId ?? '') === companyFilter) &&
          (!period || (o.orderDate ?? o.createdAt).startsWith(period)),
      ),
    [data.orders, companyFilter, companyById, period],
  );
  const openOrders = base.filter((o) => !isOrderDone(o));
  const doneCount = base.length - openOrders.length;

  const stepMissingCounts = useMemo(
    () => Object.fromEntries(ORDER_STEPS.map((s) => [s.key, openOrders.filter((o) => !stepOk(o, s.key)).length])) as Record<OrderStepKey, number>,
    [openOrders],
  );

  const query = q.trim().toLowerCase();
  const searching = !!query;
  const rows = useMemo(() => {
    // 아직 안 끝난 주문이 하나라도 있는 묶음 → 그 묶음의 완료건도 진행중에 같이 보여줌
    const openBundles = new Set(base.filter((o) => o.bundle && !isOrderDone(o)).map((o) => o.bundle!.id));
    return base
      .filter((o) => {
        // 검색어가 있으면 완료건까지 전부 검색
        if (!searching) {
          if (tab === 'open' && isOrderDone(o) && !(o.bundle && openBundles.has(o.bundle.id))) return false;
          if (tab === 'done' && !isOrderDone(o)) return false;
        }
        if (missingStep && (stepOk(o, missingStep) || isOrderDone(o))) return false;
        if (query) {
          const hay = [o.name, o.storeCode, ...dateForms(o.orderDate), o.packing, o.shipFrom, o.note, companyById.get(o.companyId ?? '')?.name]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(query)) return false;
        }
        return true;
      })
      ;
  }, [base, tab, query, searching, missingStep, companyById]);
  const units = useMemo(() => toUnits(rows), [rows]);
  const flat = useMemo(() => units.flatMap((u) => u.orders), [units]);

  // 선택 → 묶기 / 묶음 빼기
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // 묶음 전체 선택: 다 골라져 있으면 모두 빼고, 아니면 모두 고름
  const toggleSelMany = (ids: string[]) =>
    setSelected((prev) => {
      const n = new Set(prev);
      const all = ids.every((id) => n.has(id));
      for (const id of ids) {
        if (all) n.delete(id);
        else n.add(id);
      }
      return n;
    });
  const bundleSel = (orders: Order[]) => {
    const ids = orders.map((o) => o.id);
    const k = ids.filter((id) => selected.has(id)).length;
    return (
      <input
        type="checkbox"
        className={`sel bundle-sel ${k ? 'some' : ''}`}
        checked={k === ids.length && k > 0}
        ref={(el) => {
          if (el) el.indeterminate = k > 0 && k < ids.length;
        }}
        onChange={() => toggleSelMany(ids)}
        onClick={(e) => e.stopPropagation()}
        title="묶음 전체 선택"
      />
    );
  };
  // 끌어서 여러 줄 선택: 체크칸(왼쪽) 이나 주문 이름 칸을 누른 채 다른 줄로 끌면 그 사이 줄이 모두 선택 (처음 줄이 선택돼 있었으면 빼기)
  //   단계 체크칸 (실주문 · ERP 등록 · 입고처리 · 출고) 도: 누른 채 위아래로 끌면 그 사이 줄을 모두 같은 값으로 (처음 칸이 바뀌는 쪽으로)
  //   인보이스도: 끌어서 체크하면 번호 창 없이 체크만 (번호는 규칙대로 자동 · ⋯ › ERP 내역 보기에서 고침) — 한 번 누르면 예전처럼 번호 창
  const dragSel = useRef<{ start: string; add: boolean; base: Set<string>; on: boolean; step?: OrderStepKey; range?: string[] } | null>(null);
  const [stepDrag, setStepDrag] = useState<{ k: OrderStepKey; ids: Set<string>; val: boolean } | null>(null);
  const onTableMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || mobile) return;
    const t = e.target as HTMLElement;
    const tr = t.closest('tr[data-oid]') as HTMLElement | null;
    if (!tr) return;
    const stepK = (t.closest('td.c-step') as HTMLElement | null)?.dataset.k as OrderStepKey | undefined;
    const onStep = !!stepK && t.matches('input[type=checkbox]');
    if (!onStep && (!t.closest('td.c-gutter, td.c-name') || t.closest('.row-handle, button, textarea, input:not(.sel)'))) return;
    const start = tr.dataset.oid!;
    const startOrder = data.orders.find((o) => o.id === start);
    dragSel.current = onStep
      ? { start, add: !startOrder?.[stepK!], base: new Set(), on: false, step: stepK }
      : { start, add: !selected.has(start), base: new Set(selected), on: false };
    const ids = () => Array.from(document.querySelectorAll<HTMLElement>('.order-table tr[data-oid]')).map((x) => x.dataset.oid!);
    // 마지막 마우스 위치 — 휠로 내리거나 (아래 · 위 끝에 대면) 자동으로 내려갈 때도 그 자리 줄까지 선택
    let px = e.clientX;
    let py = e.clientY;
    const move = (ev: MouseEvent) => {
      px = ev.clientX;
      py = ev.clientY;
      pick();
    };
    const pick = () => {
      const d = dragSel.current;
      if (!d) return;
      const cur = (document.elementFromPoint(px, py)?.closest('tr[data-oid]') as HTMLElement | null)?.dataset.oid;
      if (!cur) return;
      if (!d.on) {
        if (cur === d.start) return;
        d.on = true; // 다른 줄로 넘어가면 끌어서 선택 시작
        document.body.classList.add('drag-selecting');
      }
      window.getSelection()?.removeAllRanges();
      const all = ids();
      const a = all.indexOf(d.start);
      const b = all.indexOf(cur);
      if (a < 0 || b < 0) return;
      const range = all.slice(Math.min(a, b), Math.max(a, b) + 1);
      if (d.step) {
        d.range = range;
        setStepDrag({ k: d.step, ids: new Set(range), val: d.add });
        return;
      }
      const n = new Set(d.base);
      for (const id of range) {
        if (d.add) n.add(id);
        else n.delete(id);
      }
      setSelected(n);
    };
    const onScroll = () => pick();
    // 화면 아래 · 위 끝 60px 안에 마우스가 있으면 저절로 스크롤 (끝에 가까울수록 빠르게)
    const auto = window.setInterval(() => {
      if (!dragSel.current?.on) return;
      const edge = 60;
      const dy = py > window.innerHeight - edge ? py - (window.innerHeight - edge) : py < edge ? py - edge : 0;
      if (dy) window.scrollBy(0, Math.round(dy / 2.5));
    }, 30);
    const up = () => {
      const d = dragSel.current;
      dragSel.current = null;
      window.clearInterval(auto);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      if (!d?.on) return;
      document.body.classList.remove('drag-selecting');
      if (d.step && d.range) {
        const k = d.step;
        const ids = new Set(d.range);
        const ch = data.orders.filter((o) => ids.has(o.id) && !!o[k] !== d.add).map((o) => ({ ...o, [k]: d.add }));
        if (ch.length) void saveMany('orders', ch).finally(() => setStepDrag(null));
        else setStepDrag(null);
      }
      window.getSelection()?.removeAllRanges();
      // 끌기가 끝난 자리의 클릭(이름 고치기 · 체크칸)은 한 번 무시
      const stop = (ce: MouseEvent) => {
        ce.stopPropagation();
        ce.preventDefault();
      };
      window.addEventListener('click', stop, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 50);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    window.addEventListener('scroll', onScroll, true);
  };
  const toggleSel = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const selectedOrders = data.orders.filter((o) => selected.has(o.id));
  const bundleSelected = () => {
    if (!selectedOrders.length) return;
    const existing = selectedOrders.find((o) => o.bundle)?.bundle;
    const used = new Set(data.orders.map((o) => o.bundle?.color));
    const target: OrderBundle = existing ?? { id: uid(), color: (() => { const free = BUNDLE_COLORS.filter((c) => !used.has(c)); return free.length ? free[Math.floor(Math.random() * free.length)] : pickColor([...used]); })() };
    saveMany('orders', selectedOrders.map((o) => ({ ...o, bundle: target })));
    setSelected(new Set());
  };
  // 일괄: 지금 보이는 주문 전부 선택 / 선택한 것 완료·진행중으로
  const selectAllVisible = () => setSelected(new Set(flat.map((o) => o.id))); // 머리줄 체크칸
  // 고른 주문이 들어 있는 묶음 전체 (보이는 것 중)
  const selBundleIds = new Set(selectedOrders.map((o) => o.bundle?.id).filter((x): x is string => !!x));
  const bundleMates = flat.filter((o) => o.bundle && selBundleIds.has(o.bundle.id));
  const selectWholeBundles = () => setSelected(new Set([...selected, ...bundleMates.map((o) => o.id)]));
  const markSelected = (done: boolean) => {
    // 완료 = 출고 체크된 주문만 → '✓ 출고 체크' 는 출고를 켜요 (관리부출고 날짜가 없으면 오늘) · 수동 완료(끝낸 걸로)는 안 씀
    if (done && !confirm(`선택한 주문 ${selectedOrders.length}건을 출고 체크할까요?\n관리부출고 날짜가 비어 있으면 오늘로 들어가요.`)) return;
    const t = new Date();
    const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    saveMany(
      'orders',
      selectedOrders.map((o) =>
        done
          ? { ...o, shipped: true, ...(o.bundle ? { bundle: { ...o.bundle, shipDate: o.bundle.shipDate || today } } : { shipDate: o.shipDate || today }) }
          : { ...o, closed: undefined, shipped: false },
      ),
    );
    setSelected(new Set());
  };
  const unbundleSelected = () => {
    saveMany('orders', selectedOrders.filter((o) => o.bundle).map((o) => ({ ...o, bundle: undefined })));
    setSelected(new Set());
  };
  const renameBundle = (b: OrderBundle, name: string) =>
    saveMany('orders', data.orders.filter((o) => o.bundle?.id === b.id).map((o) => ({ ...o, bundle: { ...b, name: name || undefined } })));
  const recolorBundle = (b: OrderBundle, color: string) =>
    saveMany('orders', data.orders.filter((o) => o.bundle?.id === b.id).map((o) => ({ ...o, bundle: { ...b, color } })));
  // 묶음 출고일: 묶음 안 주문 모두에 같이 저장 (묶음 정보는 주문마다 들어 있음)
  //   날짜만 적음 — 출고 체크(완료)는 따로 눌러야 함 (주문 관리에서는 날짜를 써도 완료로 안 넘어감)
  const setBundleShip = (b: OrderBundle, shipDate?: string) =>
    saveMany('orders', data.orders.filter((o) => o.bundle?.id === b.id).map((o) => ({ ...o, bundle: { ...b, ...o.bundle!, shipDate: shipDate || undefined } })));
  // 묶음 패킹 완료일: 묶음 안 주문 모두에 한 번에
  const setBundlePacking = (b: OrderBundle, v: string) =>
    saveMany('orders', data.orders.filter((o) => o.bundle?.id === b.id).map((o) => ({ ...o, packing: v.trim() || undefined })));
  const dissolve = (b: OrderBundle) => saveMany('orders', data.orders.filter((o) => o.bundle?.id === b.id).map((o) => ({ ...o, bundle: undefined })));

  // 끌어서 위치 바꾸기: 놓은 자리의 묶음에 같이 들어감 (묶음 아닌 줄에 놓으면 묶음에서 빠짐)
  const dragRef = useRef<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; after: boolean } | null>(null);
  const endDrag = () => {
    dragRef.current = null;
    setDragId(null);
    setOver(null);
  };
  const dropOn = (targetId: string, after: boolean, bundleOverride?: OrderBundle | null) => {
    const fromId = dragRef.current;
    endDrag();
    if (!fromId || fromId === targetId) return;
    if (fromId.startsWith('b:')) return moveBundle(fromId.slice(2), targetId, after);
    const from = flat.find((o) => o.id === fromId);
    const target = flat.find((o) => o.id === targetId);
    if (!from || !target) return;
    const keys = flat.map(keyOf).sort((a, b) => a - b); // 지금 보이는 줄들의 순서값을 그대로 다시 나눠 씀
    const list = flat.filter((o) => o.id !== fromId);
    const at = list.findIndex((o) => o.id === targetId) + (after ? 1 : 0);
    const bundle = bundleOverride === undefined ? target.bundle : bundleOverride ?? undefined;
    list.splice(at, 0, { ...from, bundle });
    const changed = list
      .map((o, i) => ({ ...o, sort: keys[i] + i * 0.001 }))
      .filter((o) => {
        const before = data.orders.find((x) => x.id === o.id);
        return before?.sort !== o.sort || before?.bundle?.id !== o.bundle?.id;
      });
    saveMany('orders', changed);
  };

  /** 묶음 통째로 옮기기: 놓은 줄이 속한 덩어리(묶음/주문) 앞이나 뒤로. 묶음 구성은 그대로 */
  const moveBundle = (bundleId: string, targetId: string, after: boolean) => {
    const from = units.find((u) => u.bundle?.id === bundleId);
    const target = units.find((u) => u.orders.some((o) => o.id === targetId));
    if (!from || !target || from === target) return;
    const list = units.filter((u) => u !== from);
    list.splice(list.indexOf(target) + (after ? 1 : 0), 0, from);
    const keys = flat.map(keyOf).sort((a, b) => a - b);
    const changed = list
      .flatMap((u) => u.orders)
      .map((o, i) => ({ ...o, sort: keys[i] + i * 0.001 }))
      .filter((o) => data.orders.find((x) => x.id === o.id)?.sort !== o.sort);
    saveMany('orders', changed);
  };

  // '인보이스' 를 체크할 때는 인보이스 번호를 적는 창 (묶음이면 묶음에 저장 · 묶음 주문 모두 체크)
  const [invFor, setInvFor] = useState<Order | null>(null);
  // 오른쪽 클릭: 이 주문은 이 단계 필요 없음(✕) ↔ 다시 필요 (출고는 빼고)
  const toggleSkip = (o: Order, key: OrderStepKey) => {
    if (key === 'shipped') return;
    const on = !stepSkipped(o, key);
    const list = (o.skipSteps ?? []).filter((x) => x !== key);
    save('orders', { ...o, skipSteps: on ? [...list, key] : list.length ? list : undefined });
  };
  const toggle = (o: Order, key: OrderStepKey) => {
    if (key === 'invoice' && !o.invoice) return setInvFor(o);
    // 출고 ↔ 출고 관리 '관리부출고' 연동: 체크하면 관리부출고 날짜(없으면 오늘)도 · 풀면 날짜도 지움 — 묶음이면 묶음 안 주문 모두
    if (key === 'shipped') {
      const on = !o.shipped;
      const t = new Date();
      const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
      if (o.bundle) {
        const b = o.bundle;
        const sd = on ? b.shipDate || today : undefined;
        return saveMany('orders', data.orders.filter((x) => x.bundle?.id === b.id).map((x) => ({ ...x, shipped: on, bundle: { ...x.bundle!, shipDate: sd } })));
      }
      return save('orders', { ...o, shipped: on, shipDate: on ? o.shipDate || today : undefined });
    }
    save('orders', { ...o, [key]: !o[key] });
  };
  // 매장 약자: ERP 거래처 정보의 지점 약자(BRANCH_NAME) → 없으면 설정 › 매장 설정에 넣은 약자. 없으면 빈칸
  const invCo = invFor ? companyById.get(invFor.companyId ?? '') : undefined;
  const invBranches = useStoreBranches(invCo?.storeCodes ?? []);
  const storeAbbrOf = (o: Order) => {
    const co = companyById.get(o.companyId ?? '');
    return storeAbbrOfOrder(o, co, { ...byStoreBranches, ...invBranches });
  };
  // 매장 약자를 어디서 가져왔는지 (창에 작게): ERP 지점 이름 그대로 · 설정에 넣은 약자
  const storeSrcOf = (o: Order) => {
    const sc = o.storeCode?.trim() ?? '';
    if (!sc) return '매장코드 없음';
    const erp = ({ ...byStoreBranches, ...invBranches }[sc] ?? '').trim();
    const set = companyById.get(o.companyId ?? '')?.storeAbbr?.[sc];
    if (/^[A-Za-z0-9]{2,6}$/.test(erp)) return `ERP 지점 약자 (${sc})`;
    return `ERP 지점 이름: ${erp || '없음'}${set ? ` → 매장 설정에 넣은 약자 ${set}` : ''} (${sc})`;
  };
  const saveInvoice = (o: Order, no: string) => {
    const v = no.trim() || undefined;
    if (o.bundle) {
      const bid = o.bundle.id;
      void saveMany('orders', data.orders.filter((x) => x.bundle?.id === bid).map((x) => ({ ...x, invoice: true, bundle: { ...x.bundle!, invoiceNo: v } })));
    } else save('orders', { ...o, invoice: true, invoiceNo: v });
    setInvFor(null);
  };

  const sheet = companyById.get(companyFilter); // 지금 보고 있는 업체 시트 (없으면 전체)
  // 휴대폰: 표 대신 목록 (주문명 · 진행 점 · 금액) → 누르면 아래로 상세가 펼쳐짐
  const mobile = useIsMobile();
  const [openOid, setOpenOid] = useState<string | null>(null);
  const colSpan = mobile ? 3 : sheet ? 16 : 17;
  // 첫 화면: 업체를 고르기 전에는 '업체를 골라주세요'만
  const landing = !sheet && !searching && !missingStep;
  const sum = (list: Order[], k: 'amountKRW' | 'amountForeign') => list.reduce((a, o) => a + (o[k] ?? 0), 0);
  const hasAmt = (list: Order[], k: 'amountKRW' | 'amountForeign') => list.some((o) => o[k] !== undefined);

  // 팀장님·이사님: 조 업체를 고르면 그 조의 주문을 그대로 (보기만)
  // IT 검토용: 조 업체도 바로 고칠 수 있게 (고친 건 IT팀 사본 · 가짜 데이터)
  if (sheet?.team && !auditorView) return <LinkedTeamView company={sheet} kind="orders" onBack={() => setCompanyFilter('')} />;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>주문 관리</h1>
          <p className="muted">마지막 단계인 출고에 체크하면 자동으로 '완료'로 이동해요. 칸을 누르면 바로 고칠 수 있어요 · 완료건도 검색하면 다 나와요.</p>
        </div>
      </div>
      {tabs}

      {!landing && (
      <>
      <p className="stat-scope muted small">
        {sheet ? `${sheet.name} 기준` : '전체 업체 기준'}
        {period ? ` · ${year}년${month ? ` ${Number(month)}월` : ''}` : ''} · 숫자를 누르면 그 단계가 안 된 주문만 보여요
      </p>
      <div className="stat-row">
        {ORDER_STEPS.map((s) => (
          <button
            key={s.key}
            className={`stat ${missingStep === s.key ? 'selected' : ''}`}
            onClick={() => {
              setMissingStep(missingStep === s.key ? null : s.key);
              setTab('open');
            }}
          >
            <span className="stat-num">{stepMissingCounts[s.key]}</span>
            <span className="stat-label">{s.label} 안 된 건</span>
          </button>
        ))}
      </div>

      <div className="toolbar" ref={toolbarRef}>
        <div className={`period ${period ? 'on' : ''}`}>
          <select
            value={year}
            onChange={(e) => {
              setYear(e.target.value);
              if (!e.target.value) setMonth('');
            }}
            title="주문일자 연도"
          >
            <option value="">전체 기간</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}년
              </option>
            ))}
          </select>
          {year && (
            <select value={month} onChange={(e) => setMonth(e.target.value)} title="주문일자 월">
              <option value="">전체 월</option>
              {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map((m) => (
                <option key={m} value={m}>
                  {Number(m)}월
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="seg">
          <button className={tab === 'open' ? 'on' : ''} onClick={() => setTab('open')}>
            진행중 <b>{openOrders.length}</b>
          </button>
          <button className={tab === 'done' ? 'on' : ''} onClick={() => setTab('done')}>
            완료 <b>{doneCount}</b>
          </button>
          <button className={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>
            전체 <b>{base.length}</b>
          </button>
        </div>
        <button
          className={`company-toggle ${sheet || showCompanies ? 'on' : ''}`}
          onClick={() => (sheet ? setCompanyFilter('') : setShowCompanies((v) => !v))}
          title={sheet ? '모든 업체 보기' : '업체(시트) 고르기'}
        >
          {sheet ? (
            <>
              <span className="dot" style={{ background: sheet.color }} />
              {sheet.name} ✕
            </>
          ) : (
            <>업체 고르기 {showCompanies ? '▴' : '▾'}</>
          )}
        </button>
        <input className="search" placeholder="주문명 / 매장코드 / 주문일(9/29) / 비고 검색 (완료건 포함)" value={q} onChange={(e) => setQ(e.target.value)} />
        {sheet && DATA_MODE === 'firestore' && <SyncButton companyId={sheet.id} last={data.config.find((c) => c.id === 'apiSync')} />}
        {missingStep && (
          <button className="link" onClick={() => setMissingStep(null)}>
            '{ORDER_STEPS.find((s) => s.key === missingStep)?.label} 안 된 건' 필터 해제 ✕
          </button>
        )}
        {showCompanies && !sheet && (
          <CompanyPicker
            companies={companies}
            hasData={(c) => data.orders.some((o) => o.companyId === c.id)}
            onPick={(id) => {
              setCompanyFilter(id);
              setShowCompanies(false);
            }}
          />
        )}
      </div>

      </>
      )}
      {searching && <div className="banner">검색 중에는 진행중/완료 구분 없이 전체에서 찾아요. ({rows.length}건)</div>}

      {landing && leaderAll ? (
        <>
          <p className="muted small">🌐 1~3조 모든 업체 주문이에요 (보기만 · 고치는 건 각 조에서). 줄을 누르면 안의 주문을 볼 수 있어요.</p>
          <AllTeamsOrders />
          {companies.some((c) => !c.team) && (
            <div className="pick-company">
              <p>
                <b>내가 직접 등록한 업체</b> · 누르면 그 업체 주문 (고칠 수 있음)
              </p>
              <CompanyPicker
                companies={companies.filter((c) => !c.team)}
                hasData={(c) => data.orders.some((o) => o.companyId === c.id)}
                badge={(c) => <span className="cchip-n">{data.orders.filter((o) => o.companyId === c.id && !isOrderDone(o)).length}</span>}
                onPick={(id) => {
                  setCompanyFilter(id);
                  setShowCompanies(false);
                }}
                emptyText=""
              />
            </div>
          )}
        </>
      ) : landing ? (
        <div className="pick-company">
          <p>
            <b>업체를 골라주세요</b> · 고른 업체의 주문을 볼 수 있어요
          </p>
          <CompanyPicker
            companies={companies}
            hasData={(c) => data.orders.some((o) => o.companyId === c.id)}
            badge={(c) => <span className="cchip-n">{data.orders.filter((o) => o.companyId === c.id && !isOrderDone(o)).length}</span>}
            onPick={(id) => {
              setCompanyFilter(id);
              setShowCompanies(false);
            }}
            emptyText="아직 주문이 있는 업체가 없어요. ＋ 업체 추가를 눌러 시작해요."
          />
        </div>
      ) : (
      <div className="ord-wrap">
      <div
        className={`table-scroll ${tableWide ? 'is-wide' : ''}`}
        ref={scrollRef}
        onMouseOver={(e) => setHoverOid((e.target as HTMLElement).closest<HTMLElement>('tr[data-oid]')?.dataset.oid ?? null)}
        onMouseLeave={() => setHoverOid(null)}
      >
        <table className={`order-table ${rows.some((o) => isOrderDone(o)) ? 'has-done' : ''} ${mobile ? 'm-list' : ''}`} onMouseDown={onTableMouseDown}>
          <thead>
            {mobile ? (
              <tr>
                <th className="c-gutter">
                  <input
                    type="checkbox"
                    className="sel-all"
                    title="보이는 주문 전부 선택 (일괄 완료·묶기)"
                    checked={flat.length > 0 && flat.every((o) => selected.has(o.id))}
                    onChange={(e) => (e.target.checked ? selectAllVisible() : setSelected(new Set()))}
                  />
                </th>
                <th className="c-name">주문</th>
                <th className="m-sum-h">진행 · 금액</th>
              </tr>
            ) : (
            <tr>
              <th className="c-gutter">
                <input
                  type="checkbox"
                  className="sel-all"
                  title="보이는 주문 전부 선택 (일괄 완료·묶기)"
                  checked={flat.length > 0 && flat.every((o) => selected.has(o.id))}
                  onChange={(e) => (e.target.checked ? selectAllVisible() : setSelected(new Set()))}
                />
              </th>
              <th className="c-name c-name-rs" style={nameW ? { width: nameW } : undefined}>
                주문
                <span
                  className="col-resize"
                  title="끌어서 주문 이름 칸 넓히기 · 두 번 누르면 원래대로"
                  onPointerDown={startResize}
                  onDoubleClick={() => {
                    setNameW(null);
                    try {
                      localStorage.removeItem('gd:orderNameW');
                    } catch {
                      /* 무시 */
                    }
                  }}
                />
              </th>
              {codeFirst && <th className="c-code">매장코드</th>}
              {!sheet && <th className="c-co">업체</th>}
              {MID_STEPS.map((s) => (
                <th key={s.key} className="c-step">
                  {s.label}
                </th>
              ))}
              {!codeFirst && <th className="c-code">매장코드</th>}
              <th className="c-date">주문일자</th>
              <th className="c-pack">패킹 완료일</th>
              <th className="c-from">출고 장소</th>
              <th className="c-amt c-krw">원화 금액</th>
              <th className="c-amt">외화 금액</th>
              <th className="c-shipd">관리부 출고일</th>
              <th className="c-onote">비고</th>
              <th className="c-more" />
            </tr>
            )}
          </thead>
          {/* 묶음마다 tbody 하나 → 묶음에 마우스를 올리면 '풀기'가 보임 */}
          {units.map((u, i) => (
            <tbody key={u.bundle?.id ?? u.orders[0].id} className={u.bundle ? 'bundle-body' : undefined}>
              {/* 묶음 앞뒤로 살짝 띄우기 */}
              {i > 0 && (u.bundle || units[i - 1].bundle) && (
                <tr className="bundle-gap" aria-hidden="true">
                  <td colSpan={colSpan} />
                </tr>
              )}
              {renderUnit(u)}
            </tbody>
          ))}
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={colSpan} className="muted small pad empty-cell">
                  해당하는 주문이 없어요.
                </td>
              </tr>
            )}
            {tab !== 'done' && !searching && !sheet && (
              <tr className="add-row">
                <td colSpan={colSpan}>
                  <button className="add-row-btn pick-first" onClick={() => setShowCompanies(true)}>
                    + 주문 추가 · <b>업체를 골라주세요</b> (위 "업체 고르기"에서 업체를 고르면 그 업체로 추가돼요)
                  </button>
                </td>
              </tr>
            )}
            {tab !== 'done' && !searching && sheet && (
              <AddOrderRow
                key={companyFilter}
                colSpan={colSpan}
                companies={companies}
                lockCompany={!!sheet}
                defaultCompanyId={sheet?.id ?? companies[0]?.id ?? null}
                stepCount={MID_STEPS.length}
                compact={mobile}
                codeFirst={codeFirst}
                onAdd={(o) => save('orders', { ...o, sort: Date.now() })}
              />
            )}
          </tbody>
        </table>
      </div>
      {/* 표 밖 오른쪽 ⋯ (넓은 화면) */}
      {!mobile && (
        <div className="ord-gutter" aria-label="주문 메뉴">
          {menuTops.map((m) => {
            const items = rowMenus.current.get(m.id);
            return items ? (
              <div key={m.id} className={`ord-gutter-item ${hoverOid === m.id ? 'hot' : ''}`} style={{ top: m.top, height: m.h }} onMouseEnter={() => setHoverOid(m.id)}>
                <MoreMenu title="완료 처리 · 출고 관리 · 삭제" items={items} />
              </div>
            ) : null;
          })}
        </div>
      )}
      </div>
      )}

      {selected.size > 0 && (
        <div className="select-bar">
          <b>{selected.size}건 선택</b>
          {bundleMates.some((o) => !selected.has(o.id)) && (
            <button className="link" onClick={selectWholeBundles} title="고른 주문이 들어 있는 묶음의 주문을 모두 골라요">
              묶음 전체 선택 ({bundleMates.length}건)
            </button>
          )}
          <button className="primary" onClick={() => markSelected(true)} title="선택한 주문을 출고 체크 (출고 체크된 주문만 완료로 넘어가요)">
            ✓ 출고 체크
          </button>
          {selectedOrders.some(isOrderDone) && <button onClick={() => markSelected(false)}>진행중으로</button>}
          <button onClick={bundleSelected}>
            🔗 같이 출고로 묶기
          </button>
          <button
            onClick={() => {
              const on = !selectedOrders.every((o) => o.packInbound);
              saveMany('orders', selectedOrders.map((o) => ({ ...o, packInbound: on || undefined })));
              setSelected(new Set());
            }}
            title="패킹 후 바로 출고하지 않고 입고 — 주문 이름 옆에 점 · 패킹 확인돼도 날짜는 써 둔 날 · 관리부 패킹 달력엔 '입고' 로"
          >
            {selectedOrders.every((o) => o.packInbound) ? '📥 패킹후입고 풀기' : '📥 패킹후입고'}
          </button>
          {selectedOrders.some((o) => o.bundle) && <button onClick={unbundleSelected}>묶음에서 빼기</button>}
          <button className="link" onClick={() => setSelected(new Set())}>
            선택 해제
          </button>
        </div>
      )}
      {inspecting && <ErpInspector o={data.orders.find((x) => x.id === inspecting.id) ?? inspecting} canQuery={canQuery} onClose={() => setInspecting(null)} onEditInvoice={auditorView ? undefined : (x) => setInvFor(x)} />}
      {/* 인보이스 번호 창 (ERP 내역 창 위에도 뜨게 뒤에 둠) */}
      {invFor && (
        <InvoiceNoModal
          o={invFor}
          orders={invFor.bundle ? data.orders.filter((x) => x.bundle?.id === invFor.bundle!.id) : [invFor]}
          coCode={companyById.get(invFor.companyId ?? '')?.invoiceCode}
          storeAbbr={storeAbbrOf(invFor)}
          storeSrc={storeSrcOf(invFor)}
          onSave={(v, code) => {
            const co = companyById.get(invFor.companyId ?? '');
            if (co && code.trim() && code.trim() !== co.invoiceCode) save('companies', { ...co, invoiceCode: code.trim() });
            saveInvoice(invFor, v);
          }}
          onClose={() => setInvFor(null)}
        />
      )}
    </div>
  );

  // 컴포넌트가 아니라 그리기 함수로 둬서, 다시 그려도 편집 중인 칸이 닫히지 않음
  function renderUnit(u: Unit) {
    return (
      <>
        {u.bundle && (
          <tr
            className={`bundle-head ${over?.id === `b:${u.bundle.id}` ? 'drop-target' : ''}`}
            style={{ '--bc': u.bundle.color } as CSSProperties}
            onDragOver={(e) => {
              if (!dragRef.current) return;
              e.preventDefault();
              if (over?.id !== `b:${u.bundle!.id}`) setOver({ id: `b:${u.bundle!.id}`, after: false });
            }}
            onDrop={(e) => {
              e.preventDefault();
              dropOn(u.orders[0].id, false, u.bundle);
            }}
          >
            <td className="c-gutter">
              <span className="bundle-bar top" />
              <button
                className="bundle-undo"
                title="묶음 풀기 (주문은 그대로 남아요)"
                onClick={() => confirm('이 묶음을 풀까요? (주문은 그대로 남아요)') && dissolve(u.bundle!)}
              >
                풀기
              </button>
            </td>
            {mobile ? (
              <td colSpan={2}>
                <div className="bundle-title m-bundle-title">
                  {bundleSel(u.orders)}
                  <BundleColor color={u.bundle.color} onPick={(c) => recolorBundle(u.bundle!, c)} />
                  <div className={`bundle-name-block ${u.bundle.name ? '' : 'unnamed'}`}>
                    <EditableText value={u.bundle.name ?? ''} oneLine placeholder="묶음 이름 쓰기 ✎" onSave={(v) => renameBundle(u.bundle!, v)} />
                  </div>
                </div>
                <div className="m-bundle-amt">
                  {hasAmt(u.orders, 'amountKRW') && <span>{fmtKRW(sum(u.orders, 'amountKRW'))}</span>}
                  {hasAmt(u.orders, 'amountForeign') && <span>{yenFirst(u.orders[0]) ? fxc.orig(u.orders[0], sum(u.orders, 'amountForeign')) : fmtFX(u.orders.reduce((a, o) => a + (fxc.usd(o, o.amountForeign) ?? 0), 0))}</span>}
                </div>
              </td>
            ) : (
            <>
            <td colSpan={colSpan - 8}>
              <div className="bundle-title">
                {/* 묶음 전체 선택: ⠿ 왼쪽 */}
                {bundleSel(u.orders)}
                <span
                  className="row-handle bundle-handle"
                  draggable
                  title="끌어서 묶음 통째로 옮기기"
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', u.bundle!.name ?? '묶음');
                    const tr = e.currentTarget.closest('tr');
                    if (tr) e.dataTransfer.setDragImage(tr, 20, 14);
                    dragRef.current = `b:${u.bundle!.id}`;
                  }}
                  onDragEnd={endDrag}
                >
                  ⠿
                </span>
                <BundleColor color={u.bundle.color} onPick={(c) => recolorBundle(u.bundle!, c)} />
                <div className={`bundle-name-block ${u.bundle.name ? '' : 'unnamed'}`}>
                  <EditableText value={u.bundle.name ?? ''} oneLine placeholder="묶음 이름 쓰기 ✎" onSave={(v) => renameBundle(u.bundle!, v)} />
                </div>
              </div>
            </td>
            {/* 패킹 완료일: 묶음 안 주문 모두에 한 번에 (주문마다 다르면 '여러 날' — 고치면 모두 같게) */}
            <td className="c-pack bundle-pack" title="묶음 패킹 완료일 — 쓰면 묶음 안 주문 모두에 들어가요">
              {(() => {
                // 관리부 패킹이 다 끝났고 날짜가 하나면 그 날짜 (굵게)
                const fins = [...new Set(u.orders.map((o) => packShownOf(o) ?? ''))];
                if (fins.length === 1 && fins[0]) return <PackDone d={fins[0]} inbound={u.orders.every((o) => o.packInbound)} />;
                const vals = [...new Set(u.orders.map((o) => o.packing ?? ''))];
                const same = vals.length === 1 ? vals[0] : '';
                return <EditableText key={vals.join('|')} value={same} oneLine placeholder={vals.length > 1 ? '여러 날 · 한번에 ✎' : '한번에 ✎'} onSave={(v) => setBundlePacking(u.bundle!, v)} />;
              })()}
            </td>
            <td />
            {/* 묶음 합계는 원화/외화 금액 칸 바로 위에 */}
            <td className="c-amt bundle-amt">{hasAmt(u.orders, 'amountKRW') && fmtKRW(sum(u.orders, 'amountKRW'))}</td>
            <td className="c-amt bundle-amt">
              {hasAmt(u.orders, 'amountForeign') &&
                (yenFirst(u.orders[0]) ? (
                  <>
                    {fxc.orig(u.orders[0], sum(u.orders, 'amountForeign'))}
                    <small className="fx-orig">{fmtFX(u.orders.reduce((a, o) => a + (fxc.usd(o, o.amountForeign) ?? 0), 0))}</small>
                  </>
                ) : (
                  <>
                    {fmtFX(u.orders.reduce((a, o) => a + (fxc.usd(o, o.amountForeign) ?? 0), 0))}
                    {fxc.orig(u.orders[0], 1) && <small className="fx-orig">{fxc.orig(u.orders[0], sum(u.orders, 'amountForeign'))}</small>}
                  </>
                ))}
            </td>
            <td className="c-shipd bundle-ship" title="묶음 출고일">
              <DateCell value={u.bundle.shipDate} onSave={(v) => setBundleShip(u.bundle!, v)} />
            </td>
            <td colSpan={2} />
            </>
            )}
          </tr>
        )}
        {u.orders.map((o, i) => (
          <Fragment key={o.id}>{renderRow(o, u.bundle, i === u.orders.length - 1)}</Fragment>
        ))}
      </>
    );
  }

  /** 휴대폰 한 줄: 주문명 · 진행 점 5개 · 금액 → 누르면 아래로 상세 (모든 칸 고치기) */
  function renderMobileRow(o: Order, bundle: OrderBundle | undefined, last: boolean) {
    const done = isOrderDone(o);
    const open = openOid === o.id;
    const sel = selected.has(o.id);
    const patch = (p: Partial<Order>) => save('orders', { ...o, ...p });
    const txt = (k: 'storeCode' | 'packing' | 'shipFrom' | 'note', ph: string, expand = false) => (
      <EditableText value={o[k] ?? ''} oneLine={!expand} expand={expand} placeholder={ph} onSave={(v) => patch({ [k]: v || undefined })} />
    );
    const nDone = MID_STEPS.filter((s) => o[s.key]).length;
    const usd = fxc.usd(o, o.amountForeign);
    const outD = (() => {
      const d = (o.outRows ?? []).map((x) => x.date ?? '').concat(o.outDate ?? '').filter(Boolean).sort().pop();
      return done && d ? d.replace(/[^\d]/g, '').replace(/^(\d{4})(\d{2})(\d{2}).*/, '$1-$2-$3') : '';
    })();
    const bc = bundle ? ({ '--bc': bundle.color } as CSSProperties) : undefined;
    return (
      <>
        <tr data-oid={o.id} className={`m-row ${done ? 'is-done' : ''} ${sel ? 'is-selected' : ''} ${bundle ? 'in-bundle' : ''} ${open ? 'm-open' : ''}`} style={bc} onClick={() => setOpenOid(open ? null : o.id)}>
          <td className="c-gutter" onClick={(e) => e.stopPropagation()}>
            {bundle && <span className={`bundle-bar ${last && !open ? 'bottom' : ''}`} />}
            <input type="checkbox" className="sel" checked={sel} onChange={() => toggleSel(o.id)} title="선택 (묶기)" />
          </td>
          <td className="c-name">
            <div className="m-name">
              {showNew(o) && <span className="auto-tag">NEW</span>}
              <span className="m-name-t">{shownName(o)}</span>
            </div>
            {o.note && <div className="m-note-line">{o.note}</div>}
          </td>
          <td className="m-sum">
            <div className="m-steps" title={`${nDone}/${MID_STEPS.length} 단계`}>
              {done ? (
                <span className="tag green">완료{outD ? ` ${outD.slice(5).replace('-', '/')}` : ''}</span>
              ) : (
                MID_STEPS.map((s) => <i key={s.key} className={o[s.key] ? 'on' : ''} />)
              )}
            </div>
            <div className="m-amt">{usd !== undefined ? (yenFirst(o) ? fxc.orig(o, o.amountForeign) : fmtFX(usd)) : o.amountKRW !== undefined ? fmtKRW(o.amountKRW) : ''}</div>
            <span className="m-chev">{open ? '▴' : '▾'}</span>
          </td>
        </tr>
        {open && (
          <tr className={`m-detail ${bundle ? 'in-bundle' : ''}`} style={bc}>
            <td className="c-gutter">{bundle && <span className={`bundle-bar ${last ? 'bottom' : ''}`} />}</td>
            <td colSpan={2}>
              <div className="m-det">
                <div className="m-det-steps">
                  {MID_STEPS.map((s, i) => (
                    <label key={s.key} className={`m-step ${o[s.key] ? 'on' : ''}`}>
                      <input type="checkbox" checked={o[s.key]} onChange={() => toggle(o, s.key)} />
                      <span>
                        {i + 1}. {s.label}
                      </span>
                    </label>
                  ))}
                </div>
                <dl className="m-det-grid">
                  <dt>주문명</dt>
                  <dd>
                    <EditableText value={shownName(o)} oneLine onSave={(v) => v && v !== shownName(o) && patch({ name: v })} />
                  </dd>
                  {!sheet && (
                    <>
                      <dt>업체</dt>
                      <dd>
                        <CompanyCell company={companyById.get(o.companyId ?? '')} companies={companies} onSave={(id) => patch({ companyId: id })} />
                      </dd>
                    </>
                  )}
                  <dt>매장코드</dt>
                  <dd>{txt('storeCode', '매장코드')}</dd>
                  <dt>주문일자</dt>
                  <dd>
                    <DateCell value={o.orderDate} onSave={(v) => patch({ orderDate: v })} />
                  </dd>
                  <dt>패킹 완료일</dt>
                  <dd>{packShownOf(o) ? <PackDone d={packShownOf(o)!} memo={o.packing} inbound={o.packInbound} /> : txt('packing', '패킹')}</dd>
                  <dt>출고 장소</dt>
                  <dd>{txt('shipFrom', '출고 장소')}</dd>
                  <dt>원화 금액</dt>
                  <dd className="m-amt-cell">
                    {stepSkipped(o, 'erp') ? (
                      <span className="api-tag skip" title="ERP 등록을 ✕ (필요 없음) 로 둔 주문">불필요</span>
                    ) : (
                      (o.amountSource?.startsWith('api') || !!o.expNo) && <ApiTag o={o} onInspect={canInspect ? () => setInspecting(o) : undefined} />
                    )}
                    <AmountCell value={o.amountKRW} kind="krw" onSave={(v) => patch({ amountKRW: v, amountSource: v === undefined && o.amountForeign === undefined ? undefined : 'manual' })} />
                  </dd>
                  <dt>외화 금액</dt>
                  <dd className="m-amt-cell">
                    <AmountCell
                      value={o.amountForeign}
                      kind="fx"
                      ph={fxc.curOf(o) !== 'USD' ? fxc.curOf(o) : undefined}
                      display={
                        fxc.curOf(o) !== 'USD'
                          ? (v) => fxShow(o, v)
                          : undefined
                      }
                      onSave={(v) => patch({ amountForeign: v, amountSource: v === undefined && o.amountKRW === undefined ? undefined : 'manual' })}
                    />
                  </dd>
                  <dt>비고</dt>
                  <dd className="m-note-cell">{txt('note', '비고', true)}</dd>
                  <dt>관리부 출고일</dt>
                  <dd>
                    {bundle ? (
                      <DateCell value={bundle.shipDate} onSave={(v) => setBundleShip(bundle, v)} />
                    ) : (
                      <DateCell value={o.shipDate} onSave={(v) => patch({ shipDate: v || undefined })} />
                    )}
                    {bundle && <span className="muted small">묶음</span>}
                  </dd>
                  {outD && (
                    <>
                      <dt>ERP 출고일</dt>
                      <dd>{outD}</dd>
                    </>
                  )}
                </dl>
                <div className="m-det-foot">
                  <MoreMenu
                    title="완료 처리 · 삭제"
                    items={[
                      ...(o.closed ? [{ label: '↩ 수동 완료 취소', onClick: () => patch({ closed: false }) }] : []),
                      ...(canInspect ? [{ label: '🔍 ERP 내역 보기', onClick: () => setInspecting(o) }] : []),
                      { label: '🗑 삭제', danger: true, onClick: () => confirm(`"${o.name}" 주문을 삭제할까요?`) && remove('orders', o.id) },
                    ]}
                  />
                  <button className="link small" onClick={() => setOpenOid(null)}>
                    접기 ▴
                  </button>
                </div>
              </div>
            </td>
          </tr>
        )}
      </>
    );
  }

  function renderRow(o: Order, bundle: OrderBundle | undefined, last: boolean) {
    if (mobile) return renderMobileRow(o, bundle, last);
    const done = isOrderDone(o);
    const patch = (p: Partial<Order>) => save('orders', { ...o, ...p });
    const txt = (k: 'storeCode' | 'packing' | 'shipFrom' | 'note', ph: string) => (
      <EditableText value={o[k] ?? ''} oneLine placeholder={ph} onSave={(v) => patch({ [k]: v || undefined })} />
    );
    const sel = selected.has(o.id);
    // 출고 관리에 보이는 주문인가 (묶음이면 묶음 안에 출고승인 주문이 있을 때 · 아니면 이 주문이 출고승인)
    const inShip = bundle ? data.orders.some((x) => x.bundle?.id === bundle.id && x.outStatus === 'approved') : o.outStatus === 'approved';
    const menuItems: MenuItem[] = [
      // 수동 완료 처리는 뺌 — 예전에 수동 완료한 주문만 되돌릴 수 있게
      ...(o.closed ? [{ label: '↩ 수동 완료 취소', onClick: () => patch({ closed: false }) }] : []),
      ...(inShip ? [{ label: `🚚 출고 관리에서 보기${bundle ? ' (묶음)' : ''}`, onClick: () => (window.location.hash = `/shipping?hl=${o.id}`) }] : []),
      ...(canInspect ? [{ label: '🔍 ERP 내역 보기', onClick: () => setInspecting(o) }] : []),
      { label: '🗑 삭제', danger: true, onClick: () => confirm(`"${o.name}" 주문을 삭제할까요?`) && remove('orders', o.id) },
    ];
    rowMenus.current.set(o.id, menuItems);
    const step = (k: OrderStepKey, label: string) => (
      <td
        key={k}
        className="c-step"
        data-k={k}
        onContextMenu={(e) => {
          if (k === 'shipped') return;
          e.preventDefault();
          toggleSkip(o, k);
        }}
        title={k === 'shipped' ? undefined : stepSkipped(o, k) ? `${label}: 이 주문은 필요 없음 — 눌러서(또는 오른쪽 클릭) 다시 필요로` : `${label} · 오른쪽 클릭하면 '이 주문은 필요 없음(✕)'`}
      >
        {stepSkipped(o, k) ? (
          <button className="step-skip" aria-label={`${label} 필요 없음`} onClick={() => toggleSkip(o, k)}>
            ✕
          </button>
        ) : (
          <input type="checkbox" checked={stepDrag?.k === k && stepDrag.ids.has(o.id) ? stepDrag.val : !!o[k]} onChange={() => toggle(o, k)} aria-label={label} />
        )}
      </td>
    );
    return (
      <tr
        data-oid={o.id}
        className={`${done ? 'is-done' : ''} ${sel ? 'is-selected' : ''} ${bundle ? 'in-bundle' : ''} ${dragId === o.id ? 'row-dragging' : ''} ${
          over?.id === o.id ? (over.after ? 'drop-after' : 'drop-before') : ''
        }`}
        style={bundle ? ({ '--bc': bundle.color } as CSSProperties) : undefined}
        onDragOver={(e) => {
          if (!dragRef.current) return;
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          const after = e.clientY > r.top + r.height / 2;
          if (over?.id !== o.id || over.after !== after) setOver({ id: o.id, after });
        }}
        onDrop={(e) => {
          e.preventDefault();
          dropOn(o.id, over?.id === o.id ? over.after : false);
        }}
      >
        <td className="c-gutter">
          {bundle && <span className={`bundle-bar ${last ? 'bottom' : ''}`} />}
          <span
            className="row-handle"
            draggable
            title="끌어서 위치 바꾸기 (묶음 안에 놓으면 그 묶음으로)"
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', o.name);
              const tr = e.currentTarget.closest('tr');
              if (tr) e.dataTransfer.setDragImage(tr, 20, 14);
              dragRef.current = o.id;
              setTimeout(() => setDragId(o.id), 0);
            }}
            onDragEnd={endDrag}
          >
            ⠿
          </span>
          <input type="checkbox" className="sel" checked={sel} onChange={() => toggleSel(o.id)} title="선택 (묶기)" />
        </td>
        <td className="c-name">
          <div className="name-wrap">
            {showNew(o) && (
              <span className="auto-tag" title={`ERP 에서 자동으로 등록된 주문이에요${o.expNo ? ` (EXP_NO ${o.expNo})` : ''}. 이름을 바꾸거나 들어온 지 1주일이 지나면 표시가 사라져요.`}>
                NEW
              </span>
            )}
            {o.packInbound && <span className="pin-dot" title="패킹 후 입고 (주문 관리에서 선택 → 📥 패킹후입고 로 풀기)" />}
            <EditableText value={shownName(o)} oneLine expand onSave={(v) => v && v !== shownName(o) && patch({ name: v })} />
          </div>
        </td>
        {codeFirst && <td className="c-code">{txt('storeCode', '매장코드')}</td>}
        {!sheet && (
          <td className="c-co">
            <CompanyCell company={companyById.get(o.companyId ?? '')} companies={companies} onSave={(id) => patch({ companyId: id })} />
          </td>
        )}
        {MID_STEPS.map((s) => step(s.key, s.label))}
        {!codeFirst && <td className="c-code">{txt('storeCode', '매장코드')}</td>}
        <td className="c-date">
          <DateCell value={o.orderDate} onSave={(v) => patch({ orderDate: v })} />
        </td>
        <td className="c-pack">{packShownOf(o) ? <PackDone d={packShownOf(o)!} memo={o.packing} inbound={o.packInbound} /> : txt('packing', '패킹')}</td>
        <td className="c-from">{txt('shipFrom', '출고 장소')}</td>
        <td className="c-amt c-krw">
          <div className="amt-wrap">
            {stepSkipped(o, 'erp') ? (
                      <span className="api-tag skip" title="ERP 등록을 ✕ (필요 없음) 로 둔 주문">불필요</span>
                    ) : (
                      (o.amountSource?.startsWith('api') || !!o.expNo) && <ApiTag o={o} onInspect={canInspect ? () => setInspecting(o) : undefined} />
                    )}
            <AmountCell
              value={o.amountKRW}
              kind="krw"
              onSave={(v) => patch({ amountKRW: v, amountSource: v === undefined && o.amountForeign === undefined ? undefined : 'manual' })}
            />
          </div>
        </td>
        <td className="c-amt">
          <AmountCell
            value={o.amountForeign}
            kind="fx"
            ph={fxc.curOf(o) !== 'USD' ? fxc.curOf(o) : undefined}
            display={
              fxc.curOf(o) !== 'USD'
                ? (v) => fxShow(o, v)
                : undefined
            }
            onSave={(v) => patch({ amountForeign: v, amountSource: v === undefined && o.amountKRW === undefined ? undefined : 'manual' })}
          />
        </td>
        {/* 출고일: 묶음이면 묶음 머리줄에서 (여기는 흐리게 보기만), 아니면 이 주문 */}
        <td className="c-shipd">
          {bundle ? (
            bundle.shipDate ? <span className="muted small" title="묶음 출고일 (묶음 머리줄에서 바꿔요)">{bundle.shipDate.replace(/-/g, '.')}</span> : null
          ) : (
            <DateCell value={o.shipDate} onSave={(v) => patch({ shipDate: v || undefined })} />
          )}
        </td>
        <td className="c-onote">
          <EditableText value={o.note ?? ''} oneLine expand placeholder="비고" onSave={(v) => patch({ note: v || undefined })} />
        </td>
        <td className="c-more">
          <div className="status-cell">
            {done && <span className="tag green">완료</span>}
            {/* ERP 출고일 (출고승인) — 완료건에만 · 여러 번 나눠 나갔으면 마지막 날 */}
            {(() => {
              const d = (o.outRows ?? []).map((x) => x.date ?? '').concat(o.outDate ?? '').filter(Boolean).sort().pop();
              if (!done || !d) return null; // 완료건에만
              const iso = d.replace(/[^\d]/g, '').replace(/^(\d{4})(\d{2})(\d{2}).*/, '$1-$2-$3');
              return (
                <span className="out-date" title={`ERP 출고일 (출고승인) ${iso}`}>
                  출고 {iso.slice(2).replace(/-/g, '.')}
                </span>
              );
            })()}
            <MoreMenu title="완료 처리 · 출고 관리 · 삭제" items={menuItems} />
          </div>
        </td>
      </tr>
    );
  }
}

/** ERP 에서 금액 다시 불러오기 (서버 함수 syncOrderAmountsNow). 평일 업무시간 30분마다 자동으로도 돌아감 */
function SyncButton({ companyId, last }: { companyId: string; last?: ConfigDoc }) {
  const { viewTeam } = useAccess();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [result, setResult] = useState<{ ok: boolean; lines: string[] } | null>(null);
  const run = async () => {
    setBusy(true);
    setMsg('');
    setResult(null);
    const at = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    try {
      const r = (await httpsCallable(functions, 'syncOrderAmountsNow')({ companyId, team: viewTeam })).data as { checked: number; updated: number; errors: string[]; imported?: number };
      const lines = [
        `${at} 완료 · 주문 ${r.checked}건 확인 · 금액 ${r.updated}건 바뀜`,
        // imported 가 아예 없으면 예전 서버 함수 (새 주문 자동 등록 전 버전)
        r.imported === undefined ? '⚠ 새 주문 자동 등록은 아직 꺼져 있어요 (deploy.bat 으로 서버 함수를 새로 올려 주세요)' : `새 주문 ${r.imported}건 등록${r.imported ? ' — 표 맨 아래 NEW 표시' : ' (최근 3일 새 주문 없음 또는 업체 매장코드 미입력)'}`,
        ...(r.errors?.length ? [`오류 ${r.errors.length}건: ${r.errors[0]}`] : []),
      ];
      setResult({ ok: !r.errors?.length, lines });
      setMsg(`${at} 완료`);
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      const text = code.includes('not-found') || code.includes('internal') ? `금액 불러오기 실패 (${(e as Error).message})` : `금액 불러오기 실패 (${code})`;
      setResult({ ok: false, lines: [`${at} ${text}`] });
      setMsg(text);
    } finally {
      setBusy(false);
    }
  };
  const lastAt = last?.at ? new Date(last.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <span className="sync-box" title={msg || (lastAt ? `마지막 자동 갱신 ${lastAt}` : 'ERP 에서 최근 3일 새 주문 + 원화·외화 금액 바로 불러오기')}>
      <button className="sync-btn" onClick={run} disabled={busy}>
        {busy ? '불러오는 중…' : '↻ 주문 불러오기'}
      </button>
      {(msg || lastAt) && <span className="sync-msg">{msg || `자동 ${lastAt}`}</span>}
      {result && (
        <span className={`sync-result ${result.ok ? 'ok' : 'bad'}`} role="status">
          {result.lines.map((l, i) => (
            <span key={i}>{l}</span>
          ))}
          <button className="sync-result-x" onClick={() => setResult(null)} title="닫기">
            ✕
          </button>
        </span>
      )}
    </span>
  );
}

/** 금액 앞 '예정/승인' 표시. 누르면 ERP 에서 받은 내역 (확인용) */
function ApiTag({ o, onInspect }: { o: Order; onInspect?: () => void }) {
  const [open, setOpen] = useState(false);
  const approved = !!o.outStatus && o.outStatus !== 'pending';
  const manual = !o.amountSource?.startsWith('api'); // 주문번호는 있는데 금액은 사람이 쓴 것
  const label = manual && !o.outStatus ? '번호' : o.outStatus === 'partial' ? '일부' : approved ? '승인' : '예정';
  const rows = o.outRows ?? [];
  const okRows = rows.filter((r) => r.status === '출고승인');
  const sumK = okRows.reduce((a, r) => a + (r.k ?? 0), 0);
  const sumF = okRows.reduce((a, r) => a + (r.f ?? 0), 0);
  return (
    <span className="api-tag-box" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOpen(false)}>
      <button className={`api-tag ${manual ? 'manual' : o.outStatus === 'partial' ? 'partial' : approved ? 'approved' : 'pending'}`} onClick={() => setOpen((v) => !v)} title={manual ? `ERP 주문번호 ${o.expNo} · 금액은 직접 쓴 값이라 ERP 금액으로 안 바뀌어요` : '눌러서 ERP 내역 보기'}>
        {label}
      </button>
      {open && (
        <div className="api-pop" tabIndex={-1}>
          <div className="api-pop-head">
            <b>EXP_NO {o.expNo ?? '-'}</b>
            {manual && <div className="muted small">금액은 직접 쓴 값이라 그대로 둬요 (주문번호 · 출고승인은 ERP 에서 계속 받아요). 금액 칸을 비우면 ERP 금액을 받아요.</div>}
            {!manual && (o.manualKRW != null || o.manualForeign != null) && (
              <div className="muted small">
                ERP 에 주문이 생기기 전 직접 써 둔 금액: {fmtKRW(o.manualKRW ?? undefined)} · {fmtFX(o.manualForeign ?? undefined)}
              </div>
            )}
            {o.apiSyncedAt && <span className="muted small"> · {new Date(o.apiSyncedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 확인</span>}
          </div>
          {(o.planKRW !== undefined || o.planForeign !== undefined) && (
            <div className="api-pop-line">
              <span>예정 금액 (API 1)</span>
              <span>{fmtKRW(o.planKRW)}</span>
              <span>{fmtFX(o.planForeign)}</span>
            </div>
          )}
          {rows.length > 0 ? (
            <table className="api-pop-table">
              <thead>
                <tr>
                  <th>출고일</th>
                  <th>상태</th>
                  <th className="r">원화</th>
                  <th className="r">외화</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className={r.status === '출고승인' ? '' : 'dim'}>
                    <td>{r.date ?? '-'}</td>
                    <td>{r.status}</td>
                    <td className="r">{r.k === null ? '-' : fmtKRW(r.k)}</td>
                    <td className="r">{r.f === null ? '-' : fmtFX(r.f)}</td>
                  </tr>
                ))}
              </tbody>
              {okRows.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={2}>승인 합계 (지금 금액)</td>
                    <td className="r">{fmtKRW(sumK)}</td>
                    <td className="r">{fmtFX(sumF)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          ) : (
            <p className="muted small" style={{ margin: '6px 0 0' }}>
              {approved ? '줄별 내역은 서버 함수를 새로 올린 뒤 다음 갱신부터 보여요.' : '아직 출고 내역이 없어요.'}
            </p>
          )}
          {onInspect && (
            <button className="link small api-inspect-btn" onClick={onInspect}>
              🔍 ERP 내역 자세히
            </button>
          )}
        </div>
      )}
    </span>
  );
}

type RawCall = { query: string; status: number; body: { success?: boolean; Infos?: Record<string, unknown>[] } | null; text?: string; expNo?: string };
type InspectResult = { api1: RawCall | null; api2: RawCall[] };
const numOf = (v: unknown) => (v === null || v === undefined || v === '' ? undefined : Number(v));

/** 관리자 확인용: 이 주문으로 ERP API 를 다시 불러서 받은 그대로 보여줌 (아무것도 저장/수정 안 함) */
function ErpInspector({ o, canQuery, onClose, onEditInvoice }: { o: Order; canQuery: boolean; onClose: () => void; onEditInvoice?: (o: Order) => void }) {
  const [orderDate, setOrderDate] = useState(o.orderDate ?? '');
  const [storeCode, setStoreCode] = useState(o.storeCode ?? '');
  const [res, setRes] = useState<InspectResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async () => {
    setBusy(true);
    setErr('');
    try {
      const r = await httpsCallable(functions, 'inspectOrderApi')({ orderDate, storeCode: storeCode.trim(), expNo: o.expNo });
      setRes(r.data as InspectResult);
    } catch (e) {
      const m = (e as { message?: string }).message ?? String(e);
      setErr(/not.?found|internal/i.test(m) && !/apiKey/.test(m) ? `${m} — 서버 함수를 새로 올렸는지 확인해 주세요.` : m);
    } finally {
      setBusy(false);
    }
  };

  const infos1 = res?.api1?.body?.Infos ?? [];
  const plannedK = infos1.reduce((a, r) => a + (numOf(r.TOTAL_OUT_AMT_K) ?? 0), 0);
  const plannedF = infos1.reduce((a, r) => a + (numOf(r.TOTAL_OUT_AMT_F) ?? 0), 0);
  const rows2 = (res?.api2 ?? []).flatMap((c) => c.body?.Infos ?? []);
  const approved = rows2.filter((r) => r.OUT_STATUS === '출고승인');
  const apK = approved.reduce((a, r) => a + (numOf(r.TOTAL_OUTBOUND_AMT_K) ?? 0), 0);
  const apF = approved.reduce((a, r) => a + (numOf(r.TOTAL_OUTBOUND_AMT_F) ?? 0), 0);
  const allK = rows2.reduce((a, r) => a + (numOf(r.TOTAL_OUTBOUND_AMT_K) ?? 0), 0);
  const allF = rows2.reduce((a, r) => a + (numOf(r.TOTAL_OUTBOUND_AMT_F) ?? 0), 0);
  const diffK = (a?: number, b?: number) => (a === undefined || b === undefined ? '' : a - b === 0 ? '같음' : `${a - b > 0 ? '+' : ''}${fmtKRW(a - b)}`);
  const diffF = (a?: number, b?: number) => (a === undefined || b === undefined ? '' : Math.abs(a - b) < 0.005 ? '같음' : `${a - b > 0 ? '+' : ''}${fmtFX(Math.round((a - b) * 100) / 100)}`);

  return (
    <Modal title={`ERP 내역 · ${o.name}`} onClose={onClose} wide>
      <p className="muted small" style={{ marginTop: 0 }}>
        자동 갱신(30분마다)으로 저장해 둔 ERP 내역이에요 — 여는 것만으로는 API 를 부르지 않아요.
        {canQuery ? ' [ERP 에서 다시 조회]를 누르면 지금 ERP 값을 직접 불러와요 (API 2~3번 · 대시보드 금액은 안 바뀜).' : ''}
      </p>
      {!res && <SavedErp o={o} onEditInvoice={onEditInvoice} />}
      {canQuery && (
      <div className="insp-form">
        <label>
          주문일자 <input className="cell-input" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} placeholder="2026-09-29" />
        </label>
        <label>
          매장코드 <input className="cell-input" value={storeCode} onChange={(e) => setStoreCode(e.target.value)} />
        </label>
        <button className="primary" onClick={run} disabled={busy}>
          {busy ? '불러오는 중…' : 'ERP 에서 다시 조회'}
        </button>
        <span className="muted small">날짜나 매장코드를 바꿔서 시험해 볼 수 있어요.</span>
      </div>
      )}
      {err && <p className="insp-err">{err}</p>}
      {res && (
        <>
          <table className="insp-sum">
            <thead>
              <tr>
                <th />
                <th className="r">원화</th>
                <th className="r">외화</th>
                <th className="r">대시보드와 차이 (원화)</th>
                <th className="r">(외화)</th>
              </tr>
            </thead>
            <tbody>
              <tr className="me">
                <td>지금 대시보드에 저장된 금액</td>
                <td className="r">{fmtKRW(o.amountKRW)}</td>
                <td className="r">{fmtFX(o.amountForeign)}</td>
                <td />
                <td />
              </tr>
              <tr>
                <td>API 1 예정 금액 합계 (TOTAL_OUT_AMT) · {infos1.length}줄</td>
                <td className="r">{fmtKRW(plannedK)}</td>
                <td className="r">{fmtFX(plannedF)}</td>
                <td className="r">{diffK(plannedK, o.amountKRW)}</td>
                <td className="r">{diffF(plannedF, o.amountForeign)}</td>
              </tr>
              <tr>
                <td>API 2 출고승인 줄 합계 · {approved.length}줄</td>
                <td className="r">{fmtKRW(apK)}</td>
                <td className="r">{fmtFX(apF)}</td>
                <td className="r">{diffK(apK, o.amountKRW)}</td>
                <td className="r">{diffF(apF, o.amountForeign)}</td>
              </tr>
              <tr>
                <td>API 2 모든 줄 합계 (승인 여부 상관없이) · {rows2.length}줄</td>
                <td className="r">{fmtKRW(allK)}</td>
                <td className="r">{fmtFX(allF)}</td>
                <td className="r">{diffK(allK, o.amountKRW)}</td>
                <td className="r">{diffF(allF, o.amountForeign)}</td>
              </tr>
            </tbody>
          </table>
          <RawBlock title="API 1 · 주문 조회 (getexorderdata)" call={res.api1} />
          {res.api2.length === 0 && <p className="muted small">API 1 에서 EXP_NO 를 못 받아서 API 2 는 부르지 않았어요.</p>}
          {res.api2.map((c) => (
            <RawBlock key={c.expNo} title={`API 2 · 출고 조회 (getoutbounddata) · EXP_NO ${c.expNo}`} call={c} />
          ))}
        </>
      )}
    </Modal>
  );
}

/** API 응답 하나: Infos 를 모든 칸 그대로 표로 + 원본 JSON */
function RawBlock({ title, call }: { title: string; call: RawCall | null }) {
  if (!call) return null;
  const infos = call.body?.Infos ?? [];
  const keys = [...new Set(infos.flatMap((r) => Object.keys(r)))];
  const isAmt = (k: string) => /AMT|QTY|CNT/i.test(k);
  return (
    <section className="insp-block">
      <h4>{title}</h4>
      <div className="muted small insp-query">
        {call.query} · HTTP {call.status} · success: {String(call.body?.success ?? '-')} · {infos.length}줄
      </div>
      {infos.length > 0 && (
        <div className="insp-scroll">
          <table className="insp-table">
            <thead>
              <tr>
                <th>#</th>
                {keys.map((k) => (
                  <th key={k} className={isAmt(k) ? 'r' : ''}>
                    {k}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {infos.map((r, i) => (
                <tr key={i} className={r.OUT_STATUS && r.OUT_STATUS !== '출고승인' ? 'dim' : ''}>
                  <td>{i + 1}</td>
                  {keys.map((k) => (
                    <td key={k} className={isAmt(k) ? 'r' : ''}>
                      {r[k] === null ? <span className="muted">null</span> : String(r[k] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <details>
        <summary className="muted small">받은 그대로 (JSON)</summary>
        <pre className="insp-json">{call.body ? JSON.stringify(call.body, null, 2) : call.text}</pre>
      </details>
    </section>
  );
}

/** 묶음 색 바꾸기: 동그라미를 누르면 색 고르기 */
function BundleColor({ color, onPick }: { color: string; onPick: (c: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="bundle-color" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOpen(false)}>
      <button className="bundle-color-dot" style={{ background: color }} title="묶음 색 바꾸기" onClick={() => setOpen((v) => !v)} />
      {open && (
        <div className="bundle-color-pop" tabIndex={-1}>
          {BUNDLE_COLORS.map((c) => (
            <button
              key={c}
              className={`swatch ${c === color ? 'on' : ''}`}
              style={{ background: c }}
              title={c}
              onClick={() => {
                onPick(c);
                setOpen(false);
              }}
            />
          ))}
          <label className="swatch custom" title="다른 색 직접 고르기">
            +
            <input type="color" value={color} onChange={(e) => onPick(e.target.value)} />
          </label>
        </div>
      )}
    </span>
  );
}

/** 저장해 둔 ERP 내역 (자동 갱신 때 받은 값) — API 안 부름 */
function SavedErp({ o, onEditInvoice }: { o: Order; onEditInvoice?: (o: Order) => void }) {
  const { data } = useStore();
  const { companyById } = useLookups();
  const co = companyById.get(o.companyId ?? '');
  const branches = useStoreBranches(co?.storeCodes ?? []);
  const auto = invoiceOf(o) ? '' : autoInvoiceOf(o.bundle ? data.orders.filter((x) => x.bundle?.id === o.bundle!.id) : [o], co, branches);
  const rows = o.outRows ?? [];
  const ok = rows.filter((r) => r.status === '출고승인');
  return (
    <div className="saved-erp">
      <table className="insp-sum">
        <thead>
          <tr>
            <th />
            <th className="r">원화</th>
            <th className="r">외화</th>
          </tr>
        </thead>
        <tbody>
          <tr className="me">
            <td>대시보드 금액</td>
            <td className="r">{fmtKRW(o.amountKRW)}</td>
            <td className="r">{fmtFX(o.amountForeign)}</td>
          </tr>
          {(o.planKRW !== undefined || o.planForeign !== undefined) && (
            <tr>
              <td>ERP 예정 금액 (주문 조회)</td>
              <td className="r">{fmtKRW(o.planKRW)}</td>
              <td className="r">{fmtFX(o.planForeign)}</td>
            </tr>
          )}
          <tr>
            <td>출고승인 합계 · {ok.length}줄</td>
            <td className="r">{fmtKRW(ok.reduce((a, r) => a + (r.k ?? 0), 0))}</td>
            <td className="r">{fmtFX(ok.reduce((a, r) => a + (r.f ?? 0), 0))}</td>
          </tr>
        </tbody>
      </table>
      <p className="saved-inv">
        🧾 인보이스 번호 <b>{invoiceOf(o) ?? (auto || '—')}</b>
        {o.bundle?.invoiceNo ? (
          <span className="muted small"> (묶음 {o.bundle.name || ''} 에 저장)</span>
        ) : invoiceOf(o) ? null : auto ? (
          <span className="muted small"> (규칙대로 만든 번호 · 아직 저장 안 함)</span>
        ) : (
          <span className="muted small"> · 설정 › 매장 설정에 업체 약자를 넣으면 자동으로 만들어요</span>
        )}
        {onEditInvoice && (
          <button className="link small" style={{ marginLeft: 8 }} onClick={() => onEditInvoice(o)}>
            {invoiceOf(o) ? '✏️ 수정' : '＋ 적기'}
          </button>
        )}
      </p>
      <p className="muted small">
        EXP_NO {o.expNo ?? '-'}
        {o.apiSyncedAt ? ` · ${new Date(o.apiSyncedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 에 확인한 값` : ' · 아직 ERP 에서 확인 전'}
      </p>
      {rows.length > 0 && (
        <table className="insp-sum">
          <thead>
            <tr>
              <th>출고일</th>
              <th>상태</th>
              <th className="r">원화</th>
              <th className="r">외화</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{r.date ?? '-'}</td>
                <td>{r.status}</td>
                <td className="r">{fmtKRW(r.k ?? undefined)}</td>
                <td className="r">{fmtFX(r.f ?? undefined)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** 주문 관리: 📋 주문 리스트 · 📦 관리부 패킹 (달력) */
export default function Orders() {
  // ↗ 로 특정 주문을 열고 오면 (#/orders?…&o=주문) 언제나 주문 리스트로 — 마지막에 본 탭(오픈주문관리 등)으로 가지 않게
  const focusing = () => /[?&]o=[^&]+/.test(window.location.hash);
  const [tab, setTab] = useState<'list' | 'pack' | 'open'>(() => {
    if (focusing()) return 'list';
    try {
      const t = localStorage.getItem('gd:ordersTab');
      return t === 'pack' || t === 'open' ? t : 'list';
    } catch {
      return 'list';
    }
  });
  useLsTab('gd:ordersTab', (v) => setTab(v === 'pack' || v === 'open' ? v : 'list'));
  useEffect(() => {
    const on = () => focusing() && setTab('list');
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const pickTab = (t: 'list' | 'pack' | 'open') => {
    setTab(t);
    try {
      localStorage.setItem('gd:ordersTab', t);
    } catch {
      /* 무시 */
    }
  };
  const tabs = (
    <div className="seg ord-tabs">
      <button className={tab === 'list' ? 'on' : ''} onClick={() => pickTab('list')}>
        📋 주문 리스트
      </button>
      <button className={tab === 'pack' ? 'on' : ''} onClick={() => pickTab('pack')}>
        📦 관리부 패킹
      </button>
      <button className={tab === 'open' ? 'on' : ''} onClick={() => pickTab('open')}>
        🏪 오픈주문관리
      </button>
    </div>
  );
  return tab === 'pack' ? <OrdersPacking tabs={tabs} /> : tab === 'open' ? <OpenOrders tabs={tabs} /> : <OrdersList tabs={tabs} />;
}

/** 인보이스 체크할 때 번호 적기 (묶음이면 묶음 하나에 하나 · 묶음 주문 모두 체크)
 *  규칙대로 미리 채움: 업체 약자.매장 약자.주문일 (여러 날이면 주문일 = 첫날-마지막날) — 고쳐도 됨 */
function InvoiceNoModal({ o, orders, coCode, storeAbbr, storeSrc, onSave, onClose }: { o: Order; orders: Order[]; coCode?: string; storeAbbr?: string; storeSrc?: string; onSave: (v: string, coCode: string) => void; onClose: () => void }) {
  const [co, setCo] = useState(coCode ?? '');
  const [st, setSt] = useState(storeAbbr ?? '');
  const dates = orders.map((x) => x.orderDate ?? '').filter(Boolean);
  const rule = invoiceRule(co, st, dates);
  const [v, setV] = useState(invoiceOf(o) ?? rule);
  const [touched, setTouched] = useState(!!invoiceOf(o));
  const shown = touched ? v : rule;
  const n = orders.length;
  return (
    <Modal title="🧾 인보이스 번호" onClose={onClose}>
      <p className="muted small" style={{ marginTop: 0 }}>
        {o.bundle ? (
          <>
            묶음 <b>{o.bundle.name || '(이름 없음)'}</b> 에 저장해요 — 묶음 주문 {n}개가 모두 인보이스 체크돼요.
          </>
        ) : (
          <>
            <b>{o.name}</b> 에 저장해요.
          </>
        )}{' '}
        저장한 번호는 ⋯ › 🔍 ERP 내역 보기, 출고 관리 🏦 Bank Note 에서 불러와요.
      </p>
      <div className="inv-rule">
        <label>
          업체 약자
          <input className="cell-input" value={co} placeholder="없음" maxLength={6} onChange={(e) => setCo(e.target.value.toUpperCase())} />
        </label>
        <label>
          매장 약자
          <input className="cell-input" value={st} placeholder="없음" maxLength={6} onChange={(e) => setSt(e.target.value.toUpperCase())} />
        </label>
        <span className="muted small">
          주문일 {[...new Set(dates)].sort().join(', ') || '없음'}
          {new Set(dates).size > 1 && ' · 여러 날이라 첫날-마지막날'}
          {storeSrc && <> · 매장 약자: {storeSrc}</>}
        </span>
      </div>
      <input
        className="cell-input"
        autoFocus
        style={{ width: '100%', fontWeight: 600 }}
        value={shown}
        placeholder="인보이스 번호"
        onChange={(e) => {
          setTouched(true);
          setV(e.target.value);
        }}
        onKeyDown={(e) => e.key === 'Enter' && onSave(shown, co)}
      />
      {touched && rule && shown !== rule && (
        <button className="link small" onClick={() => setTouched(false)}>
          ↻ 규칙대로 ({rule})
        </button>
      )}
      <div className="btn-row" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
        <button onClick={() => onSave('', co)}>번호 없이 체크만</button>
        <button className="primary" onClick={() => onSave(shown, co)}>
          ✓ 저장 · 인보이스 체크
        </button>
      </div>
    </Modal>
  );
}

/** 패킹 완료일: 관리부 패킹에서 끝난 걸 본 날 (굵게 · 자동) — 원래 써 둔 예정일은 마우스를 올리면 */
function PackDone({ d, memo, inbound }: { d: string; memo?: string; inbound?: boolean }) {
  return (
    <b className="pack-done-d" title={inbound ? '패킹 후 입고 — 관리부 패킹 확인됨 (날짜는 써 둔 날 그대로)' : `관리부 패킹 완료 (자동 — 주문 관리 › 관리부 패킹)${memo ? `\n써 둔 예정: ${memo}` : ''}`}>
      {d.replace(/-/g, '.')}
    </b>
  );
}

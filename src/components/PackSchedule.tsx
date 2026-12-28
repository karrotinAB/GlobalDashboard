// 출고 관리 › 📊 패킹스케줄: 1~3조 주문을 '해외 주문 건 스케줄' 엑셀 모양으로 (보기 전용 · 박스 수 · 팔렛트 수량만 적음)
//   단계마다 옆으로 넘어감 (앞 단계 칸은 비움)
//     ① 주문 들어옴: 주문금액 · 예정 소요시간 · 패킹완료 예정일
//     ② 출고 승인: 패킹 완료 금액 · 박스 수 · 패킹 완료일 (관리부 패킹)
//     ③ 출고 완료 (직수출 = ON BOARD · 구매확인서 · 특판 = 관리부 출고일이 지남): 출고 완료 금액 · 박스 수 · 출고일자
//   같은 묶음은 같은 색 · 송금일자 = 출고 관리 실제 입금일 · 동부/서부 = 거래처 정보 REGION
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { deleteField, doc, writeBatch } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../firebase';
import { DATA_MODE, useSpaceData } from '../data/store';
import { physName, TEAMS } from '../lib/team';
import { packShownOf } from '../lib/packDone';
import { useStoreNames } from '../lib/storeNames';
import { useStoreNations, useStoreNicks, useStoreRegions } from '../lib/sales';
import { useAccess } from './AuthGate';
import { useIsMobile } from '../lib/useMobile';
import WeeklyReport from './WeeklyReport';
import { Modal } from './ui';
import { readPackXlsx, replaceArchive, usePackArchive, type Arch, type Raw } from '../lib/packArchive';
import { isDomesticExport, stepSkipped, type Company, type Order, type ShipInfo } from '../types';

type T = Order & { team: string; arch?: Arch }; // arch = 엑셀로 올린 옛날 줄 (주문 관리에는 없음)
const SYM: Record<string, string> = { USD: '$', JPY: '¥', CNY: 'CN¥', EUR: '€', GBP: '£', KRW: '₩' };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s: string, n: number) => {
  const d = new Date(`${s}T00:00:00`);
  d.setDate(d.getDate() + n);
  return iso(d);
};
/** start 다음 날부터 end 까지 평일 수 (영업일) */
const bizDays = (start: string, end: string) => {
  let n = 0;
  for (let d = addDays(start, 1); d <= end; d = addDays(d, 1)) {
    const w = new Date(`${d}T00:00:00`).getDay();
    if (w !== 0 && w !== 6) n++;
  }
  return n;
};
const toIso = (s?: string) => {
  const m = /(\d{4})[.\-/]\s*(\d{1,2})[.\-/]\s*(\d{1,2})/.exec(s ?? '');
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : undefined;
};
const md = (s?: string) => (s ? `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}` : '');
const money = (n: number | undefined, cur: string) => {
  if (n === undefined || n === null) return '';
  const d = cur === 'KRW' || cur === 'JPY' ? 0 : 2;
  return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
};
/** start 에서 영업일 n 일 뒤 */
const addBiz = (start: string, n: number) => {
  let d = start;
  for (let k = 0; k < n; ) {
    d = addDays(d, 1);
    const w = new Date(`${d}T00:00:00`).getDay();
    if (w !== 0 && w !== 6) k++;
  }
  return d;
};
/** 이 날 전에 들어온 주문은 다 출고된 것으로 봄 (예전 주문 정리) */
const OLD_BEFORE = '2026-10-01';
const BLANK = '(빈칸)';
/** 칸 글자 → 숫자 + 통화 기호 (긁은 칸 합계 · 엑셀 붙여넣기) */
const numOf = (t: string): { n: number; sym: string } | null => {
  const m = /^\s*([^\d\s.\-]*)\s*(-?[\d,]+(?:\.\d+)?)\s*$/.exec(t);
  if (!m || !/\d/.test(m[2])) return null;
  return { n: Number(m[2].replace(/,/g, '')), sym: m[1] };
};
/** #rrggbb 를 흰 바탕에 a 만큼 섞은 단색 (엑셀은 투명색을 못 받음) */
const blend = (hex: string, a: number) => {
  const h = hex.replace('#', '');
  if (!/^[0-9a-f]{6}$/i.test(h)) return '';
  const ch = (i: number) => Math.round(255 - (255 - parseInt(h.slice(i, i + 2), 16)) * a).toString(16).padStart(2, '0');
  return `#${ch(0)}${ch(2)}${ch(4)}`;
};
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export default function PackSchedule({ tabs, canEditInfo, onBundle }: { tabs?: ReactNode; canEditInfo: boolean; onBundle?: (team: string, o: Order) => void }) {
  const access = useAccess();
  const mobile = useIsMobile();
  const [report, setReport] = useState(() => {
    try {
      return sessionStorage.getItem('gd:pshReport') === '1';
    } catch {
      return false;
    }
  });
  const toggleReport = () => {
    const v = !report;
    setReport(v);
    try {
      sessionStorage.setItem('gd:pshReport', v ? '1' : '');
    } catch {
      /* 무시 */
    }
  };
  const [mMore, setMMore] = useState(60);
  const t1 = useSpaceData('1', ['orders', 'companies']);
  const t2 = useSpaceData('2', ['orders', 'companies']);
  const t3 = useSpaceData('3', ['orders', 'companies']);
  const spaces = { '1': t1, '2': t2, '3': t3 } as const;
  const [patched, setPatched] = useState<Record<string, T>>({});
  const live = useMemo(
    () => TEAMS.flatMap((t) => ((spaces[t].data.orders as Order[] | undefined) ?? []).map((o) => patched[`${t}|${o.id}`] ?? ({ ...o, team: t } as T))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t1.data.orders, t2.data.orders, t3.data.orders, patched],
  );
  // 엑셀로 올린 옛날 줄 — 매장코드 앞 4자리로 지금 등록된 업체 · 조를 찾아요
  const [arch, saveArch] = usePackArchive();
  const coByPrefix = useMemo(() => {
    const m = new Map<string, { co: Company; team: string }>();
    for (const t of TEAMS) for (const c of (spaces[t].data.companies as Company[] | undefined) ?? []) for (const p of c.storeCodes ?? []) if (!m.has(p)) m.set(p, { co: c, team: t });
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t1.data.companies, t2.data.companies, t3.data.companies]);
  const orders = useMemo(() => {
    const old = arch.map((a) => {
      const hit = coByPrefix.get(a.code.slice(0, 4));
      return {
        id: `arch-${a.i}`,
        team: hit?.team ?? '',
        companyId: hit?.co.id,
        name: a.name ?? '',
        storeCode: a.code,
        orderDate: a.od,
        realOrder: true,
        amountForeign: a.f,
        amountKRW: a.k,
        amountSource: 'manual',
        boxCount: a.box,
        schedNote: a.note,
        palletQty: a.pal,
        shipDate: a.out,
        shipped: !!a.out,
        ship: { onBoard: !!a.out, onBoardDate: a.out, fxDate: a.fx },
        arch: a,
      } as unknown as T;
    });
    return [...live, ...old];
  }, [live, arch, coByPrefix]);
  const companies = useMemo(() => {
    const seen = new Set<string>();
    return TEAMS.flatMap((t) => ((spaces[t].data.companies as Company[] | undefined) ?? []).filter((c) => !seen.has(c.id) && seen.add(c.id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t1.data.companies, t2.data.companies, t3.data.companies]);
  const coById = useMemo(() => new Map(companies.map((c) => [c.id, c])), [companies]);
  const codes = useMemo(() => [...new Set(orders.map((o) => (o.storeCode ?? '').trim()).filter(Boolean))], [orders]);
  const names = useStoreNames(codes, true);
  const prefixes = useMemo(() => [...new Set(codes.map((c) => c.slice(0, 4)).filter((c) => /^\d{4}$/.test(c)))].sort(), [codes]);
  const regions = useStoreRegions(prefixes);
  const nations = useStoreNations(prefixes);
  const [nicks] = useStoreNicks(prefixes);
  // 동부/서부(REGION)가 아직 없는 보관본은 서버가 거래처 정보를 한 번 다시 불러옴 (7일 보관)
  const prefSig = prefixes.join(',');
  useEffect(() => {
    if (DATA_MODE === 'local' || !prefSig) return;
    const list = prefSig.split(',');
    for (let i = 0; i < list.length; i += 30) void httpsCallable(functions, 'storeBranches', { timeout: 300000 })({ codes: list.slice(i, i + 30) }).catch(() => {});
  }, [prefSig]);

  const [range, setRange] = useState<'1' | '2' | '3' | 'all'>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [teamF, setTeamF] = useState('');
  const [q, setQ] = useState('');
  const today = iso(new Date());
  const weekEnd = addDays(today, (7 - new Date(`${today}T00:00:00`).getDay()) % 7); // 이번 주 일요일

  const base = useMemo(() => {
    return orders
      .filter((o) => o.orderDate && !o.closed && (o.realOrder || o.erp || o.outStatus))
      .map((o) => {
        const co = coById.get(o.companyId ?? '');
        const cur = (/^[A-Z]{3}$/i.test(o.fxCode ?? '') ? o.fxCode! : co?.exportCurrency || 'USD').toUpperCase(); // CURR_CODE 가 '02' 같은 ERP 코드일 때가 있음
        const ship = (o.bundle ? o.bundle.ship : o.ship) ?? {};
        const shipDate = (o.bundle?.shipDate || o.shipDate || '').slice(0, 10);
        const domestic = isDomesticExport(co?.exportForm);
        const plannedOut = domestic ? shipDate || undefined : (ship.onBoardDate || ship.etd || '').slice(0, 10) || undefined; // 직수출: 적어 둔 ON BOARD 날짜 · 없으면 ETD
        // 직수출 출항: ON BOARD 체크했거나, 적어 둔 ON BOARD 날짜가 이번 주(월~일) 안이거나 지났으면 (다음 주부터는 예정)
        const onBoarded = !!ship.onBoard || (!!ship.onBoardDate && ship.onBoardDate.slice(0, 10) <= weekEnd);
        const outDay = domestic ? (o.shipped ? shipDate || undefined : undefined) : onBoarded ? ship.onBoardDate || ship.etd : undefined;
        const outDone = o.arch || (o.orderDate ?? '').slice(0, 10) < OLD_BEFORE ? true : domestic ? !!o.shipped : onBoarded;
        const stage = outDone ? 3 : o.outStatus === 'approved' || stepSkipped(o, 'erp') ? 2 : 1; // ERP 등록 불필요(✕) 주문은 출고 승인 없이 바로 패킹 단계로
        const start = (o.acceptDate || o.orderDate || '').slice(0, 10);
        const packDone = packShownOf(o);
        const plan = packDone ?? toIso(o.packing) ?? addDays(start, 14);
        return { o, co, cur, domestic, plannedOut, stage, start, plan, packDone, outDay, fxDate: ship.fxDate, region: o.arch?.reg || regions[o.storeCode ?? ''] || '' };
      });
  }, [orders, coById, regions, today, weekEnd]);
  const rows = useMemo(() => {
    const out = base
      .filter((r) => (range === 'all' ? true : r.stage === Number(range)))
      .filter((r) => (!from || (r.o.orderDate ?? '').slice(0, 10) >= from) && (!to || (r.o.orderDate ?? '').slice(0, 10) <= to))
      .filter((r) => !teamF || r.o.team === teamF)
      .filter((r) => {
        const s = q.trim().toLowerCase();
        if (!s) return true;
        // 주문번호(ERP 수출번호) · 인보이스 번호로도 — 이미 받아 둔 주문 정보라 따로 불러오지 않음
        const sn = s.replace(/[\s-]/g, '');
        if (sn.length >= 3 && [r.o.expNo, r.o.invoiceNo, r.o.bundle?.invoiceNo].some((x) => (x ?? '').toLowerCase().replace(/[\s-]/g, '').includes(sn))) return true;
        return [r.o.name, r.o.note, r.o.storeCode, names[r.o.storeCode ?? ''], r.co?.name, r.o.bundle?.name].some((x) => (x ?? '').toLowerCase().includes(s));
      });
    // 주문 넣은 순서 (주문일 → 등록일 → 수출번호) · 최신이 맨 아래
    out.sort((a, b) => (a.o.orderDate ?? '').localeCompare(b.o.orderDate ?? '') || (a.o.createdAt ?? '').localeCompare(b.o.createdAt ?? '') || (a.o.expNo ?? a.o.id).localeCompare(b.o.expNo ?? b.o.id));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, names, range, from, to, teamF, q]);

  type Patch = Record<string, unknown>;
  /** 여러 주문을 한 번에 저장 (묶음이면 묶음 주문 모두) — undefined · '' 는 지움 */
  const saveMany = async (all: { o: T; patch: Patch }[]) => {
    // 옛날 줄은 옛날 줄 저장소로 (칸 이름을 짧은 이름으로)
    for (const { o, patch } of all.filter((x) => x.o.arch)) {
      const a: Partial<Arch> = {};
      for (const [k, v] of Object.entries(patch)) {
        if (k === 'orderDate') a.od = (v as string) || o.arch!.od;
        else if (k === 'storeCode') a.code = (v as string) || o.arch!.code;
        else if (k === 'amountForeign') a.f = v as number;
        else if (k === 'amountKRW') a.k = v as number;
        else if (k === 'boxCount') a.box = v as number;
        else if (k === 'schedNote') a.note = v as string;
        else if (k === 'palletQty') a.pal = v as number;
        else if (k === 'shipDate') a.out = v as string;
        else if (k === 'ship') {
          const sh = (v ?? {}) as ShipInfo;
          a.out = sh.onBoardDate;
          a.fx = sh.fxDate;
        }
      }
      saveArch(o.arch!, a);
    }
    const items = all.filter((x) => !x.o.arch);
    if (!items.length) return;
    const clean = (v: unknown) => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
    setPatched((p) => {
      const n = { ...p };
      for (const { o, patch } of items) {
        const cur = n[`${o.team}|${o.id}`] ?? o;
        const next = { ...cur } as Record<string, unknown>;
        for (const [k, v] of Object.entries(patch)) if (v === undefined || v === '') delete next[k];
        else next[k] = clean(v);
        n[`${o.team}|${o.id}`] = next as unknown as T;
      }
      return n;
    });
    if (DATA_MODE === 'local') {
      for (const t of new Set(items.map((x) => x.o.team))) {
        const key = t === '2' ? 'global-dashboard:v3' : `global-dashboard:v3:t${t}`;
        const all = JSON.parse(localStorage.getItem(key) ?? '{}');
        all.orders = (all.orders ?? []).map((x: Order) => {
          const it = items.find((i) => i.o.team === t && i.o.id === x.id);
          if (!it) return x;
          const next = { ...x } as Record<string, unknown>;
          for (const [k, v] of Object.entries(it.patch)) if (v === undefined || v === '') delete next[k];
          else next[k] = clean(v);
          return next;
        });
        localStorage.setItem(key, JSON.stringify(all));
      }
      return;
    }
    // 한 번에 400개씩 (Firestore 한 묶음 한도 500)
    for (let i = 0; i < items.length; i += 400) {
      const b = writeBatch(db);
      for (const { o, patch } of items.slice(i, i + 400)) {
        const upd: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(patch)) upd[k] = v === undefined || v === '' ? deleteField() : clean(v);
        b.update(doc(db, physName('orders', o.team), o.id), upd as Record<string, never>);
      }
      const ok = await b.commit().then(
        () => true,
        (e) => (alert(`못 저장했어요: ${(e as Error).message} (서버 규칙을 새로 올렸는지 확인 — deploy.bat)`), false),
      );
      if (!ok) return;
    }
  };
  const save = (o: T, patch: Patch) => saveMany([{ o, patch }]);
  /** 같은 묶음 주문들 (묶음이 아니면 자기만) */
  const mates = (o: T) => (o.bundle ? orders.filter((x) => x.team === o.team && x.bundle?.id === o.bundle!.id) : [o]);
  /** 출고 정보(ON BOARD · 실제 입금일 …): 묶음이면 묶음 ship 에, 아니면 주문 ship 에 — 출고 관리와 같이 바뀜 */
  const saveShip = (o: T, f: (s: ShipInfo) => ShipInfo) =>
    saveMany(mates(o).map((x) => (x.bundle ? { o: x, patch: { bundle: { ...x.bundle, ship: f(x.bundle.ship ?? {}) } } } : { o: x, patch: { ship: f(x.ship ?? {}) } })));
  /** 관리부 출고일: 묶음이면 묶음 출고일 · 오늘까지면 출고 완료 표시도 */
  const saveShipDate = (o: T, d?: string) =>
    saveMany(
      mates(o).map((x) => ({
        o: x,
        patch: { ...(x.bundle ? { bundle: { ...x.bundle, shipDate: d || undefined } } : { shipDate: d }), ...(d && d <= today ? { shipped: true } : {}) },
      })),
    );
  const saveAmt = (o: T, k: 'amountForeign' | 'amountKRW', v?: number) => save(o, { [k]: v, amountSource: 'manual' });
  /** 아직 출고 칸 전: 직수출인데 관리부 출고는 됐으면 '12/21 출고 · 출항 대기' · 아니면 '12/27 예정' (ETD · 관리부 출고 예정일) */
  const outWait = (r: { o: T; domestic: boolean; plannedOut?: string }) => {
    const sd = (r.o.bundle?.shipDate || r.o.shipDate || '').slice(0, 10);
    if (!r.domestic && sd && r.o.shipped) return `${md(sd)} 출고 · 출항 대기`;
    return r.plannedOut ? `${md(r.plannedOut)} 예정` : '';
  };
  // ↗ 그 주문으로: 무역사무 = 주문 묶기 · 관리자 = 어느 조든 (그 조로 바꿔서) · 조원 = 내 조 주문만
  const admin = access.role === 'admin' || DATA_MODE === 'local'; // '일반 유저로 보기' 중이면 조원 화면 그대로 (못 고침)
  const canGo = (o: T) => !o.arch && (!!onBundle || admin || o.team === access.viewTeam);
  const goTo = (o: T) => {
    if (onBundle) return onBundle(o.team, o);
    const href = `/orders?c=${o.companyId ?? ''}&o=${o.id}`;
    if (o.team === access.viewTeam) {
      window.location.hash = href;
      return;
    }
    if (!admin) return;
    try {
      localStorage.setItem('gd:viewTeam', o.team);
      localStorage.removeItem('gd:viewTeam:label');
    } catch {
      /* 무시 */
    }
    window.location.hash = href;
    window.location.reload();
  };
  const goLabel = onBundle ? '주문 묶기에서 보기' : '주문 관리에서 보기';
  const hint = canEditInfo ? undefined : '주문 관리에서 수정해 주세요 — 매장명 옆 ↗ 를 누르면 그 주문으로 가요';
  const loading = [t1, t2, t3].some((s) => !s.ready);

  type R = (typeof rows)[number];
  type Col = { key: string; label: string; gl?: string; g?: 1 | 2 | 3; bl?: boolean; cls?: string; text: (r: R) => string; cell?: (r: R) => ReactNode; edit?: (r: R) => ReactNode };
  const manual1 = (r: R) => r.o.amountSource === 'manual';
  /** 주문 관리에서 이름을 바꾼 주문이면 그 이름 (자동으로 붙은 이름 그대로면 '') — 비고에 기본으로 보임 */
  // 손으로 바꾼 주문 이름만 (ERP 번호 · 새 주문 · 매장명/약자처럼 사이트가 자동으로 붙인 이름은 뺌)
  const renamed = (o: T) => {
    const n = (o.name ?? '').trim();
    if (!n || n === '새 주문' || /^ERP\s/.test(n)) return '';
    const auto = [o.autoName, o.autoNamed, names[o.storeCode ?? '']].map((x) => (x ?? '').trim()).filter(Boolean);
    return auto.includes(n) ? '' : n;
  };
  /** 비고 자동: 묶음 이름 · 바꾼 주문 이름 */
  const noteAuto = (o: T) => o.arch ? '' : [o.bundle?.name?.trim(), renamed(o)].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' · ');
  // 원화 업체(구매확인서 등)도 ERP 외화 금액은 USD 로 옴 → $ 로
  const fg = (r: R, n?: number) => (n === undefined || n === null ? '' : r.cur === 'KRW' ? `$ ${money(n, 'USD')}` : `${SYM[r.cur] ?? r.cur} ${money(n, r.cur)}`);
  const kr = (n?: number) => (n === undefined || n === null ? '' : `₩ ${money(n, 'KRW')}`);
  const cols: Col[] = [
    { key: 'y', label: '연도', text: (r) => (r.o.orderDate ?? '').slice(0, 4) },
    { key: 'code', label: '매장코드', cls: 'mono', text: (r) => r.o.storeCode ?? '', edit: (r) => <TextIn v={r.o.storeCode} onSave={(v) => void save(r.o, { storeCode: v })} /> },
    {
      key: 'name',
      label: '매장명',
      cls: 'psh-name',
      text: (r) => names[r.o.storeCode ?? ''] || '',
      cell: (r) => (
        <span className="psh-name-in" title={hint}>
          {names[r.o.storeCode ?? ''] ? <span>{names[r.o.storeCode ?? '']}</span> : <span className="muted" title="매장코드가 없는 주문 — 주문 이름">{r.o.name || '(이름 없음)'}</span>}
          {r.o.arch ? null : canGo(r.o) ? (
            <button type="button" className="psh-go" title={`${goLabel} (${r.o.team}조)`} onClick={() => goTo(r.o)}>
              ↗
            </button>
          ) : (
            <span className="psh-go off" title={`${r.o.team}조 주문이라 열 수 없어요`}>
              {r.o.team}조
            </span>
          )}
        </span>
      ),
    },
    { key: 'od', label: '주문일', cls: 'c', text: (r) => md(r.o.orderDate), edit: (r) => <DateIn v={r.o.orderDate} onSave={(v) => v && void save(r.o, { orderDate: v })} /> },
    { key: 'f1', label: '외화', gl: '주문금액', g: 1, bl: true, cls: 'r', text: (r) => (r.stage === 1 ? fg(r, manual1(r) ? r.o.amountForeign : r.o.planForeign ?? r.o.amountForeign) : ''), edit: (r) => (r.stage === 1 ? <NumIn v={manual1(r) ? r.o.amountForeign : r.o.planForeign ?? r.o.amountForeign} onSave={(v) => void saveAmt(r.o, 'amountForeign', v)} /> : null) },
    { key: 'k1', label: '원화', gl: '주문금액', g: 1, cls: 'r', text: (r) => (r.stage === 1 ? kr(manual1(r) ? r.o.amountKRW : r.o.planKRW ?? r.o.amountKRW) : ''), edit: (r) => (r.stage === 1 ? <NumIn v={manual1(r) ? r.o.amountKRW : r.o.planKRW ?? r.o.amountKRW} onSave={(v) => void saveAmt(r.o, 'amountKRW', v)} /> : null) },
    { key: 'lead', label: '예정 소요시간', g: 1, cls: 'c', text: (r) => (r.stage === 1 ? `${bizDays(r.start, r.plan)}일` : ''), edit: (r) => (r.stage === 1 ? <NumIn v={bizDays(r.start, r.plan)} onSave={(v) => v !== undefined && void save(r.o, { packing: addBiz(r.start, v) })} /> : null) },
    { key: 'plan', label: '패킹완료 예정일', g: 1, cls: 'c', text: (r) => (r.stage === 1 ? md(r.plan) : ''), edit: (r) => (r.stage === 1 ? <DateIn v={r.plan} onSave={(v) => void save(r.o, { packing: v })} /> : null) },
    { key: 'f2', label: '외화', gl: '패킹 완료 금액', g: 2, bl: true, cls: 'r', text: (r) => (r.stage === 2 ? fg(r, r.o.amountForeign) : ''), edit: (r) => (r.stage === 2 ? <NumIn v={r.o.amountForeign} onSave={(v) => void saveAmt(r.o, 'amountForeign', v)} /> : null) },
    { key: 'k2', label: '원화', gl: '패킹 완료 금액', g: 2, cls: 'r', text: (r) => (r.stage === 2 ? kr(r.o.amountKRW) : ''), edit: (r) => (r.stage === 2 ? <NumIn v={r.o.amountKRW} onSave={(v) => void saveAmt(r.o, 'amountKRW', v)} /> : null) },
    { key: 'b2', label: '박스 수', g: 2, cls: 'psh-in', text: (r) => (r.stage === 2 && r.o.boxCount != null ? String(r.o.boxCount) : ''), cell: (r) => (r.stage === 2 ? <NumIn v={r.o.boxCount} onSave={(v) => void save(r.o, { boxCount: v })} /> : null) },
    { key: 'pd', label: '패킹 완료일', g: 2, cls: 'c', text: (r) => (r.stage === 2 ? md(r.packDone) : ''), edit: (r) => (r.stage < 3 ? <DateIn v={r.packDone} onSave={(v) => void save(r.o, v ? { packListDone: true, packDoneOn: v } : { packDoneOn: undefined })} /> : null) },
    { key: 'note', label: '비고', cls: 'psh-in psh-note', text: (r) => r.o.schedNote || noteAuto(r.o), cell: (r) => <TextIn v={r.o.schedNote} fallback={noteAuto(r.o)} onSave={(v) => void save(r.o, { schedNote: v })} /> },
    { key: 'f3', label: '외화', gl: '출고 완료 금액', g: 3, bl: true, cls: 'r', text: (r) => (r.stage === 3 ? fg(r, r.o.amountForeign) : ''), edit: (r) => (r.stage === 3 ? <NumIn v={r.o.amountForeign} onSave={(v) => void saveAmt(r.o, 'amountForeign', v)} /> : null) },
    { key: 'k3', label: '원화', gl: '출고 완료 금액', g: 3, cls: 'r', text: (r) => (r.stage === 3 ? kr(r.o.amountKRW) : ''), edit: (r) => (r.stage === 3 ? <NumIn v={r.o.amountKRW} onSave={(v) => void saveAmt(r.o, 'amountKRW', v)} /> : null) },
    { key: 'b3', label: '박스 수', g: 3, cls: 'psh-in', text: (r) => (r.stage === 3 && r.o.boxCount != null ? String(r.o.boxCount) : ''), cell: (r) => (r.stage === 3 ? <NumIn v={r.o.boxCount} onSave={(v) => void save(r.o, { boxCount: v })} /> : null) },
    {
      key: 'out',
      label: '출고일자',
      g: 3,
      cls: 'c',
      text: (r) => (r.stage === 3 ? md(r.outDay) : outWait(r)),
      // 관리자: 출고일자를 넣으면 출고 칸으로 넘어감 — 직수출 = ON BOARD 날짜 · 구매확인서/특판 = 관리부 출고일 (출고 관리 · 주문 관리와 같이 바뀜)
      edit: (r) => (
        <DateIn
          v={r.stage === 3 ? r.outDay : undefined}
          ph={r.stage < 3 ? outWait(r) || undefined : undefined}
          onSave={(v) => void (r.domestic ? saveShipDate(r.o, v) : saveShip(r.o, (s) => ({ ...s, onBoard: !!v, onBoardDate: v || undefined })))}
        />
      ),
    },
    { key: 'fx', label: '송금일자', bl: true, cls: 'c', text: (r) => md(r.fxDate), edit: (r) => <DateIn v={r.fxDate} onSave={(v) => void saveShip(r.o, (s) => ({ ...s, fxDate: v || undefined }))} /> },
    { key: 'reg', label: '동부/서부', cls: 'c', text: (r) => r.region },
    { key: 'pal', label: '팔렛트 수량', cls: 'psh-in', text: (r) => (r.o.palletQty != null ? String(r.o.palletQty) : ''), cell: (r) => <NumIn v={r.o.palletQty} onSave={(v) => void save(r.o, { palletQty: v })} /> },
  ];

  // 열마다 거르기 (엑셀처럼 값 고르기) — 빼 둔 값 목록
  const [hide, setHide] = useState<Record<string, string[]>>({});
  const [pop, setPop] = useState<{ key: string; x: number; y: number } | null>(null);
  // 묶음(색) 거르기도 같은 방식 — 값 = 묶음 이름 (조 · 색으로 구분)
  const NOB = '(묶음 없음)';
  const bundleOf = (r: R) => (r.o.bundle ? `${r.o.bundle.name || '묶음'} · ${r.o.team}조` : NOB);
  const bundleColor = useMemo(() => {
    const m: Record<string, string> = {};
    rows.forEach((r) => r.o.bundle && (m[bundleOf(r)] = r.o.bundle.color || '#999'));
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);
  const shown = rows.filter((r) => cols.every((c) => !hide[c.key]?.length || !hide[c.key].includes(c.text(r) || BLANK)) && !(hide.__bundle ?? []).includes(bundleOf(r)));
  // 주문 · 패킹 · 출고로 거르면 그 단계 금액 합계 (보이는 줄만)
  const stageSum = (() => {
    if (range === 'all') return null;
    let krw = 0;
    const fx = new Map<string, number>();
    for (const r of shown) {
      const pre = r.stage === 1 && !manual1(r);
      const f = pre ? r.o.planForeign ?? r.o.amountForeign : r.o.amountForeign;
      const k = pre ? r.o.planKRW ?? r.o.amountKRW : r.o.amountKRW;
      krw += k ?? 0;
      const c = r.cur === 'KRW' ? 'USD' : r.cur; // 원화 거래처 외화 = USD
      if (f) fx.set(c, (fx.get(c) ?? 0) + f);
    }
    return { krw, fx: [...fx.entries()] };
  })();
  const anyHide = Object.values(hide).some((v) => v.length);

  // 표는 자기 스크롤(작은 막대)로 굴러감 · 제목줄은 표 맨 위에 그냥 고정 (CSS sticky — 움직이는 효과 없음)
  //   표 높이 = 페이지를 끝까지 내렸을 때 표 위끝이 검색 줄 바로 밑에 오게 → 큰 페이지 막대를 어떻게 움직여도 제목줄이 화면 밖으로 안 나감
  //   처음 열면 · 거르기를 바꾸면 최신(맨 아래)이 보이게
  const wrap = useRef<HTMLDivElement>(null);
  const [wrapH, setWrapH] = useState<number | null>(null);
  // 표 높이 직접 조절 (사람마다 보고 싶은 크기가 달라서 · 이 브라우저에 기억)
  const [extraH, setExtraH0] = useState(() => {
    try {
      return Number(localStorage.getItem('gd:pshExtraH')) || 0;
    } catch {
      return 0;
    }
  });
  const setExtraH = (v: number) => {
    const n = Math.max(-400, Math.min(1600, v));
    setExtraH0(n);
    try {
      localStorage.setItem('gd:pshExtraH', String(n));
    } catch {
      /* 무시 */
    }
  };
  // 표 크기 (글자 · 칸 전체를 줄이고 키우기) · 열 너비 — 사람마다 이 브라우저에 기억
  const [zoom, setZoom0] = useState(() => {
    try {
      const z = Number(localStorage.getItem('gd:pshZoom'));
      return z >= 0.5 && z <= 1.6 ? z : 1;
    } catch {
      return 1;
    }
  });
  const setZoom = (z: number) => {
    const n = Math.round(Math.max(0.6, Math.min(1.5, z)) * 10) / 10;
    setZoom0(n);
    try {
      localStorage.setItem('gd:pshZoom', String(n));
    } catch {
      /* 무시 */
    }
  };
  const [colW, setColW0] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem('gd:pshColW') || '{}');
    } catch {
      return {};
    }
  });
  const setColW = (fn: (w: Record<string, number>) => Record<string, number>, keep = false) =>
    setColW0((w) => {
      const n = fn(w);
      if (keep) {
        try {
          localStorage.setItem('gd:pshColW', JSON.stringify(n));
        } catch {
          /* 무시 */
        }
      }
      return n;
    });
  /** 제목칸 오른쪽 끝을 끌어서 열 너비 바꾸기 (두 번 누르면 원래대로) */
  const startResize = (key: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const th = (e.currentTarget as HTMLElement).closest('th') as HTMLElement;
    const x0 = e.clientX;
    const w0 = th.getBoundingClientRect().width / zoom;
    const move = (ev: MouseEvent) => setColW((w) => ({ ...w, [key]: Math.max(36, Math.round(w0 + (ev.clientX - x0) / zoom)) }));
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      document.body.style.cursor = '';
      setColW((w) => w, true);
    };
    document.body.style.cursor = 'col-resize';
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };
  // 표 크기: 설명 줄 오른쪽 — 자리가 있으면 표 오른쪽 끝에 맞춰서, 없으면 설명 줄 끝
  const [zoomOut, setZoomOut] = useState(false);
  useLayoutEffect(() => {
    if (mobile) return;
    const fit = () => {
      const row = document.querySelector('.psh-help-row') as HTMLElement | null;
      if (!row) return;
      setZoomOut(window.innerWidth - row.getBoundingClientRect().right >= 260);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  });
  const resetCol = (key: string) => setColW((w) => {
    const n = { ...w };
    delete n[key];
    return n;
  }, true);
  // 가장 크게: 위 메뉴 밑 ~ 화면 바닥 (그보다 크면 화면 밖으로 나가서 안 보임) · 기본보다 크면 거르기 줄은 같이 올라가게 (고정 풂)
  const [maxH, setMaxH] = useState(2000);
  // 표가 화면을 더 쓸 수 있게: 패킹스케줄 보는 동안 바닥글 · 페이지 아래 여백 숨김
  useEffect(() => {
    if (mobile) return;
    document.documentElement.classList.add('psh-on');
    return () => document.documentElement.classList.remove('psh-on');
  }, [mobile]);
  const tableH = wrapH ? Math.max(220, Math.min(maxH, wrapH + extraH)) : null;
  const tall = !!wrapH && !!tableH && tableH > wrapH;
  const bump = (d: number) => {
    if (!wrapH) return;
    const cur = Math.max(220, Math.min(maxH, wrapH + extraH));
    setExtraH(Math.max(220, Math.min(maxH, cur + d)) - wrapH);
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo({ top: document.documentElement.scrollHeight }))); // 표가 다 보이게 끝까지
  };
  useEffect(() => {
    if (mobile) return;
    const fit = () => {
      const w = wrap.current;
      const bar = document.querySelector('.psh-bar') as HTMLElement | null;
      if (!w || !bar) return;
      const st = parseFloat(getComputedStyle(bar).top);
      const stuck = (Number.isFinite(st) ? st : 56) + bar.offsetHeight + 8;
      // 표 밑에 오는 것 (페이지 아래 여백 + 바닥글) — 화면보다 내용이 짧을 때 늘어나는 빈칸은 빼고 재야 표 높이가 안 흔들림
      const page = w.closest('.page') as HTMLElement | null;
      const foot = document.querySelector('.site-footer') as HTMLElement | null;
      const fs = foot ? getComputedStyle(foot) : null;
      const below = (page ? page.getBoundingClientRect().bottom - w.getBoundingClientRect().bottom : 0) + (foot && foot.offsetHeight ? foot.offsetHeight + parseFloat(fs!.marginBottom || '0') + 48 : 0);
      const h = Math.max(260, Math.round(window.innerHeight - stuck - Math.max(0, below)));
      setWrapH((old) => (old === h ? old : h));
      setMaxH(Math.max(h, Math.round(window.innerHeight - (Number.isFinite(st) ? st : 56) - 8 - Math.max(0, below))));
    };
    fit();
    const id = window.setTimeout(fit, 300);
    window.addEventListener('resize', fit);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('resize', fit);
    };
  }, [mobile, loading, wrapH, report]);
  // 줄이 많으면 화면이 느려져서 최신 줄부터 조금씩만 그림 → 위로 올리면 지난 줄을 더 그림
  const STEP = 150;
  const [lim, setLim] = useState(STEP);
  const start = Math.max(0, shown.length - lim);
  const keepFrom = useRef<number | null>(null); // 지난 줄을 더 그리기 전 표 높이 (보던 자리 그대로)
  const more = () => {
    const w = wrap.current;
    if (!w || start === 0) return;
    keepFrom.current = w.scrollHeight - w.scrollTop;
    setLim((l) => l + STEP * 2);
  };
  useLayoutEffect(() => {
    const w = wrap.current;
    if (w && keepFrom.current !== null) w.scrollTop = w.scrollHeight - keepFrom.current;
    keepFrom.current = null;
  }, [lim]);
  useLayoutEffect(() => {
    setLim(STEP);
    const w = wrap.current;
    if (w) w.scrollTop = w.scrollHeight;
  }, [shown.length, range, from, to, teamF, loading, report]); // 주간보고 mode 에서 돌아와도 최신(맨 아래)
  // 처음 열 때 페이지도 끝까지 내려서 표가 화면을 채우게 (최신 줄이 바로 보임)
  const pageDown = useRef(false);
  useEffect(() => {
    if (report) pageDown.current = false; // 주간보고 mode → 표로 돌아오면 다시 끝까지
    if (report || mobile || loading || !wrapH || pageDown.current) return;
    pageDown.current = true;
    window.scrollTo({ top: document.documentElement.scrollHeight });
  }, [mobile, loading, wrapH, report]);

  // 칸 긁기 (엑셀처럼): 끌어서 고르면 합계 · Ctrl+C 로 색 · 숫자 그대로 엑셀에 붙여넣기
  type Rect = { r0: number; c0: number; r1: number; c1: number };
  const [sel, setSel0] = useState<Rect | null>(null);
  const [extra, setExtra] = useState<Rect[]>([]); // Ctrl 누르고 더 고른 칸들 (떨어져 있어도 같이)
  const setSel = (v: Rect | null) => {
    setSel0(v);
    if (!v) setExtra([]);
  };
  const dragging = useRef(false);
  useEffect(() => {
    setSel0(null);
    setExtra([]);
  }, [shown.length, range, teamF]);
  useEffect(() => {
    const up = () => (dragging.current = false);
    document.addEventListener('mouseup', up);
    return () => document.removeEventListener('mouseup', up);
  }, []);
  const boxes = [...extra, ...(sel ? [sel] : [])].map((x) => ({ ra: Math.min(x.r0, x.r1), rb: Math.max(x.r0, x.r1), ca: Math.min(x.c0, x.c1), cb: Math.max(x.c0, x.c1) }));
  const box = boxes.length ? boxes[boxes.length - 1] : null;
  const inSel = (ri: number, ci: number) => boxes.some((b) => ri >= b.ra && ri <= b.rb && ci >= b.ca && ci <= b.cb);
  /** 엑셀처럼: 고른 덩어리의 바깥쪽에만 굵은 테두리 (안쪽 칸 사이는 테두리 없음) */
  const selEdge = (ri: number, ci: number, base?: React.CSSProperties): React.CSSProperties | undefined => {
    if (!inSel(ri, ci)) return base;
    const c = '#8f2d3c';
    const sh = [
      !inSel(ri - 1, ci) && `inset 0 2px 0 ${c}`,
      !inSel(ri + 1, ci) && `inset 0 -2px 0 ${c}`,
      !inSel(ri, ci - 1) && `inset 2px 0 0 ${c}`,
      !inSel(ri, ci + 1) && `inset -2px 0 0 ${c}`,
    ].filter(Boolean);
    return { ...base, boxShadow: sh.length ? sh.join(', ') : 'none' };
  };
  const rowBg = (r: R) => (r.o.bundle?.color ? blend(r.o.bundle.color, 0.18) : r.o.arch?.color ? blend(r.o.arch.color, 0.45) : '');
  // 고른 칸들: 여러 덩어리면 줄 · 열을 합쳐서 (안 고른 칸은 빈칸 · 합계에서 빠짐)
  const selCells = () => {
    if (!boxes.length) return [];
    const rs = [...new Set(boxes.flatMap((b) => Array.from({ length: b.rb - b.ra + 1 }, (_, i) => b.ra + i)))].filter((ri) => ri < shown.length).sort((a, b) => a - b);
    const cs = [...new Set(boxes.flatMap((b) => Array.from({ length: b.cb - b.ca + 1 }, (_, i) => b.ca + i)))].sort((a, b) => a - b);
    return rs.map((ri) => cs.map((ci) => ({ r: shown[ri], c: cols[ci], t: inSel(ri, ci) ? cols[ci].text(shown[ri]) : '', off: !inSel(ri, ci) })));
  };
  const sums = (() => {
    if (!box) return null;
    const by = new Map<string, number>();
    let cells = 0;
    let nums = 0;
    for (const line of selCells())
      for (const x of line) {
        if (x.off) continue;
        cells++;
        const v = numOf(x.t);
        if (!v || ['y', 'code'].includes(x.c.key)) continue;
        nums++;
        // 박스 수 · 팔렛트는 따로, 금액은 통화별로
        const k = x.c.key === 'b2' || x.c.key === 'b3' ? '박스 수' : x.c.key === 'pal' ? '팔렛트' : `합계${v.sym ? ` ${v.sym}` : ''}`;
        by.set(k, (by.get(k) ?? 0) + v.n);
      }
    return { cells, nums, by: [...by.entries()] };
  })();
  const copySel = (e?: ClipboardEvent) => {
    const lines = selCells();
    if (!lines.length) return false;
    const tsv = lines.map((l) => l.map((x) => (numOf(x.t) && !['y', 'code'].includes(x.c.key) ? String(numOf(x.t)!.n) : x.t)).join('\t')).join('\r\n');
    const html =
      '<html><head><meta charset="utf-8"></head><body><table style="border-collapse:collapse">' +
      lines
        .map((l) => {
          const bg = rowBg(l[0].r);
          return (
            '<tr>' +
            l
              .map((x) => {
                const v = ['y', 'code'].includes(x.c.key) ? null : numOf(x.t);
                const st = [bg ? `background:${bg}` : '', 'border:.5pt solid #d9d0cd', 'font-size:10pt'];
                if (v) {
                  const d = /\.\d/.test(x.t) ? '0.00' : '0';
                  const fmt = `${v.sym ? `\\0022${v.sym}\\0022\\ ` : ''}\\#\\,\\#\\#${d === '0' ? '0' : '0\\.00'}`; // \0022 = 따옴표 (style 안에서 안 깨지게)
                  st.push(`mso-number-format:'${fmt}'`, 'text-align:right');
                  return `<td style="${st.join(';')}" x:num="${v.n}">${v.n}</td>`;
                }
                if (['y', 'code'].includes(x.c.key)) st.push("mso-number-format:'\\@'");
                return `<td style="${st.join(';')}">${esc(x.t)}</td>`;
              })
              .join('') +
            '</tr>'
          );
        })
        .join('') +
      '</table></body></html>';
    if (e?.clipboardData) {
      e.clipboardData.setData('text/plain', tsv);
      e.clipboardData.setData('text/html', html);
      e.preventDefault();
    } else if (navigator.clipboard && 'write' in navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      void navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([tsv], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
    } else void navigator.clipboard?.writeText(tsv);
    return true;
  };
  const copyRef = useRef(copySel);
  copyRef.current = copySel;
  useEffect(() => {
    const onCopy = (e: ClipboardEvent) => {
      const a = document.activeElement as HTMLElement | null;
      if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return;
      copyRef.current(e);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSel(null);
    document.addEventListener('copy', onCopy);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('keydown', onKey);
    };
  }, []);
  const [copied, setCopied] = useState(false);

  const head = (c: Col) => {
    const on = !!hide[c.key]?.length;
    return (
      <span className="psh-h">
        {c.label}
        <button
          type="button"
          className={`psh-fbtn ${on ? 'on' : ''}`}
          title="이 열 거르기"
          onClick={(e) => {
            const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
            setPop(pop?.key === c.key ? null : { key: c.key, x: Math.min(b.left, window.innerWidth - 300), y: b.bottom + 4 });
          }}
        >
          ▾
        </button>
      </span>
    );
  };
  // 왼쪽 4열 (연도 · 매장코드 · 매장명 · 주문일) 고정 — 옆으로 밀어도 남음
  const STICK: Record<string, [number, number]> = {}; // [left, width] — 기본 폭은 제목 + ▾ 가 안 잘리게, 끌어서 바꾼 폭이 먼저
  {
    let left = 0;
    for (const [k, d] of [['y', 68], ['code', 88], ['name', 230], ['od', admin ? 128 : 84]] as const) {
      const w = colW[k] ?? d;
      STICK[k] = [left, w];
      left += w;
    }
  }
  const stk = (c: Col, bg?: string) => {
    const v = STICK[c.key];
    if (v) return { left: v[0], width: v[1], minWidth: v[1], maxWidth: v[1], ...(bg !== undefined ? { background: bg || '#fff' } : {}) };
    const w = colW[c.key];
    return w ? { width: w, minWidth: w, maxWidth: w } : undefined;
  };
  const thCls = (c: Col, extra = '') => [c.g ? `g${c.g}` : '', c.bl ? 'bl' : '', STICK[c.key] ? 'stk' : '', c.key === 'od' ? 'stk-end' : '', colW[c.key] && !STICK[c.key] ? 'cw' : '', extra].filter(Boolean).join(' ') || undefined;
  const grip = (c: Col) => (
    <span className="psh-grip" title="끌어서 열 너비 조절 · 두 번 누르면 원래대로" onMouseDown={(e) => startResize(c.key, e)} onDoubleClick={() => resetCol(c.key)} onClick={(e) => e.stopPropagation()} />
  );
  const row1: ReactNode[] = [];
  cols.forEach((c, i) => {
    if (!c.gl) row1.push(<th key={c.key} rowSpan={2} className={thCls(c)} style={stk(c)}>{head(c)}{grip(c)}</th>);
    else if (cols[i - 1]?.gl !== c.gl) {
      const n = cols.filter((x) => x.gl === c.gl).length;
      row1.push(<th key={`g-${c.key}`} colSpan={n} className={thCls(c, 'grp')}>{c.gl}</th>);
    }
  });
  const bundleCol: Col = { key: '__bundle', label: '묶음 (색)', text: bundleOf };
  const popCol = pop && (pop.key === '__bundle' ? bundleCol : cols.find((c) => c.key === pop.key));

  return (
    <div className="psh">
      <div className="psh-top">
        {tabs}
        {admin && !report && <PackUpload live={live} base={base} saveMany={saveMany} />}
        <button type="button" className={`psh-report-btn ${report ? 'on' : ''}`} onClick={toggleReport}>
          {report ? '📊 표로 돌아가기' : '📝 주간보고 mode'}
        </button>
      </div>
      {report ? (
        <WeeklyReport
          team={teamF}
          setTeam={setTeamF}
          rows={base
            .filter((r) => !teamF || r.o.team === teamF)
            .map((r) => {
              const pre = r.stage !== 3 && !r.packDone && r.o.amountSource !== 'manual'; // 패킹 전이면 예상(계획) 금액
              return {
                id: r.o.id,
                team: r.o.team,
                coName: r.co?.name ?? '',
                storeCode: r.o.storeCode ?? '',
                storeName: names[r.o.storeCode ?? ''] ?? '',
                nation: nations[r.o.storeCode ?? ''] ?? '',
                nick: (nicks[r.o.storeCode ?? ''] ?? '').toUpperCase(),
                domestic: r.domestic,
                cur: r.cur,
                stage: r.stage,
                orderDate: (r.o.orderDate ?? '').slice(0, 10),
                packDone: r.packDone,
                outDay: r.outDay,
                plannedOut: r.plannedOut,
                f: pre ? r.o.planForeign ?? r.o.amountForeign : r.o.amountForeign,
                k: pre ? r.o.planKRW ?? r.o.amountKRW : r.o.amountKRW,
                bundle: r.o.bundle?.name,
              };
            })}
        />
      ) : (
      <>
      <div className={`card toolbar psh-bar ${tall ? 'free' : ''}`}>
        <span className="seg">
          {(
            [
              ['all', '전체'],
              ['1', '주문'],
              ['2', '패킹'],
              ['3', '출고'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={range === k ? 'on' : ''} onClick={() => setRange(k)}>
              {l}
            </button>
          ))}
        </span>
        <span className="psh-dates" title="주문일 기간">
          주문일
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />~
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          {(from || to) && (
            <button type="button" className="link small" onClick={() => (setFrom(''), setTo(''))}>
              ✕
            </button>
          )}
        </span>
        <select value={teamF} onChange={(e) => setTeamF(e.target.value)}>
          <option value="">조 전체</option>
          {TEAMS.map((t) => (
            <option key={t} value={t}>
              {t}조
            </option>
          ))}
        </select>
        <input className="search" placeholder="🔍 매장 · 업체 · 주문 · 매장코드 · 주문번호" value={q} onChange={(e) => setQ(e.target.value)} />
        <button
          type="button"
          className={`psh-bbtn psh-fbtn-b ${hide.__bundle?.length ? 'on' : ''}`}
          onClick={(e) => {
            const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
            setPop(pop?.key === '__bundle' ? null : { key: '__bundle', x: Math.min(b.left, window.innerWidth - 300), y: b.bottom + 4 });
          }}
        >
          🎨 묶음 ▾
        </button>
        {(anyHide || range !== 'all' || from || to || teamF || q.trim()) && (
          <button
            type="button"
            className="link small"
            onClick={() => {
              setHide({});
              setRange('all');
              setFrom('');
              setTo('');
              setTeamF('');
              setQ('');
            }}
          >
            필터 모두 풀기
          </button>
        )}
        <span className="muted small">{shown.length}줄</span>
        {!mobile && (
          <span className="psh-hctl" title="표 높이 (이 브라우저에 기억해요)">
            표 높이
            <button type="button" onClick={() => bump(-120)} aria-label="표 낮게">
              −
            </button>
            <button type="button" onClick={() => bump(120)} disabled={!!tableH && tableH >= maxH} title={tableH && tableH >= maxH ? '화면에 꽉 찼어요' : undefined} aria-label="표 높게">
              +
            </button>
            {extraH !== 0 && (
              <button type="button" className="link small" onClick={() => setExtraH(0)} title="화면에 맞게">
                ↺
              </button>
            )}
          </span>
        )}
        {stageSum && (
          <span className="psh-total" title={`${['', '주문', '패킹 완료', '출고 완료'][Number(range)]} 금액 합계 (지금 보이는 줄)`}>
            {['', '주문', '패킹', '출고'][Number(range)]} 합계 · 원화 <b>₩ {Math.round(stageSum.krw).toLocaleString('en-US')}</b>
            {stageSum.fx.length > 0 && <span>· 외화</span>}
            {stageSum.fx.map(([c, n]) => (
              <b key={c} title={`${c} 주문 외화 합계`}>
                <small>{c}</small> {SYM[c] ?? ''} {money(n, c)}
              </b>
            ))}
          </span>
        )}
      </div>
      <div className="psh-help-row">
      <p className="muted small psh-help">
        주문 들어옴 → <b>주문금액</b> · 출고 승인 → <b>패킹 완료</b> · {'ON BOARD (구매확인서 · 특판은 관리부 출고)'} → <b>출고 완료</b> 로 옆으로 넘어가요. 같은 색 = 같은 묶음 · 박스 수 · 비고 · 팔렛트 수량만 여기서 적어요. 최신 주문이 맨 아래 — 위로 올리면 지난 주문. 9월까지 들어온 주문은 출고 완료로 봐요.
      </p>
        {!mobile && (
        <span className={`psh-zoom psh-zoom-help ${zoomOut ? 'out' : ''}`} title="표 크기 · 열 너비 (이 브라우저에 기억해요) — 열 너비는 제목칸 오른쪽 끝을 끌어서">
          표 크기
          <button type="button" onClick={() => setZoom(zoom - 0.1)} disabled={zoom <= 0.6} aria-label="표 작게">
            −
          </button>
          <b>{Math.round(zoom * 100)}%</b>
          <button type="button" onClick={() => setZoom(zoom + 0.1)} disabled={zoom >= 1.5} aria-label="표 크게">
            +
          </button>
          {(zoom !== 1 || Object.keys(colW).length > 0) && (
            <button type="button" className="link small" onClick={() => { setZoom(1); setColW(() => ({}), true); }} title="표 크기 · 열 너비 원래대로">
              ↺
            </button>
          )}
        </span>
      )}
      </div>
      {loading && !orders.length ? (
        <p className="muted small">불러오는 중…</p>
      ) : mobile ? (
        // 휴대폰: 주문마다 카드 한 장 (최신이 맨 위) — 지금 단계 금액 · 날짜 · 박스 수 · 팔렛트 · 비고
        <div className="psh-cards">
          {[...shown]
            .reverse()
            .slice(0, mMore)
            .map((r) => {
              const o = r.o;
              const col = (k: string) => cols.find((c) => c.key === k)!;
              const T = (k: string) => col(k).text(r);
              const amt = r.stage === 1 ? [T('f1'), T('k1')] : r.stage === 2 ? [T('f2'), T('k2')] : [T('f3'), T('k3')];
              const name = names[o.storeCode ?? ''] || o.name || '(이름 없음)';
              return (
                <div key={`${o.team}|${o.id}`} className="psh-card" style={{ borderLeftColor: o.bundle?.color || '#e3d7d3', background: rowBg(r) || '#fff' }}>
                  <div className="psh-card-h">
                    <span className={`psh-stage s${r.stage}`}>{['', '주문', '패킹', '출고'][r.stage]}</span>
                    <b>{name}</b>
                    {canGo(o) && (
                      <button type="button" className="psh-go" onClick={() => goTo(o)} title={goLabel}>
                        ↗
                      </button>
                    )}
                  </div>
                  <div className="psh-card-sub muted small">
                    {o.storeCode || '코드 없음'} · 주문 {md(o.orderDate)} · {o.team}조{o.bundle ? ` · 🔗 ${o.bundle.name || '묶음'}` : ''}
                    {r.region ? ` · ${r.region}` : ''}
                  </div>
                  <div className="psh-card-amt">
                    {amt[0] && <b>{amt[0]}</b>}
                    {amt[1] && <span>{amt[1]}</span>}
                  </div>
                  <div className="psh-card-dates small">
                    {r.stage === 1 && (
                      <span>
                        패킹 예정 <b>{md(r.plan)}</b> ({bizDays(r.start, r.plan)}일)
                      </span>
                    )}
                    {r.stage === 2 && r.packDone && (
                      <span>
                        패킹 완료 <b>{md(r.packDone)}</b>
                      </span>
                    )}
                    {r.stage === 3 && r.outDay && (
                      <span>
                        출고 <b>{md(r.outDay)}</b>
                      </span>
                    )}
                    {r.fxDate && (
                      <span>
                        송금 <b>{md(r.fxDate)}</b>
                      </span>
                    )}
                  </div>
                  <div className="psh-card-in">
                    {r.stage >= 2 && (
                      <label>
                        박스 <NumIn v={o.boxCount} onSave={(v) => void save(o, { boxCount: v })} />
                      </label>
                    )}
                    <label>
                      팔렛트 <NumIn v={o.palletQty} onSave={(v) => void save(o, { palletQty: v })} />
                    </label>
                    {admin && (
                      <label>
                        출고일 {col('out').edit!(r)}
                      </label>
                    )}
                    <label className="wide">
                      비고 <TextIn v={o.schedNote} fallback={noteAuto(o)} onSave={(v) => void save(o, { schedNote: v })} />
                    </label>
                  </div>
                </div>
              );
            })}
          {shown.length > mMore && (
            <button type="button" className="psh-more" onClick={() => setMMore((n) => n + 60)}>
              지난 주문 더 보기 ({shown.length - mMore}건)
            </button>
          )}
          {!shown.length && <p className="muted small c">해당하는 주문이 없어요</p>}
        </div>
      ) : (
        <div className="psh-wrap" ref={wrap} style={tableH ? { maxHeight: tableH, height: tableH } : undefined} onScroll={(e) => (e.currentTarget.scrollTop < 120 && start > 0 ? more() : undefined)}>
          <table
            className="psh-t"
            style={zoom !== 1 ? { zoom } : undefined}
            onMouseDown={(e) => {
              const td = (e.target as HTMLElement).closest('td[data-c]') as HTMLElement | null;
              if (!td || e.button !== 0) return;
              if (/^(INPUT|BUTTON)$/.test((e.target as HTMLElement).tagName)) return;
              e.preventDefault();
              (document.activeElement as HTMLElement | null)?.blur?.();
              const ri = Number(td.dataset.r);
              const ci = Number(td.dataset.c);
              dragging.current = true;
              const one = { r0: ri, c0: ci, r1: ri, c1: ci };
              if ((e.ctrlKey || e.metaKey) && sel) {
                setExtra((x) => [...x, sel]); // Ctrl: 앞에 고른 칸은 두고 더 고르기
                setSel0(one);
              } else if (e.shiftKey && sel) setSel0({ ...sel, r1: ri, c1: ci });
              else setSel(one);
            }}
            onMouseOver={(e) => {
              if (!dragging.current) return;
              const td = (e.target as HTMLElement).closest('td[data-c]') as HTMLElement | null;
              if (!td) return;
              const ri = Number(td.dataset.r);
              const ci = Number(td.dataset.c);
              setSel0((s) => (s && (s.r1 !== ri || s.c1 !== ci) ? { ...s, r1: ri, c1: ci } : s));
            }}
          >
            <thead>
              <tr>{row1}</tr>
              <tr>
                {cols
                  .filter((c) => c.gl)
                  .map((c) => (
                    <th key={c.key} className={thCls(c)} style={stk(c)}>
                      {head(c)}
                      {grip(c)}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody>
              {start > 0 && (
                <tr className="psh-more">
                  <td colSpan={cols.length}>
                    <button type="button" className="link small" onClick={more}>
                      ▲ 지난 주문 {start}줄 더 보기
                    </button>
                  </td>
                </tr>
              )}
              {shown.slice(start).map((r, i) => {
                const ri = start + i;
                const o = r.o;
                const bg = o.bundle?.color ? `${o.bundle.color}2e` : o.arch?.color ? blend(o.arch.color, 0.45) : undefined; // 옛날 줄: 엑셀 칸 색을 줄 전체에
                return (
                  <tr key={`${o.team}|${o.id}`} style={bg ? { background: bg } : undefined} title={`${o.team}조 · ${o.name}${o.bundle ? ` · 묶음: ${o.bundle.name || '묶음'}` : ''}${o.note ? ` · ${o.note}` : ''}`}>
                    {cols.map((c, ci) => (
                      <td key={c.key} data-r={ri} data-c={ci} style={selEdge(ri, ci, stk(c, rowBg(r)))} className={[c.cls, admin && c.edit ? 'psh-in' : '', c.bl ? 'bl' : '', STICK[c.key] ? 'stk' : '', c.key === 'od' ? 'stk-end' : '', c.key === 'out' && r.stage < 3 ? 'psh-wait' : '', colW[c.key] && !STICK[c.key] ? 'cw' : '', inSel(ri, ci) ? 'sel' : ''].filter(Boolean).join(' ') || undefined} title={c.cell || (admin && c.edit) ? undefined : hint}>
                        {c.cell ? c.cell(r) : admin && c.edit ? c.edit(r) : c.text(r)}
                      </td>
                    ))}
                  </tr>
                );
              })}
              {!shown.length && (
                <tr>
                  <td colSpan={cols.length} className="muted small c">
                    해당하는 주문이 없어요
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {sums && (sums.cells > 1 || sums.nums > 0) && (
        <div className="psh-sum">
          <span>{sums.cells}칸</span>
          {sums.nums > 0 && <span>숫자 {sums.nums}개</span>}
          {sums.by.map(([k, n]) => (
            <b key={k}>
              {k} {n.toLocaleString('en-US', { maximumFractionDigits: 2 })}
            </b>
          ))}
          <button
            type="button"
            className="link small"
            onClick={() => {
              copySel();
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? '✓ 복사됨' : '📋 복사 (Ctrl+C)'}
          </button>
          <button type="button" className="link small" onClick={() => setSel(null)}>
            ✕
          </button>
        </div>
      )}
      {pop && popCol && (
        <FilterPop
          x={pop.x}
          y={pop.y}
          label={popCol.label}
          values={[...new Set(rows.map((r) => popCol.text(r) || BLANK))]}
          hidden={hide[popCol.key] ?? []}
          colors={popCol.key === '__bundle' ? bundleColor : undefined}
          also={
            popCol.key === '__bundle'
              ? rows.reduce<Record<string, string>>((m, r) => {
                  // 묶음 찾기: 묶음 이름 + 그 묶음 주문의 업체명 · 매장코드로도
                  // (묶음 없음)은 업체명으로 안 걸리게 — 안 그러면 묶음 아닌 주문까지 다 남음
                  const v = popCol.text(r);
                  if (v) m[v] = `${m[v] ?? ''} ${r.co?.name ?? ''} ${r.o.storeCode ?? ''}`;
                  return m;
                }, {})
              : undefined
          }
          onChange={(h) => setHide((m) => ({ ...m, [popCol.key]: h }))}
          onClose={() => setPop(null)}
        />
      )}
      </>
      )}
    </div>
  );
}

/** 열 거르기 창: 값마다 체크 (엑셀 필터처럼) */
/** also: 값마다 같이 찾을 글자 (묶음 → 업체명 · 매장코드) */
function FilterPop({ x, y, label, values, hidden, colors, also, onChange, onClose }: { x: number; y: number; label: string; values: string[]; hidden: string[]; colors?: Record<string, string>; also?: Record<string, string>; onChange: (h: string[]) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState('');
  const before = useRef<string[]>(hidden);
  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.psh-fbtn, .psh-fbtn-b')) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [onClose]);
  const num = (v: string) => Number(v.replace(/[^\d.\-/]/g, '').replace('/', '.'));
  const teamOf = (v: string) => (colors ? /· (\d)조$/.exec(v)?.[1] ?? '9' : '');
  const sorted = [...values].sort((a, b) => teamOf(a).localeCompare(teamOf(b)) || (a === BLANK ? 1 : b === BLANK ? -1 : Number.isFinite(num(a)) && Number.isFinite(num(b)) && /\d/.test(a) && /\d/.test(b) ? num(a) - num(b) : a.localeCompare(b, 'ko')));
  const hit = (v: string, s: string) => `${v} ${also?.[v] ?? ''}`.toLowerCase().includes(s);
  const list = sorted.filter((v) => !q.trim() || hit(v, q.trim().toLowerCase()));
  const hid = new Set(hidden);
  return (
    <div className="psh-pop" ref={ref} style={{ left: x, top: Math.min(y, window.innerHeight - 340) }}>
      <b className="small">{label}</b>
      <input
        autoFocus
        placeholder={also ? '🔍 묶음 이름 · 업체명 찾기' : '🔍 값 찾기 (찾은 것만 남아요)'}
        value={q}
        onChange={(e) => {
          // 찾으면 바로 찾은 것만 남김 · 지우면 찾기 전으로
          const nq = e.target.value;
          if (!q.trim() && nq.trim()) before.current = hidden;
          setQ(nq);
          const s = nq.trim().toLowerCase();
          onChange(s ? sorted.filter((v) => !hit(v, s)) : before.current);
        }}
      />
      <div className="psh-pop-acts">
        <button type="button" className="link small" onClick={() => onChange(hidden.filter((h) => !list.includes(h)))}>
          모두 고르기
        </button>
        <button type="button" className="link small" onClick={() => onChange([...new Set([...hidden, ...list])])}>
          모두 빼기
        </button>
      </div>
      {colors && (
        // 묶음: 조별로 한 번에 — 그 조 묶음만 보기
        <div className="psh-pop-teams">
          {['1', '2', '3'].map((t) => {
            const mine = sorted.filter((v) => v.endsWith(`· ${t}조`));
            if (!mine.length) return null;
            const only = sorted.every((v) => (mine.includes(v) ? !hid.has(v) : hid.has(v)));
            return (
              <button key={t} type="button" className={only ? 'on' : ''} onClick={() => onChange(only ? [] : sorted.filter((v) => !mine.includes(v)))} title={only ? '다시 모두 보기' : `${t}조 묶음만 보기`}>
                {t}조 묶음만 <small>{mine.length}</small>
              </button>
            );
          })}
        </div>
      )}
      <div className="psh-pop-list">
        {list.map((v) => (
          <label key={v}>
            <input type="checkbox" checked={!hid.has(v)} onChange={(e) => onChange(e.target.checked ? hidden.filter((h) => h !== v) : [...hidden, v])} />
            {colors && <i className="psh-sw" style={{ background: colors[v] ?? 'transparent', borderStyle: colors[v] ? 'solid' : 'dashed' }} />}
            <span>{v}</span>
          </label>
        ))}
        {!list.length && <span className="muted small">없어요</span>}
      </div>
    </div>
  );
}

/** 날짜 칸 (관리자): 다 쓰고 나가거나 Enter · 달력에서 고르면 저장 — 연도는 4자리(2000~2099)만
 *  (치는 중간에 저장하면 연도가 0002 → 20262 처럼 늘어나서, 입력 중에는 저장하지 않음) */
function DateIn({ v, ph, onSave }: { v?: string; ph?: string; onSave: (v: string | undefined) => void }) {
  const cur = (v ?? '').slice(0, 10);
  const [t, setT] = useState<string | null>(null);
  const shown = t ?? cur;
  const ok = (x: string) => x === '' || /^20\d{2}-\d{2}-\d{2}$/.test(x);
  const commit = () => {
    if (t === null) return;
    const x = t;
    setT(null);
    if (x !== cur && ok(x)) onSave(x || undefined);
  };
  return (
    <span className="psh-date">
      <input
        type="date"
        min="2000-01-01"
        max="2099-12-31"
        value={shown}
        onChange={(e) => setT(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        className={`${shown ? '' : 'empty'} ${t !== null && !ok(t) ? 'bad' : ''}`}
      />
      {!shown && ph && <i>{ph}</i>}
    </span>
  );
}

/** 글 칸 (비고): 다 쓰고 나가거나 Enter 를 누르면 저장 */
//   fallback: 비어 있을 때 대신 보이는 글 (주문 관리에서 바꾼 주문 이름) — 흐리게 · 고쳐 쓰면 그걸로 저장
function TextIn({ v, fallback, onSave }: { v?: string; fallback?: string; onSave: (v: string | undefined) => void }) {
  const [t, setT] = useState<string | null>(null);
  const own = t ?? v ?? '';
  const shown = own || (t === null ? fallback ?? '' : '');
  const done = () => {
    if (t === null) return;
    const n = t.trim();
    setT(null);
    if (!v && n === (fallback ?? '')) return; // 기본 이름을 그대로 두면 저장 안 함 (주문 이름이 바뀌면 같이 바뀌게)
    if (n !== (v ?? '')) onSave(n || undefined);
  };
  const fb = !own && !!fallback && t === null;
  return (
    <input
      className={`psh-text ${fb ? 'fb' : ''}`}
      value={shown}
      title={shown || undefined}
      onFocus={() => fb && setT(fallback ?? '')}
      onChange={(e) => setT(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

/** 숫자 칸: 다 쓰고 나가거나 Enter 를 누르면 저장 */
function NumIn({ v, onSave }: { v?: number; onSave: (v: number | undefined) => void }) {
  const [t, setT] = useState<string | null>(null);
  const shown = t ?? (v === undefined || v === null ? '' : String(v));
  const done = () => {
    if (t === null) return;
    const n = t.trim() === '' ? undefined : Number(t);
    setT(null);
    if (n !== undefined && !Number.isFinite(n)) return;
    if (n !== v) onSave(n);
  };
  return <input inputMode="decimal" value={shown} onChange={(e) => setT(e.target.value)} onBlur={done} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}

/* ── 엑셀 올리기 (관리자) ─────────────────────
 *  매장코드 + 주문일자로 대시보드 주문을 찾아서 → 비어 있는 박스 수 · 팔렛트 수량 · 출고일자 · 송금일자만 채움 (있는 값은 안 바꿈)
 *  못 찾은 2026년 전 줄 → 옛날 줄로 저장 (패킹스케줄에만) · 못 찾은 2026년 이후 줄 → 목록만 보여 줌 */
type BaseRow = { o: T; domestic: boolean };
type Fill = { o: T; box?: number; pal?: number; out?: string; fx?: string; raw: Raw };
function PackUpload({ live, base, saveMany }: { live: T[]; base: BaseRow[]; saveMany: (items: { o: T; patch: Record<string, unknown> }[]) => Promise<void> }) {
  const inp = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [plan, setPlan] = useState<{ file: string; fills: Fill[]; same: number; old: Arch[]; miss: Raw[]; total: number } | null>(null);
  const domOf = useMemo(() => new Map(base.map((r) => [`${r.o.team}|${r.o.id}`, r.domestic])), [base]);
  const read = async (file: File) => {
    setBusy(true);
    try {
      const raws = await readPackXlsx(file);
      const idx = new Map<string, T[]>();
      for (const o of live) {
        if (o.closed || !o.storeCode || !o.orderDate) continue;
        const k = `${o.storeCode.trim()}|${o.orderDate.slice(0, 10)}`;
        (idx.get(k) ?? idx.set(k, []).get(k)!).push(o);
      }
      const used = new Set<T>();
      const fills: Fill[] = [];
      const old: Arch[] = [];
      const miss: Raw[] = [];
      let same = 0;
      for (const x of raws) {
        const cands = (idx.get(`${x.code}|${x.od}`) ?? []).filter((o) => !used.has(o));
        if (cands.length) {
          // 같은 매장 · 같은 날 주문이 여러 개면 금액이 가장 가까운 주문
          const diff = (o: T) => (x.f !== undefined && o.amountForeign != null ? Math.abs(o.amountForeign - x.f) : x.k !== undefined && o.amountKRW != null ? Math.abs(o.amountKRW - x.k) / 1000 : 1e9);
          const o = [...cands].sort((a, b) => diff(a) - diff(b))[0];
          used.add(o);
          const domestic = domOf.get(`${o.team}|${o.id}`) ?? false;
          const ship = (o.bundle ? o.bundle.ship : o.ship) ?? {};
          const outNow = domestic ? o.bundle?.shipDate || o.shipDate : ship.onBoardDate;
          const f: Fill = { o, raw: x };
          if (o.boxCount == null && x.box != null) f.box = x.box;
          if (o.palletQty == null && x.pal != null) f.pal = x.pal;
          if (!outNow && x.out) f.out = x.out;
          if (!ship.fxDate && x.fx) f.fx = x.fx;
          if (f.box != null || f.pal != null || f.out || f.fx) fills.push(f);
          else same++;
        } else if (x.od < '2026-01-01') {
          old.push({ i: `${x.y}-${x.row}`, code: x.code, name: x.name || undefined, od: x.od, f: x.f, k: x.k, box: x.box, note: x.note, out: x.out, fx: x.fx, reg: x.reg, pal: x.pal, color: x.color });
        } else miss.push(x);
      }
      setPlan({ file: file.name, fills, same, old, miss, total: raws.length });
    } catch (e) {
      alert(`엑셀을 못 읽었어요: ${(e as Error).message}`);
    } finally {
      setBusy(false);
      if (inp.current) inp.current.value = '';
    }
  };
  const apply = async () => {
    if (!plan) return;
    setBusy(true);
    try {
      // 주문마다 고칠 것 모으기 (묶음이면 출고일 · 송금일은 묶음 주문 모두에)
      const acc = new Map<string, { o: T; patch: Record<string, unknown> }>();
      const get = (o: T) => {
        const k = `${o.team}|${o.id}`;
        if (!acc.has(k)) acc.set(k, { o, patch: {} });
        return acc.get(k)!;
      };
      for (const f of plan.fills) {
        const e = get(f.o);
        if (f.box != null) e.patch.boxCount = f.box;
        if (f.pal != null) e.patch.palletQty = f.pal;
        if (!f.out && !f.fx) continue;
        const domestic = domOf.get(`${f.o.team}|${f.o.id}`) ?? false;
        const group = f.o.bundle ? live.filter((x) => x.team === f.o.team && x.bundle?.id === f.o.bundle!.id) : [f.o];
        for (const m of group) {
          const g = get(m);
          if (m.bundle) {
            const b = { ...(m.bundle as object), ...((g.patch.bundle as object) ?? {}) } as NonNullable<T['bundle']>;
            const sh = { ...(b.ship ?? {}) };
            if (f.out && domestic && !b.shipDate) b.shipDate = f.out;
            if (f.out && !domestic && !sh.onBoardDate) Object.assign(sh, { onBoard: true, onBoardDate: f.out });
            if (f.fx && !sh.fxDate) sh.fxDate = f.fx;
            b.ship = sh;
            g.patch.bundle = b;
            if (f.out && domestic) g.patch.shipped = true;
          } else {
            const sh = { ...(m.ship ?? {}), ...((g.patch.ship as object) ?? {}) } as ShipInfo;
            if (f.out && domestic && !m.shipDate) Object.assign(g.patch, { shipDate: f.out, shipped: true });
            if (f.out && !domestic && !sh.onBoardDate) Object.assign(sh, { onBoard: true, onBoardDate: f.out });
            if (f.fx && !sh.fxDate) sh.fxDate = f.fx;
            g.patch.ship = sh;
          }
        }
      }
      await saveMany([...acc.values()].filter((x) => Object.keys(x.patch).length));
      if (plan.old.length) await replaceArchive(plan.old);
      setPlan(null);
    } catch (e) {
      alert(`못 올렸어요: ${(e as Error).message} (deploy.bat 확인)`);
    } finally {
      setBusy(false);
    }
  };
  const cnt = (k: 'box' | 'pal' | 'out' | 'fx') => plan?.fills.filter((f) => f[k] != null).length ?? 0;
  const yrs = plan ? [...new Set(plan.old.map((a) => a.od.slice(0, 4)))].sort() : [];
  return (
    <>
      <button type="button" className="psh-report-btn psh-upload-btn" disabled={busy} onClick={() => inp.current?.click()} title="해외 주문 건 스케줄 엑셀 — 빈칸만 채우고, 대시보드에 없는 옛날 줄은 따로 넣어요 (관리자)">
        {busy ? '읽는 중…' : '📥 엑셀 올리기'}
      </button>
      <input ref={inp} type="file" accept=".xlsx" hidden onChange={(e) => e.target.files?.[0] && void read(e.target.files[0])} />
      {plan && (
        <Modal title="📥 엑셀 올리기 — 확인" onClose={() => !busy && setPlan(null)}>
          <p className="muted small">{plan.file} · {plan.total.toLocaleString()}줄 읽음</p>
          <div className="psh-up-sec">
            <b>① 대시보드 주문 빈칸 채우기 — {plan.fills.length.toLocaleString()}건</b>
            <p className="muted small">매장코드 + 주문일자가 같은 주문의 <b>비어 있는 칸만</b> 채워요 (이미 있는 값은 그대로). 출고 관리 · 주문 관리에도 같이 반영돼요.</p>
            <ul>
              <li>박스 수 {cnt('box')}건 · 팔렛트 수량 {cnt('pal')}건</li>
              <li>출고일자 {cnt('out')}건 · 송금일자 {cnt('fx')}건</li>
              <li className="muted">찾았지만 채울 빈칸 없음 {plan.same.toLocaleString()}건</li>
            </ul>
          </div>
          <div className="psh-up-sec">
            <b>② 옛날 줄 넣기 — {plan.old.length.toLocaleString()}줄 {yrs.length > 0 && `(${yrs.join(' · ')}년)`}</b>
            <p className="muted small">대시보드에 없는 2026년 전 주문 — 패킹스케줄에만 보여요 (주문 관리에는 안 들어감). {yrs.length > 0 && `${yrs.join(' · ')}년 옛날 줄은 이 엑셀 내용으로 통째로 바뀌어요.`}</p>
          </div>
          {plan.miss.length > 0 && (
            <div className="psh-up-sec">
              <div className="psh-up-head">
                <b>③ 못 찾은 2026년 줄 — {plan.miss.length}줄 (안 넣어요)</b>
                <button
                  type="button"
                  className="psh-up-copy"
                  onClick={() => {
                    const tsv = [
                      ['매장코드', '매장명', '주문일', '출고일', '외화', '원화', '박스', '팔렛트', '엑셀 줄'].join('\t'),
                      ...plan.miss.map((x) => [x.code, x.name, x.od, x.out ?? '', x.f ?? '', x.k ?? '', x.box ?? '', x.pal ?? '', x.row].join('\t')),
                    ].join('\n');
                    void navigator.clipboard?.writeText(tsv).then(() => setCopied(true));
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  title="엑셀에 붙여넣을 수 있게 복사 (매장코드 · 매장명 · 주문일 · 출고일 · 금액 · 박스 · 팔렛트 · 엑셀 줄)"
                >
                  {copied ? '✓ 복사됨' : '📋 복사'}
                </button>
              </div>
              <p className="muted small">대시보드에 같은 매장코드 + 주문일자 주문이 없어요. 주문일이나 매장코드가 다른지 확인해 보세요.</p>
              <div className="psh-up-miss">
                {plan.miss.map((x) => (
                  <div key={x.row}>
                    <span className="mono">{x.code}</span> {x.name} · 주문 {x.od.slice(5).replace('-', '/')} {x.out ? `· 출고 ${x.out.slice(5).replace('-', '/')}` : ''} <span className="muted">(엑셀 {x.row}줄)</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="psh-up-act">
            <button type="button" onClick={() => setPlan(null)} disabled={busy}>취소</button>
            <button type="button" className="primary" onClick={() => void apply()} disabled={busy || (!plan.fills.length && !plan.old.length)}>
              {busy ? '올리는 중…' : '올리기'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

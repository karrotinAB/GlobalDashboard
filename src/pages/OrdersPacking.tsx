// 주문 관리 › 🗓 관리부 패킹: 1~3조 'ERP 등록' 주문 (업체 + 실주문 일자별 한 덩어리 = 주문접수일(없으면 주문일자) ~ 패킹완료일(없으면 주문일자 + 14일, 연하게))
//   위: 2주 보드 — 날짜마다 '패킹 중 N건 · 금액'(바쁠수록 진하게) · 그날 패킹 완료 · ★ 관리부 출고 · 토요일 ○ 팔렛트
//   아래: 업체별 일정 (4주) — 업체 이름 고정 · 한 줄에 하나
//   누르면 주문일자 / 주문접수일 / 패킹완료일 (접수일 · 패킹완료일 고침 → 주문 리스트에도)
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { doc, updateDoc, deleteField } from 'firebase/firestore';
import { db, functions } from '../firebase';
import { httpsCallable } from 'firebase/functions';
import { DATA_MODE, useSpaceData, useStore } from '../data/store';
import { useAccess } from '../components/AuthGate';
import { physName, TEAMS } from '../lib/team';
import { PACK_AT_FROM, packDoneOf } from '../lib/packDone';
import { parseDate } from '../components/DateInput';
import { DateCell } from '../components/OrderCells';
import { Modal } from '../components/ui';
import type { Company, Order } from '../types';

type T = Order & { team: string };
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s: string, n: number) => {
  const d = new Date(`${s}T00:00:00`);
  d.setDate(d.getDate() + n);
  return iso(d);
};
const dot = (s?: string) => (s ? s.replace(/-/g, '.') : '');
/** 패킹완료일 (자유 글자) → YYYY-MM-DD */
const packIso = (o: Order) => (o.packing ? parseDate(o.packing) : null);
/** 이 주문의 실제 패킹 완료일 (lib/packDone) */
const finOf = packDoneOf;
const shipOf = (o: Order) => o.bundle?.shipDate || o.shipDate || '';
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const dowOf = (d: string) => new Date(`${d}T00:00:00`).getDay();
const md = (d: string) => `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}`;
/** 금액 짧게: 1.2억 · 3,400만 */
const won = (n: number) => (n >= 100_000_000 ? `${(n / 100_000_000).toFixed(n >= 1_000_000_000 ? 0 : 1)}억` : n >= 10_000 ? `${Math.round(n / 10_000).toLocaleString()}만` : n ? n.toLocaleString() : '');

export default function OrdersPacking({ tabs, title = '주문 관리' }: { tabs: ReactNode; title?: string }) {
  const access = useAccess();
  // 검색: 주문명 · 업체 · 매장코드 · 수출번호 · 주문일 (예: 11.23) — 찾는 동안은 6개월 넘은 주문까지 읽음
  const [q, setQ] = useState('');
  const nq = q.trim().toLowerCase();
  const t1 = useSpaceData('1', ['orders', 'companies'], { recent: !nq });
  const t2 = useSpaceData('2', ['orders', 'companies'], { recent: !nq });
  const t3 = useSpaceData('3', ['orders', 'companies'], { recent: !nq });
  const spaces = { '1': t1, '2': t2, '3': t3 } as const;
  const [patched, setPatched] = useState<Record<string, T>>({});
  // 서버에서 그 조 주문 목록이 새로 오면 '내가 방금 고친 것' 은 버림 (안 그러면 다른 사람이 나중에 고친 게 내 화면에만 안 보임)
  const dropPatched = (t: string) => {
    if (DATA_MODE === 'local') return;
    setPatched((p) => (Object.keys(p).some((k) => k.startsWith(`${t}|`)) ? Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith(`${t}|`))) : p));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => dropPatched('1'), [t1.data.orders]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => dropPatched('2'), [t2.data.orders]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => dropPatched('3'), [t3.data.orders]);
  const orders = useMemo(
    () =>
      TEAMS.flatMap((t) => ((spaces[t].data.orders as Order[] | undefined) ?? []).map((o) => patched[`${t}|${o.id}`] ?? ({ ...o, team: t } as T))).filter(
        (o) => o.erp && !o.erpArchive && !o.closed && (o.acceptDate || o.orderDate), // 끝낸 걸로 한 주문(수동 완료)은 빼기
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t1.data.orders, t2.data.orders, t3.data.orders, patched],
  );
  const companies = useMemo(() => {
    const m = new Map<string, Company>();
    for (const t of TEAMS) for (const c of (spaces[t].data.companies as Company[] | undefined) ?? []) if (!m.has(c.id)) m.set(c.id, c);
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t1.data.companies, t2.data.companies, t3.data.companies]);
  const [teamF, setTeamF] = useState('');
  const hit = (o: T) => {
    if (!nq) return true;
    const c = companies.get(o.companyId ?? '');
    const d = String(o.orderDate ?? '');
    return `${o.name} ${c?.name ?? ''} ${o.storeCode ?? ''} ${o.expNo ?? ''} ${o.bundle?.name ?? ''} ${d} ${d.replace(/-/g, '.')} ${d.slice(5).replace('-', '.')} ${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))} ${o.team}조`.toLowerCase().includes(nq);
  };
  // 보는 주: 이번 주 일요일부터 (‹ › 로 한 주씩)
  const thisSun = (() => {
    const d = new Date();
    d.setDate(d.getDate() - d.getDay());
    return iso(d);
  })();
  const [from, setFrom] = useState(thisSun);
  const [pick, setPick] = useState<string | null>(null);
  // 보기: 📅 달력 · 📋 주문별 상태 (마지막 본 것 기억)
  const [view, setViewS] = useState<'cal' | 'list'>(() => {
    try {
      return localStorage.getItem('gd:packView') === 'list' ? 'list' : 'cal';
    } catch {
      return 'cal';
    }
  });
  const setView = (v: 'cal' | 'list') => {
    setViewS(v);
    try {
      localStorage.setItem('gd:packView', v);
    } catch {
      /* 무시 */
    }
  };
  const [stage, setStage] = useState<'todo' | 'late' | 'pack' | 'pal' | 'ship' | 'all'>('todo');
  // 찾기 시작하면 출고 끝난 지난 주문까지 (전체) — 지울 때는 그대로
  const searching = !!nq;
  useEffect(() => {
    if (searching) setStage('all');
  }, [searching]);

  // 줄: 시작(접수일 · 없으면 주문일자) ~ 끝(패킹완료일 · 없으면 주문일자 + 14일)
  //   묶음 주문은 같은 주문일(접수일)끼리 한 줄 (가장 늦은 패킹완료일까지) · 주문일이 다르면 따로 · 묶음 아닌 주문은 주문마다
  const bars = useMemo(() => {
    const groups = new Map<string, T[]>();
    for (const o of orders) {
      if (teamF && o.team !== teamF) continue;
      if (!hit(o)) continue;
      // 업체 + 실주문 일자(주문접수일 · 없으면 주문일자)별로 한 줄 (묶음은 안 봄)
      const k = `${o.team}|${o.companyId ?? ''}|${(o.acceptDate || o.orderDate || '').slice(0, 10)}|${o.bundle?.id ?? ''}${o.packInbound ? '|in' : ''}${view === 'list' ? `|${o.id}` : ''}`; // 묶음 · 패킹 후 입고는 따로 · 📋 주문별 상태는 주문마다 한 줄 (같은 날 주문이라도 패킹 · 팔렛트 상태가 다를 수 있어서)
      groups.set(k, [...(groups.get(k) ?? []), o]);
    }
    return [...groups.entries()].map(([key, os]) => {
      const one = (o: T) => {
        const start = (o.acceptDate || o.orderDate)!.slice(0, 10);
        const p = packIso(o);
        const end = p ?? addDays((o.orderDate || start).slice(0, 10), 14);
        return { start, end: end < start ? start : end, guess: !p };
      };
      const rs = os.map(one);
      const start = rs.map((r) => r.start).sort()[0];
      const end = rs.map((r) => r.end).sort().at(-1)!;
      const o = os[0];
      const c = companies.get(o.companyId ?? '');
      const krw = os.reduce((a, x) => a + (x.amountKRW ?? 0), 0);
      // 상태 (회사 API 가 packListDone · finalApproved 를 채우면 켜짐 — 지금은 늘 undefined → 예전과 같음)
      //   done: 안의 주문 모두 패킹리스트 등록 · delay: 패킹완료일 다음 날부터 아직 등록 안 됨 (오늘까지 며칠) · approved: 모두 최종승인 (팔렛트 작업 끝)
      const todayIso = iso(new Date());
      const known = os.some((x) => x.packListDone !== undefined);
      const done = known && os.every((x) => x.packListDone);
      const delay = known && !done && end < todayIso ? Math.round((Date.parse(todayIso) - Date.parse(end)) / 86400000) : 0;
      // 팔렛트 작업 완료: API 최종승인 또는 무역사무 · 관리자가 직접 넣은 날 (관리부가 늘 승인을 눌러 주진 않아서)
      const approvedKnown = os.some((x) => x.finalApproved !== undefined || !!x.palletDoneOn);
      const approved = approvedKnown && os.every((x) => x.finalApproved || !!x.palletDoneOn);
      // 박스 포장(팔레트가 아님)만 있으면 토요일 팔렛트 작업 없음
      const box = os.every((x) => !!x.packingRequest && x.packingRequest !== '팔레트');
      // 실제로 패킹 끝난 날 (패킹리스트가 N → Y 로 바뀐 걸 본 날) — 처음 연결한 11.30 에 한꺼번에 찍힌 날짜는 안 믿음
      const ats = os.map((x) => finOf(x) ?? '');
      // 패킹 후 입고: 끝나도 날짜는 써 둔 날 (달력엔 그날 '📥 입고' 로)
      const inbound = os.every((x) => x.packInbound);
      const doneAt = done && ats.every(Boolean) ? (inbound ? end : ats.sort().at(-1)) : undefined;
      const lateBy = doneAt && doneAt > end ? Math.round((Date.parse(doneAt) - Date.parse(end)) / 86400000) : 0;
      // 간트 줄 끝: 끝난 주문은 끝난 날 (등록일을 모르면 처음 Y 를 본 날 = 늦어도 그날까지는 끝남)
      const finBy = doneAt;
      const gEnd = finBy ? (finBy < start ? start : finBy) : end;
      return { o, os, key, krw, done, doneAt, inbound, lateBy, gEnd, delay, approved, approvedKnown, box, name: os.length > 1 ? `${dot(start)} 주문 ${os.length}건` : o.name, start, end, guess: rs.every((r) => r.guess), color: c?.color ?? '#8c2f3c', coName: (c?.name ?? '').replace(/\s*\(.*\)\s*$/, '') };
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, teamF, companies, nq, view]);
  // ○ 팔렛트 작업: 매주 토요일 — 패킹이 끝나는 주의 토요일에 (업체마다 원 하나)
  //   팔렛트 작업을 아직 안 했는데 그 토요일이 지났으면 → 이번 주 토요일로 계속 넘김 (끝낼 때까지 매주 밀림 · carried 에 원래 토요일)
  const { palletByDay, carried } = useMemo(() => {
    const m = new Map<string, Map<string, typeof bars>>();
    const carried = new Map<string, string>();
    const t = iso(new Date());
    const thisSat = addDays(t, 6 - new Date(`${t}T00:00:00`).getDay());
    for (const b of bars) {
      if (b.box) continue; // 박스 포장은 팔렛트 작업 없음
      const fin = b.doneAt ?? b.end; // 실제로 끝난 날이 있으면 그 주 토요일
      const dow = new Date(`${fin}T00:00:00`).getDay();
      let sat = addDays(fin, 6 - dow);
      // 넘기는 건: API 가 '팔렛트 작업 전' 이라고 알려 준 것(approvedKnown) 중 아직 출고 안 된 것만 (예전 · 모르는 건 그 주에 그대로)
      if (!b.approved && b.approvedKnown && !b.os.every((o) => o.shipped) && sat < thisSat) {
        carried.set(b.key, sat);
        sat = thisSat;
      }
      const byCo = m.get(sat) ?? new Map<string, typeof bars>();
      const ck = `${b.o.team}|${b.o.companyId ?? ''}`;
      byCo.set(ck, [...(byCo.get(ck) ?? []), b]);
      m.set(sat, byCo);
    }
    return { palletByDay: m, carried };
  }, [bars]);
  // 묶음 크기 (조 + 묶음마다 주문 수) — 목록에서 '묶음 N건 중 M건'
  const bundleSize = useMemo(() => {
    const m = new Map<string, { name: string; n: number }>();
    for (const o of orders) {
      if (!o.bundle) continue;
      const k = `${o.team}|${o.bundle.id}`;
      m.set(k, { name: o.bundle.name || '묶음', n: (m.get(k)?.n ?? 0) + 1 });
    }
    return m;
  }, [orders]);
  /** 줄들을 묶음끼리 모아서: [묶음 정보 | null, 줄들][] (묶음 아닌 건 하나씩) */
  const byBundle = <B extends { o: T; os: T[]; key: string }>(list: B[]) => {
    const out: { b: { name: string; n: number; has: number } | null; items: B[] }[] = [];
    const at = new Map<string, number>();
    for (const x of list) {
      const id = x.os.every((o) => o.bundle?.id === x.o.bundle?.id) ? x.o.bundle?.id : undefined;
      if (!id) {
        out.push({ b: null, items: [x] });
        continue;
      }
      const k = `${x.o.team}|${id}`;
      if (!at.has(k)) {
        at.set(k, out.length);
        out.push({ b: { ...(bundleSize.get(k) ?? { name: '묶음', n: 0 }), has: 0 }, items: [] });
      }
      const g = out[at.get(k)!];
      g.items.push(x);
      g.b!.has += x.os.length;
    }
    return out;
  };
  const [palPick, setPalPick] = useState<string | null>(null);
  const [loadPick, setLoadPick] = useState<string | null>(null); // 누른 날짜의 '패킹 중' 목록
  const [backTo, setBackTo] = useState<{ kind: 'load' | 'pal'; d: string } | null>(null); // 주문 상세 ← 로 돌아갈 목록

  const today = iso(new Date());
  const days14 = Array.from({ length: 14 }, (_, i) => addDays(from, i));
  const days28 = Array.from({ length: 28 }, (_, i) => addDays(from, i));
  // 날짜마다 패킹 중인 덩어리 (바쁜 정도)
  // 패킹 중: 시작 ~ 패킹완료일 (지연이면 오늘까지 · 완료면 빠짐)
  const loadOf = (d: string) => bars.filter((b) => !b.done && b.start <= d && (b.end >= d || (b.delay > 0 && d <= today)));
  const delayed = bars.filter((b) => b.delay > 0);
  const maxLoad = Math.max(1, ...days14.map((d) => loadOf(d).length));
  // ★ 관리부 출고일
  //   묶음이면 묶음 하나 = 별 하나 (안의 주문은 같이)
  type Ship = { key: string; o: T; os: T[]; name: string };
  const shipByDay = useMemo(() => {
    const byKey = new Map<string, Ship & { day: string }>();
    for (const o of orders) {
      if (teamF && o.team !== teamF) continue;
      if (!hit(o)) continue;
      const s = shipOf(o).slice(0, 10);
      if (!s) continue;
      const k = `${s}|${o.team}|${o.bundle ? `b:${o.bundle.id}` : o.id}`;
      const cur = byKey.get(k);
      if (cur) cur.os.push(o);
      else byKey.set(k, { key: k, day: s, o, os: [o], name: o.bundle ? o.bundle.name || '묶음' : o.name });
    }
    const m = new Map<string, Ship[]>();
    for (const x of byKey.values()) m.set(x.day, [...(m.get(x.day) ?? []), x]);
    return m;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, teamF, nq, companies]);
  const [shipPick, setShipPick] = useState<string | null>(null); // 누른 날짜의 ★ 목록

  // 고치기: 관리자는 모두 · 조원은 자기 조 주문만 / 팀장님 · 이사님 · 무역사무 · IT 검토용은 보기만
  const canPallet = !access.auditor; // 팔렛트 완료: 모두 (IT 검토용 계정만 빼고)
  const isAdmin = !access.auditor && (access.role === 'admin' || access.role === null); // 실제 완료일 고치기: 관리자 화면일 때만 ('일반 유저로 보기' · 무역사무 · 조원은 보기만)
  const canEdit = (o: T) => !access.auditor && (access.role === 'admin' || access.role === null || (access.role === 'member' && o.team === access.team));
  // 관리자: 옛날 주문을 '끝낸 걸로' (수동 완료 — 이 페이지에서 빠짐 · 주문 관리 ⋯ 에서 '수동 완료 취소' 로 되돌림)
  const closeOrders = async (os: T[]) => {
    if (!os.length) return;
    setPatched((p) => ({ ...p, ...Object.fromEntries(os.map((o) => [`${o.team}|${o.id}`, { ...o, closed: true } as T])) }));
    if (DATA_MODE === 'local') {
      for (const t of TEAMS) {
        const key = t === '2' ? 'global-dashboard:v3' : `global-dashboard:v3:t${t}`;
        const ids = new Set(os.filter((o) => o.team === t).map((o) => o.id));
        if (!ids.size) continue;
        const all = JSON.parse(localStorage.getItem(key) ?? '{}');
        all.orders = (all.orders ?? []).map((x: Order) => (ids.has(x.id) ? { ...x, closed: true } : x));
        localStorage.setItem(key, JSON.stringify(all));
      }
      return;
    }
    try {
      await Promise.all(os.map((o) => updateDoc(doc(db, physName('orders', o.team), o.id), { closed: true })));
    } catch (e) {
      alert(`저장하지 못했어요: ${(e as Error).message}`);
    }
  };
  const save = async (o: T, patch: { packing?: string | null; acceptDate?: string | null; packDoneOn?: string | null; palletDoneOn?: string | null }) => {
    const next = { ...o } as T;
    if ('palletDoneOn' in patch) next.palletDoneOn = patch.palletDoneOn || undefined;
    if ('packDoneOn' in patch) next.packDoneOn = patch.packDoneOn || undefined;
    if ('packing' in patch) next.packing = patch.packing || undefined;
    if ('acceptDate' in patch) next.acceptDate = patch.acceptDate || undefined;
    setPatched((p) => ({ ...p, [`${o.team}|${o.id}`]: next }));
    if (DATA_MODE === 'local') {
      const key = o.team === '2' ? 'global-dashboard:v3' : `global-dashboard:v3:t${o.team}`;
      const all = JSON.parse(localStorage.getItem(key) ?? '{}');
      all.orders = (all.orders ?? []).map((x: Order) => (x.id === o.id ? { ...x, packing: next.packing, acceptDate: next.acceptDate, packDoneOn: next.packDoneOn, palletDoneOn: next.palletDoneOn } : x));
      localStorage.setItem(key, JSON.stringify(all));
      return;
    }
    const upd: Record<string, string | ReturnType<typeof deleteField>> = {};
    if ('packing' in patch) upd.packing = patch.packing || deleteField();
    if ('acceptDate' in patch) upd.acceptDate = patch.acceptDate || deleteField();
    if ('packDoneOn' in patch) upd.packDoneOn = patch.packDoneOn || deleteField();
    if ('palletDoneOn' in patch) upd.palletDoneOn = patch.palletDoneOn || deleteField();
    try {
      await updateDoc(doc(db, physName('orders', o.team), o.id), upd);
    } catch (e) {
      setPatched((p) => {
        const x = { ...p };
        delete x[`${o.team}|${o.id}`];
        return x;
      });
      alert(`저장하지 못했어요: ${(e as Error).message}\n(서버 규칙을 새로 올렸는지 확인해 주세요 — deploy.bat)`);
    }
  };

  // 접수일을 바꾸면 줄 이름(key)이 바뀜 → 같은 주문이 들어간 줄로 따라가서 창이 사라지지 않게
  const selIds = useRef<string[]>([]);
  const sel = pick ? bars.find((b) => b.key === pick) ?? bars.find((b) => b.os.some((o) => selIds.current.includes(`${o.team}|${o.id}`))) ?? null : null;
  if (sel) selIds.current = sel.os.map((o) => `${o.team}|${o.id}`);
  const loading = [t1, t2, t3].some((s) => !s.ready) && !orders.length;
  // 사람마다 숫자가 달라지는 경우를 화면에 알림: 어떤 조를 못 읽음 / 아직 불러오는 중 / 서버와 못 맞춤 (이 기기 저장본)
  const failed = TEAMS.filter((t) => spaces[t].error);
  const waiting = TEAMS.filter((t) => !spaces[t].ready);
  const stale = TEAMS.filter((t) => spaces[t].ready && !spaces[t].error && spaces[t].stale);
  return (
    <div className="page">
      <div className="page-head">
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="pk-title-row">
            <h1>{title}</h1>
            {DATA_MODE === 'firestore' && (access.role === 'admin' || access.realRole === 'admin') && !access.auditor && <PackSyncButton />}
          </div>
          <p className="muted">1~3조 ERP 등록 주문 (업체 + 실주문 일자별). 위 2주 보드는 날마다 패킹 중인 양 · 그날 패킹 완료 · ★ 관리부 출고 · ○ 토요일 팔렛트 작업 (박스 포장은 빠짐), 아래는 업체별 일정이에요. 패킹완료일이 없으면 주문일자 + 14일로 연하게. 패킹리스트 등록 · 최종승인은 회사 API 로 평일 · 토요일 1시간마다 확인해요.</p>
        </div>
      </div>
      {tabs}
      <div className="card toolbar pk-toolbar">
        <span className="seg">
          <button onClick={() => setFrom(addDays(from, -7))} aria-label="앞 주">
            ‹
          </button>
          <button className={from === thisSun ? 'on' : ''} onClick={() => setFrom(thisSun)} title="이번 주로">
            {md(from)} ~ {md(addDays(from, 13))}
          </button>
          <button onClick={() => setFrom(addDays(from, 7))} aria-label="다음 주">
            ›
          </button>
        </span>
        <span className="seg">
          <button className={view === 'cal' ? 'on' : ''} onClick={() => setView('cal')}>
            📅 달력
          </button>
          <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')} title="주문마다 패킹 · 팔렛트 · 출고가 됐는지 한 줄씩">
            📋 주문별 상태
          </button>
        </span>
        <select value={teamF} onChange={(e) => setTeamF(e.target.value)}>
          <option value="">조 전체</option>
          {TEAMS.map((t) => (
            <option key={t} value={t}>
              {t}조
            </option>
          ))}
        </select>
        <input className="search pk-search" placeholder="🔍 주문 · 업체 · 매장코드 · 수출번호 · 주문일" value={q} onChange={(e) => setQ(e.target.value)} />
        {nq && <span className="muted small">{bars.length}줄</span>}
        <span className="pk-legend small">
          <span>
            <i className="pk-lg-real" /> 패킹완료일 적힘
          </span>
          <span>
            <i className="pk-lg-guess" /> 패킹완료일 없음 (주문일자 + 14일 · 연하게)
          </span>
        </span>
      </div>
      {!loading && (failed.length > 0 || waiting.length > 0 || stale.length > 0) && (
        <p className="pk-sync-warn">
          {failed.length > 0 && <>⚠ {failed.join(' · ')}조 주문을 못 읽었어요 — 그 조는 빠진 숫자예요 (새로고침 · 계속되면 관리자에게) </>}
          {waiting.length > 0 && <>⏳ {waiting.join(' · ')}조 불러오는 중 — 숫자가 아직 다 안 찼어요 </>}
          {stale.length > 0 && <>📴 {stale.join(' · ')}조는 서버와 아직 못 맞췄어요 (이 기기에 저장된 예전 것) — 인터넷 확인 · 새로고침</>}
        </p>
      )}
      {loading ? (
        <p className="muted small">불러오는 중…</p>
      ) : view === 'list' ? (
        (() => {
          // 팔렛트 토요일 (넘어온 건 이번 주 토요일)
          const satOf = new Map<string, string>();
          for (const [sat, byCo] of palletByDay) for (const g of byCo.values()) for (const b of g) satOf.set(b.key, sat);
          const rows = bars.map((b) => {
            const shipDays = b.os.map((o) => shipOf(o).slice(0, 10));
            // 출고: 출고 체크 했거나 관리부 출고일이 오늘 · 지난 날 (앞으로의 날짜는 '예정' — 아직 출고 전)
            const out = (o: Order) => o.shipped || (!!shipOf(o) && shipOf(o).slice(0, 10) <= today);
            const shippedAll = b.os.every(out);
            const shippedSome = !shippedAll && b.os.some(out);
            const planDay = !shippedAll ? shipDays.filter((d) => d > today).sort()[0] : undefined;
            const shipDay = shippedAll ? shipDays.filter(Boolean).sort().at(-1) : undefined;
            const palDone = b.box || b.approved;
            const st = shippedAll ? 'ship-done' : !b.done ? 'pack' : !palDone ? 'pal' : 'ship';
            return { b, shippedAll, shippedSome, shipDay, planDay, palDone, st, sat: satOf.get(b.key) };
          });
          const order = { pack: 0, pal: 1, ship: 2, 'ship-done': 3 } as const;
          const shownRows = rows
            .filter((r) => (stage === 'all' ? true : stage === 'todo' ? r.st !== 'ship-done' : stage === 'late' ? r.b.delay > 0 : r.st === stage))
            .sort((a, z) => (nq ? z.b.start.localeCompare(a.b.start) : 0) || order[a.st as keyof typeof order] - order[z.st as keyof typeof order] || (a.b.doneAt ?? a.b.end).localeCompare(z.b.doneAt ?? z.b.end) || a.b.o.team.localeCompare(z.b.o.team));
          const cnt = (k: string) => rows.filter((r) => (k === 'todo' ? r.st !== 'ship-done' : k === 'late' ? r.b.delay > 0 : r.st === k)).length;
          const byKey = new Map(rows.map((r) => [r.b.key, r]));
          const pills = (r: (typeof rows)[number]) => {
            const b = r.b;
            const fin = b.os.map((o) => o.palletDoneOn || (o.finalApproved ? o.finalApprovedAt : '') || '').filter(Boolean).sort().at(-1);
            return (
              <>
                <span className="psc-p">
                  <small>패킹</small>
                  {b.done ? (
                    <span className="ps ok">✓ {b.doneAt ? md(b.doneAt) : '완료'}</span>
                  ) : b.delay ? (
                    <span className="ps bad" title={`예정 ${md(b.end)}`}>⚠ {b.delay}일 늦음</span>
                  ) : (
                    <span className={`ps wait ${b.guess ? 'guess' : ''}`} title={b.guess ? '패킹완료일 없음 — 주문일 + 14일' : ''}>
                      ⏳ {md(b.end)}
                      {b.guess ? '?' : ''}
                    </span>
                  )}
                </span>
                <span className="psc-p">
                  <small>팔렛트</small>
                  {b.box ? (
                    <span className="ps na">박스 포장</span>
                  ) : b.approved ? (
                    <span className="ps ok">✓ {fin ? md(String(fin).slice(0, 10)) : '완료'}</span>
                  ) : (
                    <span className={`ps ${b.done ? 'now' : 'wait'}`}>
                      ○ {r.sat ? `${md(r.sat)}(토)` : '대기'}
                      {carried.has(b.key) ? ' ↪' : ''}
                    </span>
                  )}
                </span>
                <span className="psc-p">
                  <small>출고</small>
                  {r.shippedAll ? <span className="ps ok">★ {r.shipDay ? md(r.shipDay) : '완료'}</span> : r.shippedSome ? <span className="ps now">일부</span> : r.planDay ? <span className="ps na" title="관리부 출고일 (예정)">{md(r.planDay)} 예정</span> : <span className="ps na">-</span>}
                </span>
              </>
            );
          };
          return (
            <section className="card ps-card">
              <div className="ps-tabs seg">
                {(
                  [
                    ['todo', '아직 안 끝난 것'],
                    ['late', '⚠ 지연 건'],
                    ['pack', '📦 패킹 전'],
                    ['pal', '○ 팔렛트 전'],
                    ['ship', '★ 출고 전'],
                    ['all', '전체 (출고 끝난 것도)'],
                  ] as const
                ).map(([k, l]) => (
                  <button key={k} className={stage === k ? 'on' : ''} onClick={() => setStage(k)}>
                    {l}
                    {k !== 'all' && <small> {cnt(k)}</small>}
                  </button>
                ))}
              </div>
              {isAdmin &&
                (() => {
                  // 주문일이 2달 넘게 지났는데 아직 출고 안 된 것 (옛날 주문을 불러와서 남은 것)
                  const cut = addDays(iso(new Date()), -60);
                  const old = rows.filter((r) => r.st !== 'ship-done' && r.b.start < cut);
                  return old.length ? (
                    <p className="ps-old small">
                      🗂 주문일이 2달 넘게 지났는데 출고 안 된 줄 <b>{old.length}줄</b> (주문 {old.reduce((t, r) => t + r.b.os.length, 0)}건)
                      <button
                        className="small"
                        onClick={() => {
                          const os = old.flatMap((r) => r.b.os);
                          if (confirm(`주문일이 2달 넘은 미출고 주문 ${os.length}건을 모두 끝낸 걸로 할까요?\n이 페이지에서 빠지고, 주문 관리에서는 완료로 보여요 (주문 ⋯ › 수동 완료 취소로 되돌릴 수 있어요).`)) void closeOrders(os);
                        }}
                      >
                        모두 끝낸 걸로
                      </button>
                      <span className="muted">· 관리자만 보여요 · 줄마다 오른쪽 '끝냄'도 있어요</span>
                    </p>
                  ) : null;
                })()}
              <p className="muted small" style={{ margin: '6px 0' }}>
                조 → 업체 카드 · 업체 + 실주문 일자마다 한 줄 · 묶음은 상자로 모아요 · 줄을 누르면 주문 상세 · ⏳ 날짜 뒤 ? 는 패킹완료일이 없어 주문일+14일. 위 검색칸으로 주문 · 업체 · 매장코드 · 수출번호를 찾으면 그 줄만 나와요.
              </p>
              {(() => {
                // 조 → 업체 카드 (업체 안: 묶음은 상자 · 아닌 건 한 줄씩)
                const teams = [...new Set(shownRows.map((r) => r.b.o.team))].sort();
                if (!shownRows.length) return <p className="muted small">{nq ? '찾는 주문이 없어요.' : '해당하는 주문이 없어요.'}</p>;
                const line = (b: (typeof shownRows)[number]['b'], inB: boolean) => {
                  const r = byKey.get(b.key)!;
                  return (
                    <div key={b.key} className={`psc-row ${inB ? 'in-b' : ''} ${r.st === 'ship-done' ? 'fin' : ''}`} role="button" tabIndex={0} onClick={() => setPick(b.key)} onKeyDown={(e) => e.key === 'Enter' && setPick(b.key)}>
                      <div className="psc-row-h">
                        <b>
                          {md(b.start)} 주문 {b.os.length}건
                        </b>
                        {isAdmin && (
                          <button
                            className="link small psc-close"
                            title="이 줄 주문을 끝낸 걸로 (수동 완료) — 이 페이지에서 빠져요 · 주문 관리 ⋯ 에서 되돌릴 수 있어요"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (confirm(`${b.coName} · ${md(b.start)} 주문 ${b.os.length}건을 끝낸 걸로 할까요?\n(${b.os.map((o) => o.name).join(', ')})`)) void closeOrders(b.os);
                            }}
                          >
                            끝냄
                          </button>
                        )}
                      </div>
                      <div className="psc-os muted small" title={b.os.map((o) => o.name).join(' · ')}>
                        {b.os.map((o) => o.name).join(' · ')}
                      </div>
                      <div className="psc-pills">{pills(r)}</div>
                    </div>
                  );
                };
                return teams.map((t) => {
                  const tr = shownRows.filter((r) => r.b.o.team === t);
                  const cos = [...new Set(tr.map((r) => r.b.o.companyId ?? ''))];
                  return (
                    <div key={t} className="psc-team">
                      <div className="psc-team-h">
                        {t}조 <span className="muted small">{cos.length}개 업체 · {tr.length}줄</span>
                      </div>
                      <div className="psc-grid">
                        {cos.map((cid) => {
                          const cr = tr.filter((r) => (r.b.o.companyId ?? '') === cid);
                          const f = cr[0].b;
                          const late = cr.filter((r) => r.b.delay > 0).length;
                          return (
                            <section key={cid} className="psc-card" style={{ '--c': f.color } as CSSProperties}>
                              <div className="psc-card-h">
                                <i className="ps-dot" />
                                <b>{f.coName || '업체 없음'}</b>
                                <span className="muted small">{cr.length}줄</span>
                                {late > 0 && <span className="ps bad">⚠ 늦음 {late}</span>}
                              </div>
                              {byBundle(cr.map((r) => r.b)).map((grp, gi) =>
                                grp.b ? (
                                  <div key={`b${gi}`} className="psc-bundle">
                                    <div className="psc-bundle-h small">
                                      📦 <b>{grp.b.name}</b> <span className="muted">· 묶음 {grp.b.n}건 중 {grp.b.has}건</span>
                                    </div>
                                    {grp.items.map((b) => line(b, true))}
                                  </div>
                                ) : (
                                  line(grp.items[0], false)
                                ),
                              )}
                            </section>
                          );
                        })}
                      </div>
                    </div>
                  );
                });
              })()}
            </section>
          );
        })()
      ) : (
        <>
          {nq && (
            <p className="pk-find-hint">
              🔎 '{q.trim()}' 찾은 주문 {bars.length}건 — 달력은 이 2주만 보여요.{' '}
              <button className="primary small" onClick={() => setView('list')}>
                📋 주문별 상태에서 지난 주문까지 (패킹 · 팔렛트 · 출고 날짜)
              </button>
            </p>
          )}
          {/* 위: 2주 보드 */}
          <div className="pb-board">
            {[0, 1].map((w) => (
              <div key={w} className="pb-week">
                <div className="pb-week-h">{w === 0 && from === thisSun ? '이번 주' : w === 1 && from === thisSun ? '다음 주' : `${md(days14[w * 7])} 주`}</div>
                <div className="pb-days">
                  {days14.slice(w * 7, w * 7 + 7).map((d) => {
                    const load = loadOf(d);
                    const krw = load.reduce((a, b) => a + b.krw, 0);
                    // ✓ 패킹 완료: 실제로 끝난 날(지연됐던 것도 그날로) · 아직이면 패킹완료일
                    const ends = bars.filter((b) => !b.inbound && (b.doneAt ?? b.end) === d);
                    const ins = bars.filter((b) => b.inbound && b.end === d); // 📥 패킹 후 입고
                    const ships = shipByDay.get(d) ?? [];
                    const pals = dowOf(d) === 6 ? [...(palletByDay.get(d)?.values() ?? [])] : [];
                    const dow = dowOf(d);
                    return (
                      <div key={d} className={`pb-day ${d === today ? 'today' : ''} ${d < today ? 'past' : ''} ${dow === 0 ? 'sun' : dow === 6 ? 'sat' : ''}`} style={{ '--load': load.length / maxLoad } as CSSProperties}>
                        <div className="pb-head">
                          <b>{md(d)}</b> <span>{WEEK[dow]}</span>
                          {/* ★ 관리부 출고: 날짜 옆 */}
                          {ships.length > 0 && (
                            <button className="pk-star" onClick={() => setShipPick(d)} title={`관리부 출고 ${ships.length}건\n${ships.map((x) => `${(companies.get(x.o.companyId ?? '')?.name ?? '').replace(/\s*\(.*\)\s*$/, '')} · ${x.name}`).join('\n')}`}>
                              {ships.slice(0, 4).map((x, k) => (
                                <i key={k} style={{ color: companies.get(x.o.companyId ?? '')?.color ?? '#c0392b' }}>
                                  ★
                                </i>
                              ))}
                              {ships.length > 4 && <small>+{ships.length - 4}</small>}
                            </button>
                          )}
                        </div>
                        {/* 패킹 중: 누르면 무엇을 패킹하는지 */}
                        <button className={`pb-load ${load.length ? '' : 'none'}`} disabled={!load.length} onClick={() => setLoadPick(d)} title={load.length ? '눌러서 무엇을 패킹하는지 보기' : ''}>
                          <span className="pb-load-h">📦 패킹 중</span>
                          {load.length ? (
                            <span>
                              <b>{load.length}</b>건{krw ? <span className="muted"> · ₩{won(krw)}</span> : null}
                            </span>
                          ) : (
                            <span className="muted">없음</span>
                          )}
                        </button>
                        {/* ⚠ 지연 (오늘 카드에만): 패킹완료일이 지났는데 패킹리스트 등록 안 됨 */}
                        {d === today && delayed.length > 0 && (
                          <div className="pb-delay">
                            <span className="pb-sec-h">⚠ 지연 {delayed.length}건</span>
                            {delayed.map((b) => (
                              <button key={b.key} className="pb-chip delay" style={{ '--c': b.color } as CSSProperties} onClick={() => setPick(b.key)} title={`${b.o.team}조 · ${b.coName} · ${dot(b.start)} 주문 ${b.os.length}건\n패킹완료일 ${dot(b.end)} → ${b.delay}일 지남`}>
                                {b.coName} +{b.delay}일
                              </button>
                            ))}
                          </div>
                        )}
                        {ends.length > 0 && (
                          <div className="pb-done">
                            <span className="pb-sec-h">✓ 패킹 완료</span>
                            {ends.map((b) => (
                              <button key={b.key} className={`pb-chip ${b.guess ? 'guess' : ''} ${b.done ? 'ok' : ''} ${b.delay ? 'late' : ''}`} style={{ '--c': b.color } as CSSProperties} onClick={() => setPick(b.key)} title={`${b.o.team}조 · ${b.coName} · ${dot(b.start)} 주문 ${b.os.length}건${b.krw ? ` · ₩${b.krw.toLocaleString()}` : ''}${b.guess ? '\n패킹완료일 없음 (예상)' : ''}${b.done ? '\n✓ 패킹리스트 등록됨' : ''}${b.delay ? `\n⚠ ${b.delay}일 지연` : ''}`}>
                                {b.done ? '✓ ' : b.delay ? '⚠ ' : ''}
                                {b.coName} {b.os.length}건
                                {b.lateBy > 0 && <small className="pb-late"> +{b.lateBy}일 늦게</small>}
                              </button>
                            ))}
                          </div>
                        )}
                        {ins.length > 0 && (
                          <div className="pb-done pb-in">
                            <span className="pb-sec-h">📥 입고</span>
                            {ins.map((b) => (
                              <button key={b.key} className={`pb-chip ${b.guess ? 'guess' : ''} ${b.done ? 'ok' : ''}`} style={{ '--c': b.color } as CSSProperties} onClick={() => setPick(b.key)} title={`${b.o.team}조 · ${b.coName} · ${dot(b.start)} 주문 ${b.os.length}건 · 패킹 후 입고${b.krw ? ` · ₩${b.krw.toLocaleString()}` : ''}${b.done ? '\n✓ 패킹리스트 등록됨' : ''}`}>
                                {b.done ? '✓ ' : ''}
                                {b.coName} {b.os.length}건
                              </button>
                            ))}
                          </div>
                        )}
                        {/* ○ 팔렛트 작업 (토요일): 카드 아래 띠 */}
                        {pals.length > 0 && (
                          <button className="pb-pal" onClick={() => setPalPick(d)} title={pals.map((g) => `${g[0].coName} ${g.reduce((a, b) => a + b.os.length, 0)}건`).join('\n')}>
                            <span className="pb-pal-h">팔렛트 작업</span>
                            <span className="pb-pal-dots">
                              {pals.slice(0, 6).map((g) => (
                                // 최종승인(팔렛트 작업 끝)이면 채운 원
                                <i key={g[0].key} className={g.every((b) => b.approved) ? 'fill' : ''} style={{ borderColor: g[0].color, background: g.every((b) => b.approved) ? g[0].color : undefined }} />
                              ))}
                            </span>
                            <b>{pals.some((g) => g.some((b) => b.approvedKnown)) ? `${pals.filter((g) => g.every((b) => b.approved)).length}/${pals.length} 완료` : `${pals.length}곳`}</b>
                            {pals.some((g) => g.some((b) => carried.has(b.key))) && <span className="pk-carried" title="지난 토요일에 팔렛트 작업을 못 해서 이번 주로 넘어온 것">↪ {pals.flat().filter((b) => carried.has(b.key)).length}건 넘어옴</span>}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* 아래: 업체별 일정 (4주) */}
          {(() => {
            const last = days28[27];
            // 지연이면 패킹완료일이 지나도 계속
            const rows = bars
              .filter((b) => b.start <= last && (b.gEnd >= from || b.delay > 0))
              // 순서: ⚠ 지연 (많이 늦은 순) → 오늘 패킹 중 (빨리 끝나는 순) → 나중에 시작 (빨리 시작하는 순) → 끝난 곳 (최근 끝난 순)
              .sort((a, b) => {
                const rank = (x: typeof a) => (x.delay > 0 ? 0 : !x.done && x.start <= today && x.end >= today ? 1 : !x.done && x.start > today ? 2 : x.done ? 4 : 3);
                const ra = rank(a);
                const rb = rank(b);
                if (ra !== rb) return ra - rb;
                if (ra === 0) return b.delay - a.delay;
                if (ra === 1) return a.end.localeCompare(b.end) || a.coName.localeCompare(b.coName, 'ko');
                if (ra === 2) return a.start.localeCompare(b.start) || a.coName.localeCompare(b.coName, 'ko');
                return b.gEnd.localeCompare(a.gEnd) || a.coName.localeCompare(b.coName, 'ko');
              });
            return (
              <div className="card pg">
                <div className="pg-title">
                  <b>업체별 일정</b> <span className="muted small">4주 · 업체 + 실주문 일자마다 한 줄 · 누르면 날짜 고치기</span>
                </div>
                <div className="pg-scroll">
                  <div className="pg-grid" style={{ '--n': 28 } as CSSProperties}>
                    <div className="pg-label pg-hcell" />
                    {days28.map((d) => {
                      const dow = dowOf(d);
                      return (
                        <div key={d} className={`pg-hcell ${dow === 0 ? 'sun wk' : dow === 6 ? 'sat' : ''} ${d === today ? 'today' : ''}`}>
                          {Number(d.slice(8)) === 1 || d === from ? <small>{Number(d.slice(5, 7))}월</small> : null}
                          {Number(d.slice(8))}
                        </div>
                      );
                    })}
                    {rows.map((b, ri) => {
                      const gr = ri + 2; // 1줄 = 날짜 머리
                      const s0 = b.start < from ? from : b.start;
                      const e0 = b.gEnd > last ? last : b.gEnd;
                      const c0 = days28.indexOf(s0);
                      const c1 = days28.indexOf(e0);
                      return (
                        <div key={b.key} className="pg-row" onClick={() => setPick(b.key)}>
                          <div className="pg-label" style={{ gridRow: gr }} title={`${b.o.team}조 · ${b.coName}`}>
                            <span className="dot" style={{ background: b.color }} />
                            <b>{b.coName}</b>
                            <span className="muted small">
                              {b.o.team}조 · {md(b.start)} 주문 {b.os.length}건
                            </span>
                          </div>
                          {days28.map((d, ci) => (
                            <div key={d} className={`pg-cell ${dowOf(d) === 0 ? 'wk' : ''} ${d === today ? 'today' : ''}`} style={{ gridRow: gr, gridColumn: ci + 2 }} />
                          ))}
                          {b.gEnd >= from && (
                          <div
                            className={`pg-bar ${b.guess && !b.done ? 'guess' : ''} ${b.start < from ? 'cut-l' : ''} ${b.gEnd > last ? 'cut-r' : ''}`}
                            style={{ '--c': b.color, gridColumn: `${c0 + 2} / ${c1 + 3}`, gridRow: gr } as CSSProperties}
                            title={`${dot(b.start)} → 패킹 ${dot(b.end)}${b.guess ? ' (패킹완료일 없음 · 예상)' : ''}${b.done ? ` · ✓ 패킹리스트 등록됨${b.gEnd !== b.end ? ` (${dot(b.gEnd)}까지 끝남)` : ''}` : ''}`}
                          >
                            <span>
                              {b.done ? '✓ ' : ''}
                              {md(b.gEnd)}
                            </span>
                          </div>
                          )}
                          {/* ⚠ 지연 꼬리: 패킹완료일 다음 날 ~ 오늘 */}
                          {b.delay > 0 && b.end < last && (() => {
                            const ds = days28.indexOf(addDays(b.end, 1) < from ? from : addDays(b.end, 1));
                            const de = days28.indexOf(today > last ? last : today);
                            return ds >= 0 && de >= ds ? (
                              <div className="pg-delay" style={{ gridColumn: `${ds + 2} / ${de + 3}`, gridRow: gr }} title={`⚠ ${b.delay}일 지연 (패킹리스트 미등록)`}>
                                +{b.delay}일
                              </div>
                            ) : null;
                          })()}
                        </div>
                      );
                    })}
                    {!rows.length && <p className="muted small pg-empty">이 4주에 걸친 주문이 없어요.</p>}
                  </div>
                </div>
              </div>
            );
          })()}
        </>
      )}
      {loadPick && (
        <Modal title={`📦 패킹 중 · ${dot(loadPick)} (${WEEK[dowOf(loadPick)]})`} onClose={() => setLoadPick(null)}>
          <ul className="pk-ships">
            {byBundle(
              loadOf(loadPick)
                // 1조 → 2조 → 3조, 같은 조 안에서는 패킹이 빨리 끝나는 순
                .sort((a, b) => a.o.team.localeCompare(b.o.team) || a.end.localeCompare(b.end)),
            ).map((grp, gi) => {
              const one = (b: (typeof grp.items)[number], inBundle: boolean) => (
                <li key={b.key} className={inBundle ? 'pk-in-bundle' : ''}>
                  <span className="pk-pal-dot" style={{ borderColor: b.color, background: b.color }} />
                  <div>
                    <button className="link" onClick={() => (setBackTo({ kind: 'load', d: loadPick }), setLoadPick(null), setPick(b.key))}>
                      <b>{inBundle ? `${md(b.start)} 주문 ${b.os.length}건` : `${b.o.team}조 · ${b.coName} · ${md(b.start)} 주문 ${b.os.length}건`}</b>
                    </button>
                    <div className="muted small">
                      {dot(b.start)} → 패킹 {dot(b.end)}
                      {b.guess ? ' (예상)' : ''}
                      {b.krw ? ` · ₩${b.krw.toLocaleString()}` : ''}
                    </div>
                    <div className="muted small">{b.os.map((o) => o.name).join(' · ')}</div>
                  </div>
                </li>
              );
              if (!grp.b) return one(grp.items[0], false);
              const f = grp.items[0];
              const krw = grp.items.reduce((t, x) => t + (x.krw ?? 0), 0);
              return (
                <li key={`bd-${gi}-${f.key}`} className="pk-bundle-box" style={{ borderLeftColor: f.color }}>
                  <div className="pk-bundle-top">
                    <span>
                      📦 <b>{grp.b.name}</b>
                    </span>
                    <span className="muted small">
                      {f.o.team}조 · {f.coName} · 묶음 {grp.b.n}건 중 {grp.b.has}건{krw ? ` · ₩${krw.toLocaleString()}` : ''}
                    </span>
                  </div>
                  <ul className="pk-ships pk-bundle-items">{grp.items.map((b) => one(b, true))}</ul>
                </li>
              );
            })}
          </ul>
        </Modal>
      )}
      {palPick && (
        <Modal title={`○ 팔렛트 작업 · ${dot(palPick)} (토)`} onClose={() => setPalPick(null)}>
          <p className="muted small" style={{ marginTop: 0 }}>
            이번 주에 패킹이 끝나는 업체예요 (팔렛트 작업은 매주 토요일). 지난 토요일에 못 한 건 이번 주로 넘어와요 (↪).
          </p>
          <ul className="pk-ships">
            {[...(palletByDay.get(palPick)?.values() ?? [])].map((g) => (
              <li key={g[0].key}>
                {/* 팔렛트 작업 끝났으면(최종승인 · 직접 완료) 칠한 원 */}
                <span className="pk-pal-dot" style={{ borderColor: g[0].color, background: g.every((b) => b.approved) ? g[0].color : undefined }} title={g.every((b) => b.approved) ? '팔렛트 작업 완료' : '팔렛트 작업 전'} />
                <div>
                  <b>
                    {g[0].o.team}조 · {g[0].coName}
                  </b>
                  {byBundle(g).map((grp, gi) => (
                    <div key={grp.items[0].key + gi} className={grp.b ? 'pk-bundle' : ''}>
                      {grp.b && (
                        <div className="pk-bundle-h small" title="같이 출고로 묶인 주문 (주문 관리 묶음)">
                          📦 <b>{grp.b.name}</b> · 묶음 {grp.b.n}건 중 {grp.b.has}건
                        </div>
                      )}
                      {grp.items.map((b) => (
                        <div key={b.key} className="small">
                          <button className="link small" onClick={() => (setBackTo({ kind: 'pal', d: palPick }), setPalPick(null), setPick(b.key))}>
                            {dot(b.start)} 주문 {b.os.length}건 → 패킹 {dot(b.end)}
                            {b.guess ? ' (예상)' : ''}
                            {b.approved ? ' · ✓ 팔렛트 완료' : ''}
                          </button>
                          {carried.has(b.key) && <span className="pk-carried" title="그 주 토요일에 팔렛트 작업을 못 해서 이번 주로 넘어왔어요 (끝낼 때까지 매주 넘어가요)"> ↪ {dot(carried.get(b.key))}에서 넘어옴</span>}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {shipPick && (
        <Modal title={`★ 관리부 출고 · ${dot(shipPick)}`} onClose={() => setShipPick(null)}>
          <ul className="pk-ships">
            {(shipByDay.get(shipPick) ?? []).map((x) => {
              const c = companies.get(x.o.companyId ?? '');
              return (
                <li key={x.key}>
                  <span className="pk-ship-star" style={{ color: c?.color ?? '#c0392b' }}>
                    ★
                  </span>
                  <div>
                    <b>
                      {x.o.team}조 · {(c?.name ?? '').replace(/\s*\(.*\)\s*$/, '')} · {x.o.bundle ? `📦 ${x.name}` : x.name}
                    </b>
                    <div className="muted small">
                      {x.os.map((o) => `${o.name}${o.storeCode ? ` (${o.storeCode})` : ''}`).join(' · ')}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Modal>
      )}
      {sel && (
        <Modal
          title={`📦 ${sel.o.team}조 · ${sel.coName} · ${dot(sel.start)}`}
          onClose={() => (setPick(null), setBackTo(null))}
          wide={sel.os.length > 1}
          headExtra={
            backTo && (
              <button
                className="pk-back"
                title={backTo.kind === 'load' ? `패킹 중 · ${dot(backTo.d)} 목록으로` : `팔렛트 작업 · ${dot(backTo.d)} 목록으로`}
                onClick={() => {
                  setPick(null);
                  if (backTo.kind === 'load') setLoadPick(backTo.d);
                  else setPalPick(backTo.d);
                  setBackTo(null);
                }}
              >
                ← {backTo.kind === 'load' ? '패킹 중' : '팔렛트 작업'}
              </button>
            )
          }
        >
          <p className="muted small" style={{ marginTop: 0 }}>
            <span className="dot" style={{ background: sel.color }} /> {companies.get(sel.o.companyId ?? '')?.name ?? ''}
            {sel.os.length > 1 ? ` · 주문 ${sel.os.length}건` : sel.o.storeCode ? ` · 매장 ${sel.o.storeCode}` : ''} · 달력 {dot(sel.start)} → {dot(sel.end)}
            {sel.guess && ' (패킹완료일 없음 → 주문일자 + 14일)'}
          </p>
          <div className="table-scroll">
            <table className="pk-table">
              <thead>
                <tr>
                  <th>주문</th>
                  <th>주문일자</th>
                  <th title="관리부로 실제 들어간 날 · 비우면 = 주문일자">주문접수일</th>
                  <th title="주문 리스트 패킹 완료일과 같이 바뀌어요 · 비우면 달력엔 주문일자 + 14일">패킹완료일</th>
                  <th>관리부 출고일</th>
                  <th title="회사 API (getExportPackingData) 로 확인한 값">관리부 상태 (API)</th>
                </tr>
              </thead>
              <tbody>
                {sel.os.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <b>{o.name}</b>
                      {o.storeCode && <span className="muted small"> {o.storeCode}</span>}
                    </td>
                    <td>{dot(o.orderDate) || '-'}</td>
                    <td className={o.acceptDate ? '' : 'pk-same'}>
                      {canEdit(o) ? <DateCell value={o.acceptDate || o.orderDate} onSave={(v) => void save(o, { acceptDate: v && v !== o.orderDate ? v : null })} /> : dot(o.acceptDate || o.orderDate)}
                    </td>
                    <td className={packIso(o) ? '' : 'pk-same'}>
                      {canEdit(o) ? (
                        <DateCell value={packIso(o) ?? undefined} onSave={(v) => void save(o, { packing: v ? dot(v) : null })} />
                      ) : (
                        dot(packIso(o) ?? '') || '-'
                      )}
                      {!packIso(o) && <span className="muted small"> 예상 {dot(addDays((o.orderDate || '').slice(0, 10), 14))}</span>}
                      {o.packing && !packIso(o) && <span className="warn small"> "{o.packing}"</span>}
                    </td>
                    <td>{shipOf(o) ? `★ ${dot(shipOf(o))}` : '-'}</td>
                    <td>
                      <div className="pk-api">
                      {o.packListDone === undefined ? (
                        <>
                          <span className="muted small">아직 확인 전</span>
                          {DATA_MODE === 'firestore' && (access.role === 'admin' || access.realRole === 'admin') && !access.auditor && <PackOne o={o} />}
                        </>
                      ) : (
                        <>
                          <span className={o.packListDone ? 'ok' : 'no'}>{o.packListDone ? '✓ 패킹리스트 등록' : '✗ 패킹리스트 아직'}</span>
                          {o.packListDone && (
                            <span className="pk-fin" title={o.packDoneOn ? '관리자가 고친 날' : '자동 (N→Y 를 본 날 · 11.30 에 이미 등록돼 있던 건 11.28)'}>
                              실제 완료{' '}
                              {isAdmin ? (
                                <span className="pk-fin-edit" title="눌러서 실제 완료일 고치기 (관리자)">
                                  <DateCell value={finOf(o)} onSave={(v) => void save(o, { packDoneOn: v || null })} />
                                  <i aria-hidden="true">✎</i>
                                </span>
                              ) : (
                                dot(finOf(o) ?? '') || '-'
                              )}
                              {o.packDoneOn && <i className="muted"> (고침)</i>}
                            </span>
                          )}
                          {o.packingRequest && <span className="tag gray small">{o.packingRequest}</span>}
                          {/* 박스 포장(박스중량 등): 팔렛트 작업 없음 */}
                          {o.packingRequest && o.packingRequest !== '팔레트' && <span className="muted">팔렛트 작업 불필요</span>}
                          {(!o.packingRequest || o.packingRequest === '팔레트') && (o.finalApproved !== undefined || o.palletDoneOn) && (
                            <span className={o.finalApproved || o.palletDoneOn ? 'ok' : 'no'}>
                              {o.palletDoneOn ? '✓ 팔렛트 작업 완료' : o.finalApproved ? `✓ 팔렛트 작업 완료${o.finalApprovedAt && o.finalApprovedAt >= PACK_AT_FROM ? ` ${dot(o.finalApprovedAt)}` : ''}` : '✗ 팔렛트 작업 전'}
                            </span>
                          )}
                          {/* 팔렛트 작업 완료일: 무역사무 · 관리자가 직접 (API 가 '작업 전' 이어도) */}
                          {canPallet && (o.packingRequest ?? '팔레트') === '팔레트' && (
                            o.palletDoneOn ? (
                              <span className="pk-fin" title="팔렛트 작업이 끝난 날 (무역사무 · 관리자) — 눌러서 바꾸기 · 지우면 취소">
                                팔렛트{' '}
                                <span className="pk-fin-edit">
                                  <DateCell value={o.palletDoneOn} onSave={(v) => void save(o, { palletDoneOn: v || null })} />
                                  <i aria-hidden="true">✎</i>
                                </span>
                                <button className="link small" title="팔렛트 완료 취소" onClick={() => void save(o, { palletDoneOn: null })}>
                                  ✕
                                </button>
                              </span>
                            ) : (
                              !o.finalApproved && (
                                <button className="pk-pal-done small" onClick={() => void save(o, { palletDoneOn: today })} title="누른 날(오늘)로 팔렛트 작업 완료 — 날짜는 나중에 바꿀 수 있어요">
                                  ✓ 팔렛트 완료
                                </button>
                              )
                            )
                          )}
                          {!canPallet && o.palletDoneOn && <span className="pk-fin">팔렛트 {dot(o.palletDoneOn)}</span>}
                        </>
                      )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {sel.os.length > 1 && (canEdit(sel.o) || canPallet) && (
            <div className="pk-all small">
              <span>이 주문들 한 번에:</span>
              {canEdit(sel.o) && (
                <>
                  <label>
                    접수일 <DateCell value={undefined} onSave={(v) => v && sel.os.forEach((o) => void save(o, { acceptDate: v !== o.orderDate ? v : null }))} />
                  </label>
                  <label>
                    패킹완료일 <DateCell value={undefined} onSave={(v) => v && sel.os.forEach((o) => void save(o, { packing: dot(v) }))} />
                  </label>
                </>
              )}
              {canPallet && (
                <>
                  <span className="pk-pal-all">
                    <label title="팔렛트 작업이 끝난 날을 다른 날로">
                      팔렛트 완료일 <DateCell value={undefined} onSave={(v) => v && sel.os.forEach((o) => void save(o, { palletDoneOn: v }))} />
                    </label>
                    <button className="pk-pal-done small" onClick={() => sel.os.forEach((o) => void save(o, { palletDoneOn: today }))} title="누른 날(오늘)로 이 주문들 팔렛트 작업 완료">
                      ✓ 모두 팔렛트 완료 (오늘)
                    </button>
                  </span>
                </>
              )}
            </div>
          )}
          <p className="muted small">주문접수일 = 관리부로 실제 들어간 날 (비우면 주문일자) · 패킹완료일은 주문 리스트와 같이 바뀌어요.{!canEdit(sel.o) && ' 보기만 할 수 있어요.'}</p>
        </Modal>
      )}
    </div>
  );
}

/** 관리자: 패킹 상태 지금 불러오기 (회사 API getExportPackingData) · 진행 상황 · 마지막 결과 */
type PackRun = { at?: string; called?: number; updated?: number; matched?: number; noRow?: number; groups?: number; changes?: string[]; errors?: string[]; stopped?: string };
type PackLive = { running?: boolean; done?: number; total?: number; current?: string; called?: number; updated?: number; matched?: number; noRow?: number; changes?: string[]; at?: string };
function PackSyncButton() {
  const { data } = useStore();
  const last = data.config.find((c) => c.id === 'packSync') as unknown as PackRun | undefined;
  const live0 = data.config.find((c) => c.id === 'packSyncLive') as unknown as PackLive | undefined;
  // 진행 기록이 5분 넘게 안 바뀌었으면 (서버가 멈춤) 진행 중으로 안 봄
  const live = live0?.running && live0.at && Date.now() - Date.parse(live0.at) < 5 * 60000 ? live0 : null;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(false);
  const run = async () => {
    setBusy(true);
    setErr('');
    try {
      const r = (await httpsCallable(functions, 'syncPackStatusNow', { timeout: 540000 })()).data as { skipped?: string };
      if (r?.skipped) setErr(r.skipped);
      else setOpen(true);
    } catch (e) {
      const m = (e as Error).message;
      setErr(/not.?found|internal/i.test(m) ? `${m} — 서버 함수를 새로 올렸는지 확인해 주세요 (deploy.bat)` : m);
    } finally {
      setBusy(false);
    }
  };
  const t = (iso?: string) => (iso ? new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  const running = busy || !!live;
  return (
    <span className="pk-sync small">
      <button className="small" disabled={running} onClick={() => void run()} title="회사 API 로 패킹리스트 등록 · 팔렛트 작업을 지금 확인 (관리자만)">
        {running ? '불러오는 중…' : '↻ 패킹 상태 불러오기'}
      </button>
      {live ? (
        <span className="pk-live">
          <span className="pk-live-bar">
            <i style={{ width: `${live.total ? ((live.done ?? 0) / live.total) * 100 : 0}%` }} />
          </span>
          <span>
            📡 {live.done ?? 0}/{live.total ?? 0} {live.current ? `· ${live.current} 확인 중` : '· 주문 모으는 중'} · 찾음 {live.matched ?? 0} · 바뀜 {live.updated ?? 0}
          </span>
        </span>
      ) : busy ? (
        <span className="muted">📡 주문 모으는 중…</span>
      ) : err ? (
        <span className="warn">{err}</span>
      ) : last?.at ? (
        <button className={`link small ${last.errors?.length ? 'warn' : ''}`} onClick={() => setOpen((v) => !v)}>
          📡 마지막 확인 {t(last.at)} · 확인 {last.called ?? 0}번 · 바뀐 주문 {last.updated ?? 0}건{last.errors?.length ? ` · 오류 ${last.errors.length}` : ''} {open ? '▴' : '▾'}
        </button>
      ) : (
        <span className="muted">📡 아직 연결 기록 없음</span>
      )}
      {open && last?.at && !live && (
        <div className="pk-sync-pop" onMouseLeave={() => setOpen(false)}>
          <b>📡 {t(last.at)} 확인 결과</b>
          <span>
            매장 · 주문일자 {last.groups ?? last.called ?? 0}곳을 {last.called ?? 0}번 불렀어요
          </span>
          <span>
            ✓ API 에서 찾은 주문 <b>{last.matched ?? 0}</b>건 · 아직 관리부 데이터 없음 <b>{last.noRow ?? 0}</b>건
          </span>
          <span>바뀐 주문 {last.updated ?? 0}건{last.updated ? '' : ' (지난번과 같아요)'}</span>
          {!!last.changes?.length && (
            <ul>
              {last.changes.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          )}
          {last.stopped && <span className="warn">{last.stopped}</span>}
          {!!last.errors?.length && (
            <ul className="warn">
              {last.errors.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </span>
  );
}

/** 관리자: 이 주문만 지금 회사 API 에서 불러와 저장 */
function PackOne({ o }: { o: Order & { team?: string } }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const ok6 = /^\d{6}$/.test(String(o.storeCode ?? '').trim());
  const run = async () => {
    setBusy(true);
    setMsg('');
    try {
      const r = (await httpsCallable(functions, 'syncPackOrder')({ team: o.team, orderId: o.id })).data as { found: boolean; msg?: string; how?: string; changed?: number };
      setMsg(r.found ? `✓ 불러왔어요 (${r.how})` : `✗ ${r.msg}`);
    } catch (e) {
      const m = (e as Error).message;
      setMsg(/not.?found/i.test(m) || (/^internal\b/i.test(m.trim()) && m.trim().length < 20) ? '서버에 이 기능이 아직 안 올라간 것 같아요 — deploy.bat 을 돌린 뒤 다시 눌러 주세요' : m);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="pk-one small">
      <button className="link small" disabled={busy || !ok6 || !o.orderDate} onClick={() => void run()} title="이 주문의 매장코드 + 주문일자로 회사 API 를 불러서 바로 저장 (관리자만)">
        {busy ? '불러오는 중…' : !ok6 ? '매장코드가 6자리가 아니에요' : '↻ 이 주문 불러오기'}
      </button>
      {msg && <span className={msg.startsWith('✓') ? 'ok' : 'warn'}>{msg}</span>}
    </span>
  );
}

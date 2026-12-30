// Compliance (#/compliance): 미승인 작업지시서의 제품코드마다 '수정 필요 없음 / 수정 필요함(+내용)' 판단
//  cmpItems/{요청NO_제품코드}  — 서버가 회사 API 로 채움 (작업지시서 · [n] 안의 코드 · 매대) · 화면은 읽기만
//  cmpReviews/{같은 id}       — 판단 · 메모 · 넘기기 (담당자 email)
//  cmpShelves/{매대번호}       — 그 매대에서 쓴 예시들 + '이후에도 그대로 적용' 규칙
//  cmpConfig/assign           — 사람(email) → 담당 기획실구분 (관리자가 설정)
import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, setDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';
import { addDays, today } from './date';

export type Verdict = 'ok' | 'fix';
export interface CmpFile {
  name: string;
  at?: string;
  url?: string; // 서버가 받아 둔 미리보기 (PDF/이미지)
}
export interface CmpItem {
  id: string; // `${reqNo}_${code}`
  reqNo: string; // 작업지시서 요청NO
  code: string; // 제품코드
  name: string; // 제품명
  nick?: string;
  mid?: string; // 중분류
  dept: string; // 기획실구분
  reqDate: string; // 제작의뢰일 YYYY-MM-DD
  shelfNo?: string; // 매대번호
  shelfName?: string; // 매대명
  files?: CmpFile[];
  by?: string; // 작업지시서 등록자
  // 회사에서 승인됨 (push '승인' 또는 목록에서 빠짐) — 서버는 cmpItems 를 지우지 않고 이것만 표시
  //  → 우리가 아직 확인 안 한 건 '확인할 것'에 그대로 남음 (⚠ 이미 승인됨)
  approvedAt?: string;
}
export interface CmpReview {
  id: string;
  verdict?: Verdict;
  tags?: string[]; // 자주 쓰는 수정 항목
  note?: string;
  by?: string;
  at?: string;
  owner?: string; // 넘겨받은 사람 (email) — 있으면 기획실 담당자 대신 이 사람 목록에만
  handedBy?: string;
  handNote?: string;
  handAt?: string;
}
export interface ShelfMemo {
  verdict: Verdict;
  tags?: string[];
  note?: string;
  by?: string;
  at: string;
  code?: string;
}
export interface CmpShelf {
  id: string;
  no: string;
  name?: string;
  examples?: ShelfMemo[];
  rule?: ShelfMemo | null; // 이후에도 그대로 적용
}
export type Assign = Record<string, string[]>; // email → 기획실구분들
/** 설정 (관리자 · 팀장님): Compliance 쓰는 사람(넘길 수 있는 사람) · 기획실 팀 목록 · 사람별 담당 */
export interface CmpConfig {
  members: string[]; // email
  depts: string[];
  map: Assign;
}
export const DEFAULT_DEPTS = ['생활잡화', '홈&라이프', '문구', '디자인지제'];

/** 자주 쓰는 수정 항목 (체크로 고름 · 나머지는 글로) */
export const FIX_TAGS = ['영문 표기', '바코드', '원산지', '주의문구', '사용연령', '재질 표기', '제조원/수입원', 'KC 인증', '사이즈 표기', '포장 문구'];
export const memoKey = (m: { verdict: Verdict; tags?: string[]; note?: string }) => `${m.verdict}|${[...(m.tags ?? [])].sort().join(',')}|${(m.note ?? '').trim()}`;

export const shelfKey = (no?: string) => String(no ?? '').trim().replace(/[/.#$[\]]/g, '_');

// ── 로컬 모드: 예시 데이터 (실제 API 연결 전 화면 확인용) ──
const LS = 'gd:cmp';
type LocalAll = { reviews: Record<string, CmpReview>; shelves: Record<string, CmpShelf>; cfg: CmpConfig };
const readAll = (): LocalAll => {
  try {
    return { reviews: {}, shelves: {}, cfg: { members: ['local@test', 'b@test'], depts: DEFAULT_DEPTS, map: { 'local@test': ['생활잡화', '문구'] } }, ...JSON.parse(localStorage.getItem(LS) || '{}') };
  } catch {
    return { reviews: {}, shelves: {}, cfg: { members: [], depts: DEFAULT_DEPTS, map: {} } };
  }
};
const writeAll = (a: LocalAll) => {
  localStorage.setItem(LS, JSON.stringify(a));
  window.dispatchEvent(new Event('gd-cmp'));
};
function sampleItems(): CmpItem[] {
  const d = (n: number) => addDays(today(), -n);
  const mk = (reqNo: string, code: string, name: string, dept: string, n: number, shelfNo?: string, shelfName?: string, files?: CmpFile[]): CmpItem => ({ id: `${reqNo}_${code}`, reqNo, code, name, dept, reqDate: d(n), mid: 'K0', shelfNo, shelfName, files });
  const f = (s: string): CmpFile[] => [{ name: `${s}.ai`, at: `${d(12)} 12:20` }];
  return [
    mk('90001', '20000001', '테스트 마그넷 3p A', '생활잡화', 12, 'S-101', '테스트 마그넷 매대', f('20-000001,2(K0)')),
    mk('90001', '20000002', '테스트 마그넷 3p B', '생활잡화', 12, 'S-101', '테스트 마그넷 매대', f('20-000001,2(K0)')),
    mk('90002', '20000010', '테스트 동물 마그넷', '생활잡화', 9, 'S-101', '테스트 마그넷 매대'),
    mk('90003', '16000001', '테스트 스테이플러', '문구', 9, 'S-205', '테스트 사무용품 매대'),
    mk('90004', '22000001', '테스트 텀블러 180ml', '홈&라이프', 9, 'S-310', '테스트 주방 매대'),
    mk('90005', '01000001', '테스트 팝업카드', '디자인지제', 1),
    mk('90006', '15000001', '테스트 볼펜 4색', '문구', 25, 'S-205', '테스트 사무용품 매대'),
  ];
}

// ── 읽기 ── (못 읽으면 화면에 알림: 보통 서버 규칙(deploy.bat)이 아직 안 올라간 것)
let readErr = '';
const errSubs = new Set<() => void>();
const setReadErr = (e: unknown) => {
  readErr = (e as { code?: string; message?: string })?.code || (e as Error)?.message || '알 수 없는 오류';
  errSubs.forEach((f) => f());
};
export function useCmpReadError(): string {
  const [v, setV] = useState(readErr);
  useEffect(() => {
    const f = () => setV(readErr);
    errSubs.add(f);
    return () => void errSubs.delete(f);
  }, []);
  return v;
}

function useCol<T extends { id: string }>(name: string, local: () => T[]): T[] | null {
  const [v, setV] = useState<T[] | null>(null);
  useEffect(() => {
    if (DATA_MODE === 'local') {
      const load = () => setV(local());
      load();
      window.addEventListener('gd-cmp', load);
      return () => window.removeEventListener('gd-cmp', load);
    }
    return onSnapshot(
      collection(db, name),
      (s) => setV(s.docs.map((x) => ({ ...(x.data() as T), id: x.id }))),
      (e) => (setReadErr(e), setV([])),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);
  return v;
}
export const useCmpItems = () => useCol<CmpItem>('cmpItems', sampleItems);
export const useCmpReviews = () => useCol<CmpReview>('cmpReviews', () => Object.values(readAll().reviews));
export const useCmpShelves = () => useCol<CmpShelf>('cmpShelves', () => Object.values(readAll().shelves));
export function useCmpConfig(): CmpConfig | null {
  const [v, setV] = useState<CmpConfig | null>(null);
  useEffect(() => {
    if (DATA_MODE === 'local') {
      const load = () => setV(readAll().cfg);
      load();
      window.addEventListener('gd-cmp', load);
      return () => window.removeEventListener('gd-cmp', load);
    }
    return onSnapshot(
      doc(db, 'cmpConfig', 'assign'),
      (d) => {
        const x = d.data() ?? {};
        setV({ members: (x.members ?? []) as string[], depts: (x.depts ?? DEFAULT_DEPTS) as string[], map: (x.map ?? {}) as Assign });
      },
      (e) => (setReadErr(e), setV({ members: [], depts: DEFAULT_DEPTS, map: {} })),
    );
  }, []);
  return v;
}

// ── 쓰기 ──
export async function saveReview(id: string, patch: Partial<CmpReview>) {
  const clean = Object.fromEntries(Object.entries(patch).map(([k, x]) => [k, x === undefined ? null : x]));
  if (DATA_MODE === 'local') {
    const a = readAll();
    a.reviews[id] = { ...(a.reviews[id] ?? { id }), ...(clean as Partial<CmpReview>), id };
    return writeAll(a);
  }
  await setDoc(doc(db, 'cmpReviews', id), clean, { merge: true });
}

/** 매대에 예시 쌓기 (같은 판단 · 같은 메모는 한 번만, 최근 20개) · rule: true 면 '이후에도 그대로 적용' 켬, false 면 끔 */
export async function saveShelf(no: string, name: string | undefined, memo: ShelfMemo | null, rule?: boolean, cur?: CmpShelf) {
  const id = shelfKey(no);
  if (!id) return;
  const same = (m: ShelfMemo) => !!memo && memoKey(m) === memoKey(memo);
  const examples = memo ? [memo, ...(cur?.examples ?? []).filter((m) => !same(m))].slice(0, 20) : (cur?.examples ?? []);
  const next: CmpShelf = { id, no, name: name ?? cur?.name, examples, rule: rule === undefined ? (cur?.rule ?? null) : rule && memo ? memo : rule ? (cur?.rule ?? null) : null };
  if (DATA_MODE === 'local') {
    const a = readAll();
    a.shelves[id] = next;
    return writeAll(a);
  }
  await setDoc(doc(db, 'cmpShelves', id), { ...next, name: next.name ?? null });
}

export async function saveCmpConfig(cfg: CmpConfig) {
  if (DATA_MODE === 'local') {
    const a = readAll();
    a.cfg = cfg;
    return writeAll(a);
  }
  await setDoc(doc(db, 'cmpConfig', 'assign'), { ...cfg, updatedAt: new Date().toISOString() });
}

// ── 🔔: 나에게 넘어온 제품 (아직 판단 전 · 7일) ──
const CMP_SEEN = 'gd:cmpSeen';
export function useCmpHandedToMe(email: string, on: boolean): CmpReview[] {
  const [rows, setRows] = useState<CmpReview[]>([]);
  useEffect(() => {
    if (!on || !email || DATA_MODE === 'local') return setRows([]);
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    return onSnapshot(
      query(collection(db, 'cmpReviews'), where('owner', '==', email)),
      (s) => setRows(s.docs.map((d) => ({ ...(d.data() as CmpReview), id: d.id })).filter((r) => !r.verdict && (r.handAt ?? '') >= since).sort((a, b) => (b.handAt ?? '').localeCompare(a.handAt ?? ''))),
      () => setRows([]),
    );
  }, [email, on]);
  return rows;
}
export const cmpSeenKey = (r: CmpReview) => `${r.id}@${r.handAt ?? ''}`;
export const readCmpSeen = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(CMP_SEEN) || '[]');
  } catch {
    return [];
  }
};
export const writeCmpSeen = (ids: string[]) => {
  try {
    localStorage.setItem(CMP_SEEN, JSON.stringify(ids.slice(-300)));
  } catch {
    /* 이번 화면에서만 숨김 */
  }
};

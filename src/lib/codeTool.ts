// 도구함 › 🔨 코드따기 — 공식 계산 · 공유 저장소 (공식 · 형식 엑셀 · 08 코드 목록)
import { useEffect, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, onSnapshot, setDoc, writeBatch } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../firebase';
import { DATA_MODE } from '../data/store';

/* ── 공식: x(=공급가 단가) · y(=판매가, 46 에서 적는 칸) 로 쓰는 엑셀 같은 식 ─────────────
 *  + - * / ^ ( ) · ROUND(v, n) · ROUNDUP(v, n) · ROUNDDOWN(v, n) · MAX · MIN  (n 이 -1 이면 10원 단위) */
type Tok = { t: 'n'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string };
function lex(src: string): Tok[] {
  const out: Tok[] = [];
  const s = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/^\s*=/, ''); // 엑셀처럼 = 로 시작해도 됨
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const num = /^(\d[\d,]*(?:\.\d+)?|\.\d+)(%?)/.exec(s.slice(i));
    if (num) {
      let v = Number(num[1].replace(/,/g, ''));
      if (num[2]) v /= 100;
      out.push({ t: 'n', v });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-z가-힣_][A-Za-z0-9가-힣_]*/.exec(s.slice(i));
    if (id) {
      out.push({ t: 'id', v: id[0].toUpperCase() });
      i += id[0].length;
      continue;
    }
    if ('+-*/^(),'.includes(c)) {
      out.push({ t: 'op', v: c });
      i++;
      continue;
    }
    throw new Error(`'${c}' 는 쓸 수 없어요`);
  }
  return out;
}
const roundTo = (v: number, n: number, mode: 'r' | 'u' | 'd') => {
  const f = Math.pow(10, n);
  const a = Math.abs(v) * f;
  const r = mode === 'r' ? Math.round(a + 1e-9) : mode === 'u' ? Math.ceil(a - 1e-9) : Math.floor(a + 1e-9);
  return (Math.sign(v) * r) / f;
};
/** 공식 계산 — 틀리면 Error */
export function evalFormula(expr: string, x: number, y?: number): number {
  const toks = lex(expr);
  let p = 0;
  const peek = () => toks[p];
  const eat = (v?: string) => {
    const t = toks[p];
    if (!t || (v !== undefined && t.v !== v)) throw new Error(v ? `'${v}' 가 빠졌어요` : '식이 덜 끝났어요');
    p++;
    return t;
  };
  const expr0 = (): number => {
    let v = term();
    while (peek()?.t === 'op' && (peek()!.v === '+' || peek()!.v === '-')) v = eat().v === '+' ? v + term() : v - term();
    return v;
  };
  const term = (): number => {
    let v = pow();
    while (peek()?.t === 'op' && (peek()!.v === '*' || peek()!.v === '/')) {
      const o = eat().v;
      const r = pow();
      v = o === '*' ? v * r : v / r;
    }
    return v;
  };
  const pow = (): number => {
    const b = unary();
    if (peek()?.t === 'op' && peek()!.v === '^') {
      eat();
      return Math.pow(b, pow());
    }
    return b;
  };
  const unary = (): number => {
    if (peek()?.t === 'op' && peek()!.v === '-') {
      eat();
      return -unary();
    }
    if (peek()?.t === 'op' && peek()!.v === '+') {
      eat();
      return unary();
    }
    return atom();
  };
  const atom = (): number => {
    const t = eat();
    if (t.t === 'n') return t.v;
    if (t.t === 'op' && t.v === '(') {
      const v = expr0();
      eat(')');
      return v;
    }
    if (t.t === 'id') {
      if (['X', '단가', '공급가'].includes(t.v)) return x;
      if (['Y', '판매가'].includes(t.v)) {
        if (y === undefined) throw new Error('판매가(y)가 비어 있어요');
        return y;
      }
      if (peek()?.v !== '(') throw new Error(`'${t.v}' 를 모르겠어요 (단가는 x · 판매가는 y)`);
      eat('(');
      const args: number[] = [];
      if (peek()?.v !== ')') {
        args.push(expr0());
        while (peek()?.v === ',') {
          eat(',');
          args.push(expr0());
        }
      }
      eat(')');
      const n = args[1] ?? 0;
      switch (t.v) {
        case 'ROUND':
        case '반올림':
          return roundTo(args[0], n, 'r');
        case 'ROUNDUP':
        case '올림':
          return roundTo(args[0], n, 'u');
        case 'ROUNDDOWN':
        case '내림':
          return roundTo(args[0], n, 'd');
        case 'MAX':
          return Math.max(...args);
        case 'MIN':
          return Math.min(...args);
        default:
          throw new Error(`'${t.v}' 함수는 없어요`);
      }
    }
    throw new Error('식을 다시 확인해 주세요');
  };
  const v = expr0();
  if (p < toks.length) throw new Error('식을 다시 확인해 주세요');
  if (!isFinite(v)) throw new Error('계산할 수 없어요 (0으로 나누기 등)');
  return v;
}

/* ── 공식 (모두 공유) ───────────────────────── */
export interface Formula {
  id: string;
  name: string;
  expr: string;
  by?: string;
  at?: number;
}
const LS_F = 'gd:codeFormulas';
export function useFormulas(): [Formula[], { add: (f: Omit<Formula, 'id'>) => Promise<void>; save: (f: Formula) => Promise<void>; del: (id: string) => Promise<void> }] {
  const [list, setList] = useState<Formula[]>(() => {
    if (DATA_MODE !== 'local') return [];
    try {
      return JSON.parse(localStorage.getItem(LS_F) || '[]');
    } catch {
      return [];
    }
  });
  useEffect(() => {
    if (DATA_MODE === 'local') return;
    return onSnapshot(
      collection(db, 'codeFormulas'),
      (s) => setList(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Formula, 'id'>) })).sort((a, b) => (a.at ?? 0) - (b.at ?? 0))),
      () => {},
    );
  }, []);
  const local = (n: Formula[]) => {
    setList(n);
    localStorage.setItem(LS_F, JSON.stringify(n));
  };
  return [
    list,
    {
      add: async (f) => {
        if (DATA_MODE === 'local') return local([...list, { ...f, id: Math.random().toString(36).slice(2, 9) }]);
        await addDoc(collection(db, 'codeFormulas'), JSON.parse(JSON.stringify(f)));
      },
      save: async (f) => {
        if (DATA_MODE === 'local') return local(list.map((x) => (x.id === f.id ? f : x)));
        const { id, ...rest } = f;
        await setDoc(doc(db, 'codeFormulas', id), JSON.parse(JSON.stringify(rest)));
      },
      del: async (id) => {
        if (DATA_MODE === 'local') return local(list.filter((x) => x.id !== id));
        await deleteDoc(doc(db, 'codeFormulas', id));
      },
    },
  ];
}

/* ── 업체 번호 (매입처코드 · 모두 공유) ───────────────────────── */
export interface Vendor {
  id: string;
  name: string; // 업체명
  code: string; // 매입처코드
  by?: string;
  at?: number;
}
const LS_V = 'gd:codeVendors';
export function useVendors(): [Vendor[], { add: (v: Omit<Vendor, 'id'>) => Promise<void>; save: (v: Vendor) => Promise<void>; del: (id: string) => Promise<void> }] {
  const [list, setList] = useState<Vendor[]>(() => {
    if (DATA_MODE !== 'local') return [];
    try {
      return JSON.parse(localStorage.getItem(LS_V) || '[]');
    } catch {
      return [];
    }
  });
  useEffect(() => {
    if (DATA_MODE === 'local') return;
    return onSnapshot(
      collection(db, 'codeVendors'),
      (s) => setList(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Vendor, 'id'>) })).sort((a, b) => a.name.localeCompare(b.name, 'ko'))),
      () => {},
    );
  }, []);
  const local = (n: Vendor[]) => {
    const sorted = [...n].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    setList(sorted);
    localStorage.setItem(LS_V, JSON.stringify(sorted));
  };
  return [
    list,
    {
      add: async (v) => {
        if (DATA_MODE === 'local') return local([...list, { ...v, id: Math.random().toString(36).slice(2, 9) }]);
        await addDoc(collection(db, 'codeVendors'), JSON.parse(JSON.stringify(v)));
      },
      save: async (v) => {
        if (DATA_MODE === 'local') return local(list.map((x) => (x.id === v.id ? v : x)));
        const { id, ...rest } = v;
        await setDoc(doc(db, 'codeVendors', id), JSON.parse(JSON.stringify(rest)));
      },
      del: async (id) => {
        if (DATA_MODE === 'local') return local(list.filter((x) => x.id !== id));
        await deleteDoc(doc(db, 'codeVendors', id));
      },
    },
  ];
}

/* ── 형식 엑셀 · 08 코드 목록 (관리자가 올림 · 모두 읽기) ───────── */
export interface Template {
  headers: string[]; // A열부터 제목
  row: (string | number)[]; // 기본값 (엑셀 2번째 줄)
  file?: string;
  at?: number;
}
export type Code08 = [string, string, number | null]; // 제품코드 · 제품명 · 판매가
export interface Codes08Meta {
  last: string;
  count: number;
  chunks: number;
  file?: string;
  at?: number;
}
/** 대분류 (제품코드 앞 두 자리) — 한 견적서에는 한 가지만 */
export const KINDS = ['08', '46'] as const;
export type Kind = (typeof KINDS)[number];
export interface KindCodes {
  meta: Codes08Meta;
  list: Code08[];
}
const LS_T = 'gd:codeTool';
type Store = { template?: Template; codes: Partial<Record<Kind, KindCodes>> };
type LocalStore = { template?: Template; codes?: Partial<Record<Kind, KindCodes>>; codes08?: Codes08Meta; list?: Code08[] };
const readLocal = (): Store => {
  try {
    const v = JSON.parse(localStorage.getItem(LS_T) || '{}') as LocalStore;
    const codes = { ...(v.codes ?? {}) };
    if (!codes['08'] && v.codes08) codes['08'] = { meta: v.codes08, list: v.list ?? [] }; // 예전 모양
    return { template: v.template, codes };
  } catch {
    return { codes: {} };
  }
};
const writeLocal = (st: Store) => {
  localStorage.setItem(LS_T, JSON.stringify(st));
  window.dispatchEvent(new Event('gd:codeTool'));
};
export function useCodeStore(): Store {
  const [st, setSt] = useState<Store>(() => (DATA_MODE === 'local' ? readLocal() : { codes: {} }));
  useEffect(() => {
    if (DATA_MODE === 'local') {
      const on = () => setSt(readLocal());
      window.addEventListener('gd:codeTool', on);
      return () => window.removeEventListener('gd:codeTool', on);
    }
    return onSnapshot(
      collection(db, 'codeTool'),
      (s) => {
        const n: Store = { codes: {} };
        const metas: Partial<Record<Kind, Codes08Meta>> = {};
        const parts: Partial<Record<Kind, Record<number, Code08[]>>> = {};
        let found: Code08[] = [];
        s.forEach((d) => {
          const v = d.data();
          const m = d.id.match(/^codes(\d{2})(?:-(\d+))?$/);
          if (d.id === 'template') n.template = v as Template;
          else if (d.id === 'found') found = ((v.rows as string[]) ?? []).map((r) => JSON.parse(r) as Code08);
          else if (m && (KINDS as readonly string[]).includes(m[1])) {
            const k = m[1] as Kind;
            if (m[2] === undefined) metas[k] = v as Codes08Meta;
            else (parts[k] ??= {})[Number(m[2])] = ((v.rows as string[]) ?? []).map((r) => JSON.parse(r) as Code08);
          }
        });
        for (const k of KINDS) {
          const meta = metas[k];
          if (!meta) continue;
          // 최신 코드 확인하기로 찾은 코드 (엑셀 뒤에 누가 딴 것) 도 같이 — 앞 두 자리로 나눔
          const base = Array.from({ length: meta.chunks }, (_, i) => parts[k]?.[i] ?? []).flat();
          const have = new Set(base.map((r) => r[0]));
          const list = [...base, ...found.filter((r) => r[0].startsWith(k) && !have.has(r[0]))];
          n.codes[k] = { meta: { ...meta, last: list.reduce((mx, r) => (r[0].startsWith(k) && r[0] > mx ? r[0] : mx), meta.last) }, list };
        }
        setSt(n);
      },
      () => {},
    );
  }, []);
  return st;
}
export async function saveTemplate(t: Template) {
  if (DATA_MODE === 'local') return writeLocal({ ...readLocal(), template: t });
  await setDoc(doc(db, 'codeTool', 'template'), JSON.parse(JSON.stringify(t)));
}
export async function saveCodes(kind: Kind, list: Code08[], file: string) {
  const mine = list.filter((r) => r[0].startsWith(kind));
  const last = mine.reduce((m, r) => (r[0] > m ? r[0] : m), '');
  const SIZE = 2500;
  const chunks = Math.max(1, Math.ceil(list.length / SIZE));
  const meta: Codes08Meta = { last, count: list.length, chunks, file, at: Date.now() };
  if (DATA_MODE === 'local') {
    const st = readLocal();
    return writeLocal({ ...st, codes: { ...st.codes, [kind]: { meta, list } } });
  }
  const b = writeBatch(db);
  for (let i = 0; i < chunks; i++) b.set(doc(db, 'codeTool', `codes${kind}-${i}`), { rows: list.slice(i * SIZE, (i + 1) * SIZE).map((r) => JSON.stringify(r)) });
  b.set(doc(db, 'codeTool', `codes${kind}`), meta);
  await b.commit();
}

/* ── 엑셀 읽기 ───────────────────────── */
type Cell = string | number;
const cellVal = (x: unknown): Cell => {
  if (x === null || x === undefined) return '';
  if (x instanceof Date) {
    const d = new Date(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate());
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  }
  if (typeof x === 'object') {
    const o = x as { result?: unknown; richText?: { text: string }[]; text?: string };
    if ('result' in o) return cellVal(o.result);
    if (o.richText) return o.richText.map((t) => t.text).join('');
    if (o.text) return o.text;
    return '';
  }
  return typeof x === 'number' ? x : String(x);
};
async function sheetOf(file: File) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  if (!ws) throw new Error('시트가 없어요');
  return ws;
}
/** 형식 엑셀: 1번째 줄 = 제목, 2번째 줄 = 기본값 */
export async function readTemplate(file: File): Promise<Template> {
  const ws = await sheetOf(file);
  const n = ws.getRow(1).cellCount;
  if (n < 10) throw new Error('1번째 줄에 제목이 없어요');
  const headers: string[] = [];
  const row: Cell[] = [];
  for (let c = 1; c <= n; c++) {
    headers.push(String(cellVal(ws.getRow(1).getCell(c).value)).trim());
    row.push(cellVal(ws.getRow(2).getCell(c).value));
  }
  return { headers, row, file: file.name, at: Date.now() };
}
/** 코드 엑셀 (08 · 46): '제품코드' · '제품명' · '판매가' 칸을 제목으로 찾아요 */
export async function readCodes08(file: File): Promise<Code08[]> {
  const ws = await sheetOf(file);
  let hr = 0;
  let cCode = 0;
  let cName = 0;
  let cPrice = 0; // 판매가 (W) 먼저
  let cPrice2 = 0; // 없거나 비었으면 출고단가
  for (let r = 1; r <= Math.min(10, ws.rowCount) && !hr; r++) {
    ws.getRow(r).eachCell((cell, c) => {
      const t = String(cellVal(cell.value)).replace(/[\s*]/g, '');
      if (t === '제품코드') cCode = c;
      if (!cName && (t === '제품명(한글)' || t === '제품명')) cName = c;
      if (!cPrice && t === '판매가') cPrice = c;
      if (!cPrice2 && (t === '출고단가(원화)' || t === '출고단가')) cPrice2 = c;
    });
    if (cCode) hr = r;
  }
  if (!cCode) throw new Error("'제품코드' 제목칸을 못 찾았어요");
  const out: Code08[] = [];
  for (let r = hr + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const code = String(cellVal(row.getCell(cCode).value)).trim();
    if (!/^\d{6,}$/.test(code)) continue;
    const name = cName ? String(cellVal(row.getCell(cName).value)).trim() : '';
    const num = (c: number) => {
      if (!c) return null;
      const v = cellVal(row.getCell(c).value);
      return (typeof v === 'number' ? v : Number(String(v).replace(/[,\s₩]/g, ''))) || null;
    };
    const price = num(cPrice) ?? num(cPrice2);
    out.push([code, name, price]);
  }
  return out;
}

/* ── 이름 비슷한 정도 (글자 두 개씩 겹치는 비율) ───────── */
const clean = (s: string) => s.replace(/^\(\d+\)\s*/, '').toLowerCase().replace(/[\s()[\]_\-·,./]+/g, '');
const grams = (s: string) => {
  const t = clean(s);
  const g = new Set<string>();
  for (let i = 0; i < t.length - 1; i++) g.add(t.slice(i, i + 2));
  if (t.length === 1) g.add(t);
  return g;
};
export function similar(a: string, b: string): number {
  const A = grams(a);
  const B = grams(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  A.forEach((x) => B.has(x) && n++);
  return (2 * n) / (A.size + B.size);
}

/** 엑셀 열 이름 (0 → A, 26 → AA) */
export const colName = (i: number) => {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};
export const colIdx = (name: string) => [...name].reduce((a, c) => a * 26 + (c.charCodeAt(0) - 64), 0) - 1;

/** 새 코드 확인하기: start(마지막 코드) +1 을 회사 API 로 물어보고, 이미 있으면 없을 때까지 +1 */
export async function askNextFree(start: string, count: number): Promise<{ next: string; found: Code08[]; done: boolean }> {
  if (DATA_MODE === 'local') return { next: String(BigInt(start) + 1n).padStart(start.length, '0'), found: [], done: true };
  return (await httpsCallable(functions, 'codeNextFree', { timeout: 120000 })({ start, count })).data as { next: string; found: Code08[]; done: boolean };
}

// 패킹스케줄 엑셀 올리기 (관리자)
//  - 엑셀(해외 주문 건 스케줄) 읽기: 매장코드 · 주문일자 · 출고 금액 · 박스 · 출고일자 · 송금일자 · 동부/서부 · 팔렛트 · 칸 색
//  - 대시보드에 없는 옛날 줄(2026년 전)은 '옛날 줄'로 따로 저장 (packArchive/{연도}) — 주문 관리에는 안 들어감
import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';

/** 옛날 줄 하나 (짧은 이름으로 저장) */
export interface Arch {
  i: string; // id
  code: string;
  name?: string;
  od: string; // 주문일 YYYY-MM-DD
  f?: number; // 출고 외화
  k?: number; // 출고 원화
  box?: number;
  note?: string;
  out?: string; // 출고일자
  fx?: string; // 송금일자
  reg?: string; // 동부/서부
  pal?: number;
  color?: string; // 엑셀 칸 색 (#rrggbb) — 이어진 같은 색 = 묶음처럼
}

/** 엑셀 한 줄 (읽은 그대로) */
export interface Raw {
  row: number;
  y: number;
  code: string;
  name: string;
  od: string; // YYYY-MM-DD
  note?: string;
  f?: number;
  k?: number;
  box?: number;
  out?: string;
  fx?: string;
  reg?: string;
  pal?: number;
  color?: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** '4/24' · '4/22(4/16)' · Date → YYYY-MM-DD (연도는 주문 연도, 주문 달보다 한참 앞 달이면 다음 해) */
function dayOf(v: unknown, year: number, after?: string): string | undefined {
  if (v instanceof Date && !isNaN(+v)) return isoOf(new Date(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()));
  const s = String(v ?? '').trim();
  let m = /^(\d{4})[./-](\d{1,2})[./-](\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = /^(\d{1,2})\s*[/.]\s*(\d{1,2})/.exec(s);
  if (!m) return undefined;
  const mo = +m[1];
  const da = +m[2];
  if (mo < 1 || mo > 12 || da < 1 || da > 31) return undefined;
  let y = year;
  if (after && +after.slice(5, 7) - mo > 5) y += 1; // 12월 주문 → 1월 출고
  return `${y}-${pad(mo)}-${pad(da)}`;
}
const numOf = (v: unknown): number | undefined => {
  if (typeof v === 'number' && isFinite(v)) return v;
  const s = String(v ?? '').replace(/[,\s$₩]/g, '');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : undefined;
};
/** 엑셀 기본 테마 색 (테마 색으로 칠한 칸) */
const THEME = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47'];
const tintHex = (hex: string, t: number) => {
  const ch = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16);
    const v = t >= 0 ? c + (255 - c) * t : c * (1 + t);
    return Math.round(v).toString(16).padStart(2, '0');
  };
  return `#${ch(0)}${ch(2)}${ch(4)}`;
};
type Fill = { type?: string; pattern?: string; fgColor?: { argb?: string; theme?: number; tint?: number } };
function colorOf(fill?: Fill): string | undefined {
  if (!fill || fill.type !== 'pattern' || fill.pattern === 'none' || !fill.fgColor) return undefined;
  const c = fill.fgColor;
  let hex = '';
  if (c.argb && /^[0-9a-f]{8}$/i.test(c.argb)) hex = c.argb.slice(2);
  else if (typeof c.theme === 'number' && THEME[c.theme]) hex = tintHex(THEME[c.theme], c.tint ?? 0).slice(1);
  hex = hex.toUpperCase();
  if (!hex || hex === 'FFFFFF') return undefined; // 흰색 = 색 없음
  return `#${hex.toLowerCase()}`;
}

/** 엑셀 읽기 — '매장코드' 제목줄을 찾아서 칸 이름으로 맞춰요 */
export async function readPackXlsx(file: File): Promise<Raw[]> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const sheets = [wb.getWorksheet('수출패킹'), ...wb.worksheets].filter(Boolean) as import('exceljs').Worksheet[];
  const norm = (v: unknown) => String((v as { richText?: { text: string }[] })?.richText?.map((x) => x.text).join('') ?? v ?? '').replace(/\s+/g, '');
  for (const ws of sheets) {
    let hr = 0;
    for (let r = 1; r <= Math.min(20, ws.rowCount); r++) {
      const row = ws.getRow(r);
      let hasCode = false;
      let hasOut = false;
      row.eachCell((c) => {
        const t = norm(c.value);
        if (t === '매장코드') hasCode = true;
        if (t === '출고일자') hasOut = true;
      });
      if (hasCode && hasOut) {
        hr = r;
        break;
      }
    }
    if (!hr) continue;
    const head: { c: number; t: string }[] = [];
    ws.getRow(hr).eachCell((c, col) => head.push({ c: col, t: norm(c.value) }));
    const at = (t: string, from = 0) => head.find((h) => h.c > from && h.t === t)?.c ?? 0;
    const cCode = at('매장코드');
    const cName = at('매장명');
    const cOd = head.find((h) => h.t.startsWith('주문') && h.t.includes('일자'))?.c ?? 0;
    const cNote = at('비고');
    const cOutAmt = at('출고완료금액');
    const cBoxOut = at('박스수량', cOutAmt);
    const cBoxPack = at('박스수량');
    const cOut = at('출고일자');
    const cFx = at('송금일자');
    const cReg = at('동부/서부');
    const cPal = at('팔렛트수량');
    const cPackAmt = at('패킹완료금액');
    const cOrdAmt = at('주문금액');
    if (!cCode || !cOd) continue;
    const out: Raw[] = [];
    for (let r = hr + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const v = (c: number) => {
        if (!c) return undefined;
        const x = row.getCell(c).value as unknown;
        if (x && typeof x === 'object' && !(x instanceof Date)) {
          const o = x as { result?: unknown; richText?: { text: string }[]; text?: string };
          if ('result' in o) return o.result;
          if (o.richText) return o.richText.map((t) => t.text).join('');
          if (o.text) return o.text;
        }
        return x;
      };
      const code = String(v(cCode) ?? '').replace(/\(.*$/, '').trim();
      if (!/^\d{4,}$/.test(code)) continue;
      const y = numOf(v(cCode - 1));
      const year = y && y > 2000 ? y : new Date().getFullYear();
      // 주문 연도: 엑셀 '연도' 칸이 주문 연도일 때도, 출고 연도일 때도 있어요 (12월 주문 → 1월 출고)
      //   송금일자가 진짜 날짜면 그걸 기준으로 · 아니면 12월→1월처럼 넘어가는 줄은 '연도' = 출고 연도로 봐요
      const mon = (x: unknown) => {
        const m = /^(\d{1,2})\s*[/.]/.exec(String(x ?? '').trim());
        return m ? +m[1] : 0;
      };
      const om = mon(v(cOd));
      const outV = v(cOut);
      const fxV = v(cFx);
      let oy = year;
      if (fxV instanceof Date && !isNaN(+fxV)) {
        const fy = fxV.getUTCFullYear();
        const t = om && om <= fxV.getUTCMonth() + 1 ? fy : fy - 1;
        if (t === year || t === year - 1) oy = t;
      } else if (om && mon(outV) && om - mon(outV) > 5) oy = year - 1;
      const od = dayOf(v(cOd), oy);
      if (!od) continue;
      const amt = (c: number) => (c ? [numOf(v(c)), numOf(v(c + 1))] : [undefined, undefined]);
      let [f, k] = amt(cOutAmt);
      if (f === undefined && k === undefined) [f, k] = amt(cPackAmt);
      if (f === undefined && k === undefined) [f, k] = amt(cOrdAmt);
      const note = String(v(cNote) ?? '').trim();
      const reg = String(v(cReg) ?? '').trim();
      const nameCell = cName ? row.getCell(cName) : null;
      out.push({
        row: r,
        y: year,
        code,
        name: String(v(cName) ?? '').trim(),
        od,
        note: note || undefined,
        f,
        k,
        box: numOf(v(cBoxOut)) ?? numOf(v(cBoxPack)),
        out: dayOf(outV, oy, od),
        fx: dayOf(fxV, oy, od),
        reg: reg || undefined,
        pal: numOf(v(cPal)),
        color: colorOf((nameCell?.fill ?? row.getCell(cCode).fill) as Fill | undefined),
      });
    }
    return out;
  }
  throw new Error("'매장코드' · '출고일자' 제목줄이 있는 시트를 못 찾았어요");
}

/* ── 옛날 줄 저장소 ───────────────────────── */
const LS = 'gd:packArchive';
const clean = <V,>(v: V): V => JSON.parse(JSON.stringify(v));

export function usePackArchive(enabled = true): [Arch[], (a: Arch, patch: Partial<Arch>) => void] {
  const [byYear, setByYear] = useState<Record<string, Arch[]>>(() => {
    if (DATA_MODE !== 'local') return {};
    try {
      return JSON.parse(localStorage.getItem(LS) || '{}');
    } catch {
      return {};
    }
  });
  useEffect(() => {
    if (DATA_MODE === 'local' || !enabled) return;
    return onSnapshot(
      collection(db, 'packArchive'),
      (s) => {
        const n: Record<string, Arch[]> = {};
        s.forEach((d) => (n[d.id] = (d.data().rows as Arch[]) ?? []));
        setByYear(n);
      },
      () => {},
    );
  }, [enabled]);
  useEffect(() => {
    if (DATA_MODE !== 'local') return;
    const on = () => {
      try {
        setByYear(JSON.parse(localStorage.getItem(LS) || '{}'));
      } catch {
        /* 무시 */
      }
    };
    window.addEventListener('gd:packArchive', on);
    return () => window.removeEventListener('gd:packArchive', on);
  }, []);
  const rows = Object.keys(byYear)
    .sort()
    .flatMap((y) => byYear[y]);
  const saveRow = (a: Arch, patch: Partial<Arch>) => {
    const y = a.od.slice(0, 4);
    const list = (byYear[y] ?? []).map((x) => {
      if (x.i !== a.i) return x;
      const n = { ...x, ...patch } as Record<string, unknown>;
      for (const [k, v] of Object.entries(patch)) if (v === undefined || v === '') delete n[k];
      return n as unknown as Arch;
    });
    const next = { ...byYear, [y]: list };
    setByYear(next);
    if (DATA_MODE === 'local') {
      localStorage.setItem(LS, JSON.stringify(next));
      return;
    }
    setDoc(doc(db, 'packArchive', y), { rows: clean(list), at: Date.now() }).catch((e) => alert(`못 저장했어요: ${(e as Error).message} (deploy.bat 확인)`));
  };
  return [rows, saveRow];
}

/** 옛날 줄 통째로 바꾸기 (올린 엑셀에 있는 연도만) */
export async function replaceArchive(rows: Arch[]) {
  const byYear: Record<string, Arch[]> = {};
  for (const a of rows) (byYear[a.od.slice(0, 4)] ??= []).push(a);
  if (DATA_MODE === 'local') {
    const cur = JSON.parse(localStorage.getItem(LS) || '{}');
    localStorage.setItem(LS, JSON.stringify({ ...cur, ...byYear }));
    window.dispatchEvent(new Event('gd:packArchive'));
    return;
  }
  const b = writeBatch(db);
  for (const [y, list] of Object.entries(byYear)) b.set(doc(db, 'packArchive', y), { rows: clean(list), at: Date.now() });
  await b.commit();
}

// 📊 마케팅 표: CSV 를 올리면 그대로 표로 (칸 종류는 내용을 보고 알아서 — 링크 · 이메일 · 숫자 · 태그)
//   mktTables/{id} = { name, csv, rows, cols, updatedAt, by }  ← CSV 글 그대로 저장 (표 하나 = 문서 하나 · 1MB 안쪽)
import { useEffect, useMemo, useRef, useState } from 'react';
import { deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';

export interface MktTableDoc {
  name: string;
  csv: string;
  rows?: number;
  cols?: number;
  updatedAt?: string;
  by?: string;
}

/** CSV → 칸 이름 + 줄 (따옴표 · 줄바꿈 · BOM 처리) */
export function parseCsv(text: string): { head: string[]; rows: string[][] } {
  const s = text.replace(/^﻿/, '');
  const out: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') {
        if (s[i + 1] === '"') (cell += '"'), i++;
        else q = false;
      } else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') row.push(cell), (cell = '');
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell);
      out.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) row.push(cell), out.push(row);
  const all = out.filter((r) => r.some((x) => x.trim()));
  const head = (all[0] ?? []).map((h, i) => h.trim() || `칸 ${i + 1}`);
  return { head, rows: all.slice(1).map((r) => head.map((_, i) => (r[i] ?? '').trim())) };
}
const toCsv = (head: string[], rows: string[][]) => [head, ...rows].map((r) => r.map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\n');

// ---------- 저장 ----------
const LS = 'gd:mktTables';
const readLocal = (): Record<string, MktTableDoc> => {
  try {
    return JSON.parse(localStorage.getItem(LS) ?? '{}');
  } catch {
    return {};
  }
};
export function useMktTable(id: string | null | undefined): MktTableDoc | null | undefined {
  const [v, setV] = useState<MktTableDoc | null | undefined>(undefined);
  useEffect(() => {
    if (!id) return setV(null);
    if (DATA_MODE === 'local') {
      const load = () => setV(readLocal()[id] ?? null);
      load();
      window.addEventListener('gd-mkt', load);
      return () => window.removeEventListener('gd-mkt', load);
    }
    return onSnapshot(
      doc(db, 'mktTables', id),
      (d) => setV(d.exists() ? (d.data() as MktTableDoc) : null),
      () => setV(null),
    );
  }, [id]);
  return v;
}
export async function saveMktTable(id: string, data: MktTableDoc) {
  if (new Blob([data.csv]).size > 900_000) throw new Error('CSV 가 너무 커요 (900KB 넘음) — 칸이나 줄을 줄여서 다시 올려 주세요');
  const v = { ...data, updatedAt: new Date().toISOString() };
  if (DATA_MODE === 'local') {
    const all = readLocal();
    all[id] = v;
    localStorage.setItem(LS, JSON.stringify(all));
    window.dispatchEvent(new Event('gd-mkt'));
    return;
  }
  await setDoc(doc(db, 'mktTables', id), v);
}
export async function deleteMktTable(id: string) {
  if (DATA_MODE === 'local') {
    const all = readLocal();
    delete all[id];
    localStorage.setItem(LS, JSON.stringify(all));
    window.dispatchEvent(new Event('gd-mkt'));
    return;
  }
  await deleteDoc(doc(db, 'mktTables', id));
}
/** 파일 고르기 → CSV 글 */
export const readCsvFile = (f: File) => f.text();

// ---------- 칸 종류 알아보기 ----------
type ColKind = 'url' | 'email' | 'num' | 'date' | 'tags' | 'text';
const isUrl = (v: string) => /^https?:\/\//i.test(v) || /^[\w-]+\.(com|kr|net|io|me|co)(\/|$)/i.test(v);
const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** 날짜 글 → 'yyyy-mm-dd' (못 알아보면 '') */
export const dateKey = (v: string) => {
  const t = v.trim();
  let m = /^(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(t) || /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/.exec(t);
  if (m && MON[m[1].toLowerCase()]) return `${m[3]}-${String(MON[m[1].toLowerCase()]).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return '';
};
const isNum = (v: string) => /^-?[\d,]+(\.\d+)?\s*[kKmM만천]?$/.test(v);
function kindOf(head: string, vals: string[]): ColKind {
  const f = vals.filter(Boolean);
  if (!f.length) return 'text';
  const share = (fn: (v: string) => boolean) => f.filter(fn).length / f.length;
  if (share(isUrl) > 0.8 || (/url|link|링크|주소/i.test(head) && share(isUrl) > 0.3)) return 'url';
  if (share(isEmail) > 0.8 || (/e-?mail|이메일/i.test(head) && share(isEmail) > 0.3)) return 'email';
  if (share((v) => !!dateKey(v)) > 0.8) return 'date';
  if (share(isNum) > 0.9 && !/id|number|번호|no\.?$/i.test(head)) return 'num';
  const parts = f.flatMap((v) => v.split(/,\s*/));
  const distinct = new Set(parts).size;
  const avg = parts.reduce((a, b) => a + b.length, 0) / parts.length;
  if (/status|상태|project|프로젝트|sns|platform|플랫폼|country|나라|국가|language|언어|tag|태그|type|종류/i.test(head) && avg < 30) return 'tags';
  if (distinct <= Math.max(6, f.length * 0.25) && avg < 20 && f.length >= 3) return 'tags';
  return 'text';
}
// 상태 값은 뜻에 맞는 색, 나머지 태그는 차분한 한 가지 색
const TONE = {
  good: ['#e3f2e6', '#23703a'],
  warm: ['#e4eefa', '#1f5d99'],
  wait: ['#fbf0d6', '#8a6510'],
  bad: ['#f6e3e5', '#8f2d3c'],
  off: ['#eeeae8', '#7a6b66'],
  plain: ['#f4efec', '#5b4a42'],
} as const;
const statusTone = (v: string) => {
  const t = v.toLowerCase();
  if (/no reply|pending|대기|답 ?없/.test(t)) return TONE.wait;
  if (/no interest|declin|reject|거절|취소|cancel/.test(t)) return TONE.bad;
  if (/can'?t|unreach|못/.test(t)) return TONE.off;
  if (/confirm|done|complete|확정|완료|진행/.test(t)) return TONE.good;
  if (/interest|inbound|contact|관심|문의/.test(t)) return TONE.warm;
  return TONE.plain;
};
// 나라 · 언어 · 플랫폼 같은 태그는 값마다 다른 연한 색 (노션처럼)
const TAG_COLORS = [
  ['#fbe1ea', '#a32a5c'],
  ['#e1edfa', '#1f5d99'],
  ['#e3f2e6', '#23703a'],
  ['#fbf0d0', '#8a6510'],
  ['#fde8d7', '#a5520f'],
  ['#ece6f7', '#5a3e9a'],
  ['#eeeae8', '#5b4a42'],
] as const;
const hashColor = (v: string) => {
  let h = 0;
  for (const ch of v) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TAG_COLORS[h % TAG_COLORS.length];
};
const tagColor = (v: string, status = false) => (status ? statusTone(v) : hashColor(v));
const isStatusHead = (h: string) => /status|상태/i.test(h);
const numOf = (v: string) => {
  const m = /^(-?[\d,.]+)\s*([kKmM만천]?)$/.exec(v.trim());
  if (!m) return NaN;
  const n = parseFloat(m[1].replace(/,/g, ''));
  return n * ({ k: 1e3, K: 1e3, m: 1e6, M: 1e6, 천: 1e3, 만: 1e4 }[m[2] as 'k'] ?? 1);
};
const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}k` : n.toLocaleString());

function Cell({ kind, v, onTag, status }: { kind: ColKind; v: string; onTag: (t: string) => void; status?: boolean }) {
  if (!v) return null;
  if (kind === 'date') {
    const k = dateKey(v);
    return <span className="mkt-date" title={v}>{k ? k.slice(2).replace(/-/g, '.') : v}</span>;
  }
  if (kind === 'url') {
    const href = /^https?:/i.test(v) ? v : `https://${v}`;
    const txt = v.replace(/^https?:\/\/(www\.)?/i, '');
    return (
      <a href={href} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} title={v}>
        {txt.length > 28 ? `${txt.slice(0, 26)}…` : txt}
      </a>
    );
  }
  if (kind === 'email')
    return (
      <a href={`mailto:${v}`} onClick={(e) => e.stopPropagation()}>
        {v}
      </a>
    );
  if (kind === 'num') {
    const n = numOf(v);
    return <span className="mkt-num">{Number.isNaN(n) ? v : short(n)}</span>;
  }
  if (kind === 'tags')
    return (
      <span className="mkt-tags">
        {v.split(/,\s*/).filter(Boolean).map((t) => {
          const [bg, ink] = tagColor(t, status);
          return (
            <button
              key={t}
              type="button"
              className={`mkt-tag ${status ? 'st' : ''}`}
              style={{ background: bg, color: ink }}
              title="누르면 이 값만 보기"
              onClick={(e) => {
                e.stopPropagation();
                onTag(t);
              }}
            >
              {t}
            </button>
          );
        })}
      </span>
    );
  return <span className="mkt-text">{v}</span>;
}

/** 표 보기 (검색 · 칸 눌러 정렬 · 태그 눌러 거르기 · 줄 눌러 자세히) */
export function TableView({ head, rows, tools }: { head: string[]; rows: string[][]; tools?: React.ReactNode }) {
  const kinds = useMemo(() => head.map((h, i) => kindOf(h, rows.map((r) => r[i]))), [head, rows]);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<{ i: number; dir: 1 | -1 } | null>(null);
  const [tag, setTag] = useState<{ i: number; v: string } | null>(null);
  const [open, setOpen] = useState<string[] | null>(null);
  const shown = useMemo(() => {
    const ql = q.trim().toLowerCase();
    let l = rows.filter((r) => (!ql || r.some((c) => c.toLowerCase().includes(ql))) && (!tag || r[tag.i].split(/,\s*/).includes(tag.v)));
    if (sort) {
      const k = kinds[sort.i];
      l = [...l].sort((a, b) => {
        const x = a[sort.i];
        const y = b[sort.i];
        if (k === 'num') return ((numOf(x) || 0) - (numOf(y) || 0)) * sort.dir;
        if (k === 'date') return dateKey(x).localeCompare(dateKey(y)) * sort.dir;
        const nx = Number(x);
        const ny = Number(y);
        if (x && y && !Number.isNaN(nx) && !Number.isNaN(ny)) return (nx - ny) * sort.dir;
        return x.localeCompare(y, 'ko') * sort.dir;
      });
    }
    return l;
  }, [rows, q, tag, sort, kinds]);
  // 태그 칸별 개수 (위에 요약 칩)
  const summary = useMemo(() => {
    const i = kinds.findIndex((k, j) => k === 'tags' && isStatusHead(head[j]));
    if (i < 0) return null;
    const m = new Map<string, number>();
    for (const r of rows) for (const t of r[i].split(/,\s*/).filter(Boolean)) m.set(t, (m.get(t) ?? 0) + 1);
    return { i, list: [...m.entries()].sort((a, b) => b[1] - a[1]) };
  }, [rows, kinds, head]);

  return (
    <div className="mkt">
      <div className="mkt-bar">
        <input className="mkt-q" placeholder="🔍 검색 (아이디 · 이메일 · 메모 …)" value={q} onChange={(e) => setQ(e.target.value)} />
        {summary && (
          <select className="mkt-st" value={tag?.i === summary.i ? tag.v : ''} onChange={(e) => setTag(e.target.value ? { i: summary.i, v: e.target.value } : null)}>
            <option value="">{head[summary.i]} 전체</option>
            {summary.list.map(([v, n]) => (
              <option key={v} value={v}>
                {v} ({n})
              </option>
            ))}
          </select>
        )}
        {tag && (!summary || tag.i !== summary.i) && (
          <span className="mkt-filter">
            {head[tag.i]}: {tag.v}
            <button className="link small" onClick={() => setTag(null)}>
              ✕
            </button>
          </span>
        )}
        <span className="muted small mkt-count">{shown.length === rows.length ? `${rows.length}명` : `${shown.length} / ${rows.length}명`}</span>
        {tools && <span className="mkt-right">{tools}</span>}
      </div>
      <div className="mkt-scroll">
        <table className="mkt-table">
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={i} onClick={() => setSort(sort?.i === i ? (sort.dir === 1 ? { i, dir: -1 } : null) : { i, dir: 1 })} title="누르면 정렬">
                  {h} {sort?.i === i ? (sort.dir === 1 ? '▲' : '▼') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, ri) => (
              <tr key={ri} onClick={() => setOpen(r)}>
                {r.map((v, i) => (
                  <td key={i} className={`k-${kinds[i]} ${i === 0 ? 'first' : ''} ${i === 0 && /^(no\.?|number|#|번호|순번)$/i.test(head[0].trim()) ? 'idx' : ''}`}>
                    <Cell kind={kinds[i]} v={v} status={isStatusHead(head[i])} onTag={(t) => setTag({ i, v: t })} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="muted small mkt-empty">맞는 줄이 없어요</p>}
      </div>
      {open && (
        <div className="modal-backdrop" onClick={() => setOpen(null)}>
          <div className="modal mkt-detail" onClick={(e) => e.stopPropagation()}>
            <h3>{open[0] || '자세히'}</h3>
            <dl>
              {head.map((h, i) =>
                open[i] ? (
                  <div key={i}>
                    <dt>{h}</dt>
                    <dd>
                      <Cell kind={kinds[i] === 'text' && open[i].length > 40 ? 'text' : kinds[i]} status={isStatusHead(head[i])} v={open[i]} onTag={(t) => (setTag({ i, v: t }), setOpen(null))} />
                    </dd>
                  </div>
                ) : null,
              )}
            </dl>
            <div className="mk-actions">
              <span style={{ flex: 1 }} />
              <button onClick={() => setOpen(null)}>닫기</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** 표 한 개: 없으면 CSV 올리기 안내 · 있으면 표 + 다시 올리기 · 받기 */
// 크리에이터 표: 노션 CSV는 칸 순서가 보기 순서와 달라서, 노션 화면 순서로 맞춤 (모르는 칸은 뒤로)
const ORDERS: Record<string, string[]> = {
  creators_outreach: ['number', 'creator id', 'project', 'status', 'notes', 'date (dm)', 'date (email)', 'url', 'follower', 'email', 'sns', 'country', 'language'],
  // 진행된 크리에이터: 잘린 칸 이름(영수증… · payback…)은 앞부분으로 맞춤
  creators_active: ['#', 'creator id', '이름', 'status', 'rehire', '이메일', 'pillar', 'content', 'start date', 'due date', 'pre-review', '수정 횟수', 'final approval', '제작 지원비', '수고비', '계좌', '영수증', 'payback', 'creator url', 'notes', '언어'],
};
function reorder(p: { head: string[]; rows: string[][] }, order: string[]) {
  const key = (h: string) => h.replace(/^\uFEFF/, '').trim().toLowerCase();
  const rank = (h: string) => {
    const k = key(h);
    let i = order.indexOf(k);
    if (i < 0) i = order.findIndex((o) => k.startsWith(o));
    return i < 0 ? order.length : i;
  };
  const idx = p.head.map((_, i) => i).sort((a, b) => rank(p.head[a]) - rank(p.head[b]) || a - b);
  return { head: idx.map((i) => p.head[i]), rows: p.rows.map((r) => idx.map((i) => r[i] ?? '')) };
}

export function MktTableBox({ id, name, canEdit, by }: { id: string; name: string; canEdit: boolean; by: string }) {
  const t = useMktTable(id);
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const parsed = useMemo(() => {
    if (!t?.csv) return null;
    const p = parseCsv(t.csv);
    return ORDERS[id] ? reorder(p, ORDERS[id]) : p;
  }, [t?.csv, id]);
  const upload = async (f?: File | null) => {
    if (!f) return;
    try {
      const csv = await readCsvFile(f);
      const p = parseCsv(csv);
      if (!p.head.length || !p.rows.length) throw new Error('표 내용이 없어요 — CSV 파일인지 확인해 주세요');
      if (t?.csv && !confirm(`지금 표를 '${f.name}' (${p.rows.length}줄) 로 바꿀까요?`)) return;
      await saveMktTable(id, { name, csv, rows: p.rows.length, cols: p.head.length, by });
      setMsg(`✓ ${p.rows.length}줄 올렸어요`);
      window.setTimeout(() => setMsg(''), 3000);
    } catch (e) {
      setMsg((e as Error).message || '못 올렸어요 — deploy.bat 를 돌린 뒤 다시 해 주세요');
    }
    if (input.current) input.current.value = '';
  };
  const download = () => {
    if (!parsed) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + toCsv(parsed.head, parsed.rows)], { type: 'text/csv' }));
    a.download = `${name}.csv`;
    a.click();
  };
  const tools = (
    <>
      {msg && <span className="small mkt-msg">{msg}</span>}
      {canEdit && (
        <>
          <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={(e) => void upload(e.target.files?.[0])} />
          <button className="mkt-ib" onClick={() => input.current?.click()} title={t?.updatedAt ? `${t.updatedAt.slice(5, 10).replace('-', '.')}에 올림 · 새 CSV로 바꾸기` : 'CSV 올리기'}>
            ⬆ {t?.csv ? '다시 올리기' : 'CSV 올리기'}
          </button>
        </>
      )}
      {parsed && (
        <button className="mkt-ib" onClick={download} title="CSV로 받기">
          ⬇ 받기
        </button>
      )}
    </>
  );
  return (
    <div className="mkt-box">
      {!parsed && t !== undefined && <div className="mkt-tools">{tools}</div>}
      {t === undefined ? (
        <p className="muted small">불러오는 중…</p>
      ) : parsed ? (
        <TableView head={parsed.head} rows={parsed.rows} tools={tools} />
      ) : (
        <div className="mkt-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => (e.preventDefault(), canEdit && void upload(e.dataTransfer.files[0]))}>
          <b>아직 표가 없어요</b>
          <span className="muted small">노션 › 데이터베이스 › ⋯ › 내보내기 › CSV 로 받은 파일을 {canEdit ? '여기에 끌어다 놓거나 ⬆ CSV 올리기를 눌러 주세요' : '관리자가 올리면 보여요'}</span>
        </div>
      )}
    </div>
  );
}

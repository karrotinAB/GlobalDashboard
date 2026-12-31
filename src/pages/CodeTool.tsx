// 도구함 › 🔨 코드따기
//  ① 공급가 견적서 (제품명 · 규격 · 단가 · 수량 + 매입처코드) → 옆에 바이어 견적서 (고른 공식으로 단가)
//  ② 코드 연결: 08 코드 목록에서 이름이 비슷하고 바이어 단가가 같은 제품을 골라 제품코드 연결 (직접 써도 됨)
//  ③ 빈코드따기: 코드가 없는 제품만 → 제품코드 등록 형식 (형식 엑셀 그대로 + 정해진 칸만 바꿈) · 전체 / 줄별 복사
//  설정(오른쪽 위): 공식 · 업체 번호 (모두 공유) · 관리자 — 형식 엑셀 · 08 / 46 코드 엑셀 올리기 · 대분류는 페이지 위에서 고름
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFullName } from '../lib/fullName';
import { useAccess } from '../components/AuthGate';
import { isToolAdmin } from '../components/ToolsMenu';
import { useLeaveReqs } from '../lib/leaveReq';
import { Modal } from '../components/ui';
import {
  colIdx,
  colName,
  askNextFree,
  evalFormula,
  readCodes08,
  KINDS,
  type Kind,
  readTemplate,
  saveCodes,
  saveTemplate,
  similar,
  readKpop,
  saveKpop,
  askKpopScan,
  type KpopStore,
  useCodeStore,
  useFormulas,
  useVendors,
  type Vendor,
  type Formula,
} from '../lib/codeTool';

interface Item {
  id: string;
  name: string;
  spec?: string;
  price?: number; // 공급가 단가
  sale?: number; // 판매가 (대분류 46 에서 적음 · 공식의 y)
  buyer?: number; // 바이어 단가 직접 (공식 '✍ 자유설정' 일 때)
  qty?: number;
  code?: string; // 연결한 기존 제품코드
  mat?: string; // 제품재질 (AT)
}
interface Draft {
  vendor: string; // 매입처코드
  kind?: Kind; // 대분류 08 · 46 (한 견적서에 한 가지만)
  formulaId?: string;
  items: Item[];
  first?: string; // 새 제품코드 시작
  latestChecked?: boolean; // ② 🔍 최신 코드 확인하기를 눌렀나 (③ 신규제품코드설정 전에 꼭)
  due?: string; // 생산마스터 납기일자 (YYYY-MM-DD)
  poDate?: string; // 발주일자
  dues?: Record<string, string>; // 제품별 납기일자 (다르면)
}
const LS_EMP = 'gd:codeTool:emp'; // 담당자 사번 (사람마다 · 이 컴퓨터)
/** 생산마스터 형식 (A~AG) — 노란 칸 · 자동 칸은 비움 */
// 생산마스터는 V열(자재코드)까지만 복사 — 뒤 칸까지 붙이면 빈칸이 ERP 에 강제로 들어감
const MASTER_COPY_COLS = 22; // A ~ V
const MASTER_HEAD = ['원가번호', '[F9]제품코드', '제품명', '생산제품종수', '생산수량', '납기일자', '[F9]발주처', '', '최종납품처', '', '생산구분', '발주일자', '발주금액', '발주단가', '예정제작단가', '예정판매단가', '원가율', '담당자', '담당자명', '[F9]공정코드', '공정명', '[F9]자재코드', '자재명', '자재수량', '자재LOSS율', '자재단가', '자재금액', '[F9]제작거래처', '제작거래처명', '[F9]납품거래처', '납품거래처명', '납품예정일', '대금결재조건'];
const MASTER_SET = new Set(['B', 'C', 'D', 'E', 'F', 'G', 'I', 'K', 'L', 'N', 'R', 'T', 'V'].map(colIdx));
const dot = (iso?: string) => (iso ? iso.replace(/-/g, '.') : '');
const LS = 'gd:codeTool:draft';
const FREE = '__free'; // 바이어 견적서 '✍ 자유설정'
const uid = () => Math.random().toString(36).slice(2, 9);
const blank = (): Item => ({ id: uid(), name: '' });
const won = (n?: number | null) => (n === undefined || n === null || !isFinite(n) ? '' : Math.round(n * 100) / 100 === Math.round(n) ? Math.round(n).toLocaleString('en-US') : n.toLocaleString('en-US', { maximumFractionDigits: 2 }));
const numIn = (s: string) => {
  const t = s.replace(/[,\s₩$]/g, '');
  return t === '' || isNaN(Number(t)) ? undefined : Number(t);
};
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** 엑셀에 붙여넣기: 글자 칸은 '텍스트'로 (08 · 01 같은 앞자리 0 이 안 없어지게) · 숫자 칸은 숫자로 */
async function copyCells(rows: (string | number)[][]) {
  const tsv = rows.map((r) => r.map((v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\r\n');
  const html =
    '<html><head><meta charset="utf-8"></head><body><table>' +
    rows
      .map(
        (r) =>
          '<tr>' +
          r
            .map((v) => (typeof v === 'number' ? `<td x:num="${v}">${v}</td>` : `<td style="mso-number-format:'\\@'">${esc(String(v ?? ''))}</td>`))
            .join('') +
          '</tr>',
      )
      .join('') +
    '</table></body></html>';
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([tsv], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
  } catch {
    await navigator.clipboard.writeText(tsv);
  }
}
/** 금액: 단가 × 수량 = 총 */
const amtOf = (price?: number, qty?: number) =>
  price === undefined ? '' : (
    <>
      <span className="ct-calc">
        {won(price)} × {qty ?? 1} =
      </span>{' '}
      <b>{won(price * (qty ?? 1))}</b>
    </>
  );
/** 제품코드 형식: 지금 형식의 열 → 제목 (형식이 바뀌어 열이 밀려도 제목으로 찾음)
 *  [제목, 같은 제목 중 몇 번째, 제목 칸에서 오른쪽으로 몇 칸] — 제목 없는 칸(이름 칸)은 옆 제목 기준 */
const FIELD: Record<string, [string, number, number]> = {
  A: ['제품코드', 0, 0],
  B: ['대분류', 0, 0],
  C: ['중분류', 0, 0],
  D: ['중분류명', 0, 0],
  E: ['제품명(한글)', 0, 0],
  F: ['제품명(닉네임)', 0, 0],
  G: ['제품명(영문)', 0, 0],
  H: ['규격', 0, 0],
  U: ['출고단가(원화)', 0, 0],
  V: ['출고단가(외화)', 0, 0],
  W: ['판매가', 0, 0],
  AT: ['제품재질', 0, 0],
  AU: ['패키지규격', 0, 0],
  AX: ['매입처', 0, 0],
  BH: ['기획팀', -1, 0],
  BI: ['기획팀', -1, 1],
  BJ: ['중량', -1, 0],
  BK: ['팀구분NEW', -1, 0],
  BL: ['팀구분NEW', -1, 1],
  BM: ['대분류', 1, 0],
  BN: ['대분류', 1, 1],
  BO: ['중분류', -1, 0],
  BP: ['중분류', -1, 1],
  BQ: ['소분류', -1, 0],
  BR: ['소분류', -1, 1],
  CI: ['비품대분류', 0, 0],
  CJ: ['비품대분류', 0, 1],
  CK: ['비품세부분류', 0, 0],
  CL: ['비품세부분류', 0, 1],
  CE: ['매대구분', 0, 0],
  CF: ['매대구분', 0, 1],
  CV: ['수출대분류', 0, 0],
  CW: ['수출대분류명', 0, 0],
  CX: ['수출대분류영문명', 0, 0],
  CY: ['수출중분류', 0, 0],
  CZ: ['수출중분류명', 0, 0],
  DA: ['수출중분류영문명', 0, 0],
};
const normH = (h: string) => h.replace(/\[F9\]|[*\s]/g, '');
/** 올린 형식의 제목으로 열 번호 찾기 (못 찾으면 지금 형식의 열) */
const colResolver = (headers: string[]) => {
  const memo: Record<string, number> = {};
  return (letter: string) => {
    if (letter in memo) return memo[letter];
    const f = FIELD[letter];
    let at = colIdx(letter);
    if (f && headers.length && f[1] < 0) {
      // 같은 제목이 여러 번이면 원래 자리에서 가장 가까운 것
      let best = -1;
      for (let k = 0; k < headers.length; k++) if (normH(headers[k]) === f[0] && (best < 0 || Math.abs(k - at) < Math.abs(best - at))) best = k;
      if (best >= 0) at = best + f[2];
    } else if (f && headers.length) {
      let n = 0;
      for (let k = 0; k < headers.length; k++)
        if (normH(headers[k]) === f[0] && n++ === f[1]) {
          at = k + f[2];
          break;
        }
    }
    return (memo[letter] = at);
  };
};
const nextCode = (c: string, n = 1) => (/^\d+$/.test(c) ? String(BigInt(c) + BigInt(n)).padStart(c.length, '0') : '');

export default function CodeTool() {
  const access = useAccess();
  const admin = isToolAdmin(access);
  const [formulas, fx] = useFormulas();
  const [vendors, vx] = useVendors();
  const myName = useFullName(access.email) || access.email.split('@')[0]; // 주소록 · 대시보드 사용자 이름 (없으면 이메일 앞부분)
  const store = useCodeStore();
  const [d, setD0] = useState<Draft>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(LS) || 'null') as Draft | null;
      if (v?.items?.length) return v;
    } catch {
      /* 무시 */
    }
    return { vendor: '', items: [blank(), blank(), blank()] };
  });
  const setD = (f: (d: Draft) => Draft) =>
    setD0((x) => {
      const n = f(x);
      try {
        localStorage.setItem(LS, JSON.stringify(n));
      } catch {
        /* 무시 */
      }
      return n;
    });
  const vendorName = vendors.find((v) => v.code === d.vendor.trim())?.name;
  const setItem = (id: string, p: Partial<Item>) => setD((x) => ({ ...x, items: x.items.map((i) => (i.id === id ? { ...i, ...p } : i)) }));
  const [setting, setSetting] = useState(false);
  const [kpopOpen, setKpopOpen] = useState(false);
  const [openNew, setOpenNew] = useState(false);
  const [copied, setCopied] = useState('');
  const flash = (k: string) => {
    setCopied(k);
    setTimeout(() => setCopied((c) => (c === k ? '' : c)), 1400);
  };

  // ✍ 자유설정: 공식 없이 바이어 단가를 직접 씀 (08 · 46 상관없이)
  const free = d.formulaId === FREE;
  const formula: Formula | undefined = free ? undefined : formulas.find((f) => f.id === d.formulaId) ?? formulas[0];
  const buyerOf = (i: Item): { v?: number; err?: string } => {
    if (free) return { v: i.buyer };
    if (i.price === undefined) return {};
    if (!formula) return { err: '공식 없음' };
    try {
      return { v: evalFormula(formula.expr, i.price, i.sale) };
    } catch (e) {
      return { err: (e as Error).message };
    }
  };
  const items = d.items;
  const filled = items.filter((i) => i.name.trim());
  const sum = (f: (i: Item) => number | undefined) => filled.reduce((a, i) => a + (f(i) ?? 0) * (i.qty ?? 1), 0);
  const supTotal = sum((i) => i.price);
  const buyTotal = sum((i) => buyerOf(i).v);

  // 엑셀에서 여러 줄 붙여넣기: 제품명 · (규격) · 단가 · (수량)
  const is46 = (d.kind ?? '08') === '46';
  const pasteRows = (at: number, text: string) => {
    const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
    if (lines.length < 2 && !text.includes('\t')) return false;
    const rows: Item[] = lines.map((l) => {
      const c = l.split('\t').map((x) => x.trim());
      const nums = c.map((x) => numIn(x));
      if (is46 && c.length >= 5) return { id: uid(), name: c[0], spec: c[1] || undefined, price: nums[2], sale: nums[3], qty: nums[4] }; // 46: 제품명 · 규격 · 단가 · 판매가 · 수량
      if (c.length >= 4) return { id: uid(), name: c[0], spec: c[1] || undefined, price: nums[2], qty: nums[3] };
      if (c.length === 3) return nums[2] !== undefined && nums[1] !== undefined ? { id: uid(), name: c[0], price: nums[1], qty: nums[2] } : { id: uid(), name: c[0], spec: c[1] || undefined, price: nums[2] };
      if (c.length === 2) return { id: uid(), name: c[0], price: nums[1] };
      return { id: uid(), name: c[0] };
    });
    setD((x) => {
      const list = [...x.items];
      list.splice(at, rows.length, ...rows);
      return { ...x, items: list };
    });
    return true;
  };

  // ② 비슷한 제품 (08 코드 목록) — 바이어 단가가 같은 것 먼저
  const kind: Kind = d.kind ?? '08';
  const kc = store.codes[kind];
  const list = kc?.list ?? [];
  const sugg = useMemo(() => {
    const m = new Map<string, { code: string; name: string; price: number | null; sim: number; same: boolean }[]>();
    if (!list.length) return m;
    for (const i of filled) {
      const b = is46 && i.sale !== undefined ? i.sale : buyerOf(i).v; // 46 은 적은 판매가와 비교
      const full = `${i.name} ${i.spec ?? ''}`;
      const scored = list
        .map(([code, name, price]) => {
          const sim = Math.max(similar(i.name, name), similar(full, name));
          const diff = b !== undefined && price !== null ? Math.abs(price - b) : Infinity;
          // 단가: 반올림 차이 (1% · 최소 10원) 까지는 같은 걸로
          const same = b !== undefined && diff <= Math.max(10, b * 0.01);
          const near = b ? Math.max(0, 1 - diff / b) : 0; // 단가가 가까울수록 1
          return { code, name, price, sim, same, score: sim + near * 0.6 };
        })
        .filter((x) => x.sim >= 0.35 || (x.same && x.sim >= 0.15))
        // 단가 같은 것 → (이름 + 단가 가까움) → 최신 코드
        .sort((a, b2) => Number(b2.same) - Number(a.same) || b2.score - a.score || (b2.code > a.code ? 1 : -1))
        .slice(0, 8);
      m.set(i.id, scored);
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, filled.map((i) => `${i.id}|${i.name}|${i.price}|${i.sale}`).join(','), formula?.expr, is46]);

  // ③ 코드가 없는 제품 → 새 제품코드 (첫 칸만 쓰면 +1 씩)
  const need = filled.filter((i) => !i.code?.trim());
  const tpl = store.template;
  const headers = tpl?.headers ?? [];
  const width = Math.max(headers.length, colIdx('DC') + 1);
  const col = useMemo(() => colResolver(headers), [headers]);
  const codeRow = (i: Item, code: string): (string | number)[] => {
    const r: (string | number)[] = Array.from({ length: width }, (_, k) => tpl?.row[k] ?? '');
    const set = (c: string, v: string | number | undefined) => (r[col(c)] = v ?? '');
    // 제품명: 08 = '(코드) 이름 규격' · 46 = 이름만
    const nm = is46 ? i.name.trim() : `(${code}) ${i.name.trim()}${i.spec?.trim() ? ` ${i.spec.trim()}` : ''}`;
    set('A', kind);
    set('B', kind);
    set('C', is46 ? 'B0' : 'A0'); // 중분류 (중분류명 D 는 ERP 가 채움)
    set('D', '');
    set('E', nm);
    set('F', nm);
    set('G', is46 ? 'K-POP GOODS' : 'DISPLAY'); // 제품명(영문)
    set('H', i.spec?.trim());
    set('U', '');
    set('V', '');
    // 판매가 (W): 08 = 바이어 단가 · 46 = ① 에 적은 판매가(y)
    const w = is46 ? i.sale : buyerOf(i).v;
    set('W', w !== undefined ? Math.round(w * 100) / 100 : '');
    set('AT', i.mat?.trim());
    set('AU', i.spec?.trim());
    set('AX', d.vendor.trim());
    if (is46) {
      // 46 (케이팝): 기획4팀 · 디지털(03) › 음향기기(02) › 특정매입(99) › 케이팝굿즈(02) · 중량은 비움
      set('BH', '04');
      set('BI', '기획4팀');
      set('BJ', '');
      set('BK', '03');
      set('BL', '디지털');
      set('BM', '02');
      set('BN', '음향기기');
      set('BO', '99');
      set('BP', '특정매입');
      set('BQ', '02');
      set('BR', '케이팝굿즈');
    } else {
      set('BM', '01');
      set('BN', '비매품(해외사업부)');
    }
    for (const c of ['CI', 'CJ', 'CK', 'CL']) set(c, ''); // 비품대분류 · 세부분류는 늘 비움
    if (is46) {
      // 매대구분 041 (V)케이팝
      set('CE', '041');
      set('CF', '(V)케이팝');
      // 수출 대분류 12 케이팝 (K-POP) · 수출 중분류 02 굿즈 (GOODS)
      set('CV', '12');
      set('CW', '케이팝');
      set('CX', 'K-POP');
      set('CY', '02');
      set('CZ', '굿즈');
      set('DA', 'GOODS');
    }
    return r;
  };
  const ONLY46 = ['BH', 'BI', 'BJ', 'BK', 'BL', 'BO', 'BP', 'BQ', 'BR', 'CE', 'CF', 'CV', 'CW', 'CX', 'CY', 'CZ', 'DA'];
  const CHANGED = new Set(Object.keys(FIELD).filter((c) => is46 || !ONLY46.includes(c)).map(col));
  const first = (d.first ?? '').trim();
  const codeRows = need.map((i, k) => ({ i, code: first ? nextCode(first, k) : '' }));
  // 담당자 사번: 대체휴가 신청서 (도구함 › 출장신청서) 에 저장한 내 사번 — 없으면 여기서 적기 (이 컴퓨터에 기억)
  const leaves = useLeaveReqs(access.email);
  const leaveEmp = [...(leaves ?? [])].sort((a, b) => (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt)).find((x) => x.empNo?.trim())?.empNo?.trim() ?? '';
  const [empIn, setEmp0] = useState(() => {
    try {
      return localStorage.getItem(LS_EMP) ?? '';
    } catch {
      return '';
    }
  });
  const setEmp = (v: string) => {
    setEmp0(v);
    try {
      localStorage.setItem(LS_EMP, v);
    } catch {
      /* 무시 */
    }
  };
  const emp = leaveEmp || empIn;
  const masterRow = (i: Item, code: string, nm: string): (string | number)[] => {
    const r: (string | number)[] = Array.from({ length: MASTER_HEAD.length }, () => '');
    const set = (c: string, v: string | number | undefined) => (r[colIdx(c)] = v ?? '');
    set('B', code);
    set('C', nm);
    set('D', 1);
    set('E', i.qty ?? 1);
    set('F', dot(d.dues?.[i.id] || d.due));
    set('G', d.vendor.trim());
    set('I', '9999');
    set('K', '01 신제품');
    set('L', dot(d.poDate));
    set('N', i.price ?? '');
    set('R', emp.trim());
    set('T', '03');
    set('V', '301013');
    return r;
  };
  // 복사 전에: 비어 있는 칸
  const nmOf = (i: Item) => i.name.trim() || '(이름 없음)';
  const codeGaps: string[] = [];
  if (!first) codeGaps.push('첫 제품코드 (A~F)');
  if (!d.vendor.trim()) codeGaps.push('매입처코드 (AX) — ① 위에서');
  for (const i of need) {
    const miss = [!i.mat?.trim() && '제품재질 (AT)', (is46 ? i.sale === undefined && '판매가 (W) — ① 판매가(y) 칸' : buyerOf(i).v === undefined && (free ? '판매가 (W) — 바이어 견적서에 단가 쓰기' : '판매가 (W) — 단가 · 공식 확인'))].filter(Boolean);
    if (miss.length) codeGaps.push(`${nmOf(i)}: ${miss.join(', ')}`);
  }
  const masterGaps: string[] = [];
  if (!first) masterGaps.push('제품코드 (B)');
  if (!d.vendor.trim()) masterGaps.push('발주처 (G) — ① 의 매입처코드와 같은 값');
  if (!d.poDate) masterGaps.push('발주일자 (L)');
  if (!emp.trim()) masterGaps.push('담당자 사번 (R)');
  for (const i of need) {
    const miss = [!(d.dues?.[i.id] || d.due) && '납기일자 (F)', i.price === undefined && '발주단가 (N)', i.qty === undefined && '생산수량 (E) — 안 적어서 1'].filter(Boolean);
    if (miss.length) masterGaps.push(`${nmOf(i)}: ${miss.join(', ')}`);
  }
  const okCopy = (gaps: string[]) => !gaps.length || confirm(`아직 비어 있는 칸이 있어요:\n· ${gaps.join('\n· ')}\n\n그래도 복사할까요?`);
  const lastKnown = kc?.meta.last || undefined;
  const [checking, setChecking] = useState('');
  const checkNew = async (from: 'latest' | 'new' = 'latest') => {
    if (!lastKnown) return alert(`관리자가 ${kind} 코드 엑셀을 아직 안 올렸어요 — 첫 제품코드를 직접 써 주세요.`);
    if (from === 'new' && !d.latestChecked) return alert('먼저 ② 코드 연결의 🔍 최신 코드 확인하기를 눌러 주세요.');
    setChecking('회사에 물어보는 중…');
    try {
      const r = await askNextFree(lastKnown, Math.max(1, need.length));
      setD((x) => ({ ...x, first: r.next, latestChecked: true }));
      setChecking(
        r.found.length
          ? `${r.found.map((f) => f[0]).join(', ')} 은 이미 있어서 건너뛰었어요${r.done ? '' : ' — 더 있을 수 있어요, 한 번 더 눌러 주세요'}`
          : `${r.next}${need.length > 1 ? ` ~ ${nextCode(r.next, need.length - 1)}` : ''} 은 아직 없는 코드예요`,
      );
    } catch (e) {
      setD((x) => ({ ...x, first: x.first || nextCode(lastKnown), latestChecked: true })); // 눌렀으면 됨 (API 못 불러도 안내 보고 직접 확인)
      const code = (e as { code?: string }).code ?? '';
      const why = /internal|not-found|unavailable/.test(code) ? '서버 함수가 아직 안 올라갔어요 — deploy.bat 을 돌려 주세요' : (e as Error).message;
      setChecking(`⚠ 회사 API 를 못 불렀어요 (${why}) — 마지막 코드 +1 을 넣었어요. 확인 후 써 주세요`);
    }
  };

  return (
    <div className="page ct">
      <div className="page-head ct-head">
        <div>
          <h1>🔨 코드따기</h1>
          <p className="muted small">공급가 견적서 → 바이어 견적서 → 기존 코드 연결 → 없는 건 새 코드 따기</p>
          <div className="ct-kind">
            <span>대분류</span>
            <div className="ct-kind-seg" role="radiogroup">
              {KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  className={kind === k ? 'on' : ''}
                  onClick={() => {
                    if (k === kind) return;
                    if (d.first && !confirm(`대분류를 ${k} 로 바꿀까요? ③ 첫 제품코드는 비워지고, 최신 코드 확인하기를 다시 눌러야 해요.`)) return;
                    setD((x) => ({ ...x, kind: k, first: undefined, latestChecked: false }));
                  }}
                >
                  {k}
                </button>
              ))}
            </div>
            <button type="button" className="ct-ghost ct-kpop-btn" onClick={() => setKpopOpen(true)} title="KPOP 앨범 이름으로 바코드 찾기">
              🎵 KPOP 바코드 찾기
            </button>
            <span className="warn small">⚠ 한 번에 한 가지 대분류만 해 주세요 (08 과 46 을 한 견적서에 섞지 않기)</span>
          </div>
        </div>
        <div className="ct-head-act">
          <button type="button" className="ct-ghost" onClick={() => confirm('적은 내용을 모두 지우고 새로 시작할까요?') && setD((x) => ({ vendor: '', kind: x.kind, items: [blank(), blank(), blank()] }))}>
            🗑 새로 시작
          </button>
          <button type="button" className="ct-ghost" onClick={() => setSetting(true)} title="공식 · 형식 엑셀">
            ⚙️ 설정
          </button>
        </div>
      </div>

      {/* ① 견적서 */}
      <section className="card ct-sec">
        <div className="ct-sec-head">
          <h2>① 견적서</h2>
          <label className="ct-vendor">
            매입처코드{' '}
            <input
              list="ct-vendors"
              value={d.vendor}
              onChange={(e) => setD((x) => ({ ...x, vendor: e.target.value }))}
              onBlur={(e) => {
                // 업체 이름을 그대로 적었으면 → 번호로
                const t = e.target.value.trim().toLowerCase();
                const v = t && !vendors.some((x) => x.code === e.target.value.trim()) ? vendors.filter((x) => x.name.toLowerCase().includes(t)) : [];
                if (v.length === 1) setD((x) => ({ ...x, vendor: v[0].code }));
              }}
              placeholder="업체명 또는 코드"
              title="업체 이름이나 번호를 쓰면 ⚙️ 설정의 업체 번호에서 찾아요"
            />
            {vendorName && <span className="ct-vname">{vendorName}</span>}
          </label>
          <datalist id="ct-vendors">
            {vendors.map((v) => (
              <option key={v.id} value={v.code}>
                {v.name}
              </option>
            ))}
          </datalist>
        </div>
        <div className="ct-quotes">
          <div className="ct-q">
            <h3>공급가 견적서</h3>
            <table className="ct-t ct-sup">
              <thead>
                <tr>
                  <th className="ct-name">제품명</th>
                  <th className="ct-spec">규격 (선택)</th>
                  <th className="r ct-num">단가{is46 && ' (공급가)'}</th>
                  {is46 && <th className="r ct-num" title="공식에서 y 로 써요">판매가 (y)</th>}
                  <th className="r ct-qty">수량</th>
                  <th className="r ct-amtc">금액 (단가 × 수량)</th>
                  <th className="ct-xc" />
                </tr>
              </thead>
              <tbody>
                {items.map((i, k) => (
                  <tr key={i.id}>
                    <td>
                      <input value={i.name} placeholder={k === 0 ? '엑셀에서 여러 줄 붙여넣어도 돼요' : ''} onChange={(e) => setItem(i.id, { name: e.target.value })} onPaste={(e) => pasteRows(k, e.clipboardData.getData('text/plain')) && e.preventDefault()} />
                    </td>
                    <td className="ct-spec">
                      <input value={i.spec ?? ''} onChange={(e) => setItem(i.id, { spec: e.target.value || undefined })} />
                    </td>
                    <td className="r">
                      <input className="r" inputMode="decimal" value={i.price ?? ''} onChange={(e) => setItem(i.id, { price: numIn(e.target.value) })} />
                    </td>
                    {is46 && (
                      <td className="r">
                        <input className="r" inputMode="decimal" value={i.sale ?? ''} onChange={(e) => setItem(i.id, { sale: numIn(e.target.value) })} />
                      </td>
                    )}
                    <td className="r ct-qty">
                      <input className="r" inputMode="numeric" value={i.qty ?? ''} placeholder="1" onChange={(e) => setItem(i.id, { qty: numIn(e.target.value) })} />
                    </td>
                    <td className="r ct-amt">{amtOf(i.price, i.qty)}</td>
                    <td>
                      <button type="button" className="ct-x" title="이 줄 지우기" onClick={() => setD((x) => ({ ...x, items: x.items.length > 1 ? x.items.filter((y) => y.id !== i.id) : [blank()] }))}>
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={is46 ? 5 : 4}>
                    <button type="button" className="link small" onClick={() => setD((x) => ({ ...x, items: [...x.items, blank()] }))}>
                      + 줄 추가
                    </button>
                  </td>
                  <td className="r">
                    <b>{won(supTotal)}</b>
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="ct-q ct-buyer">
            <div className="ct-q-head">
              <h3>바이어 견적서</h3>
              <select value={free ? FREE : formula?.id ?? ''} onChange={(e) => setD((x) => ({ ...x, formulaId: e.target.value }))}>
                {!formulas.length && !free && <option value="">공식을 먼저 만들어 주세요 (⚙️ 설정)</option>}
                {formulas.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
                <option value={FREE}>✍ 자유설정 (직접 쓰기)</option>
              </select>
              <button
                type="button"
                className="ct-copy"
                onClick={() => {
                  void copyCells([['제품명', '규격', '단가', '수량', '금액'], ...filled.map((i) => [i.name, i.spec ?? '', buyerOf(i).v ?? '', i.qty ?? 1, buyerOf(i).v !== undefined ? buyerOf(i).v! * (i.qty ?? 1) : ''])]);
                  flash('buyer');
                }}
              >
                {copied === 'buyer' ? '✓ 복사됨' : '📋 복사'}
              </button>
            </div>
            {free ? (
              <p className="muted small ct-fx">✍ 자유설정: 바이어 단가를 칸에 직접 써요 (공식 계산 없음)</p>
            ) : (
              formula && <p className="muted small ct-fx">공식: <code>{formula.expr}</code> (x = 공급가 단가)</p>
            )}
            <table className="ct-t">
              <thead>
                <tr>
                  <th>제품명</th>
                  <th className="r">단가</th>
                  <th className="r">금액 (단가 × 수량)</th>
                </tr>
              </thead>
              <tbody>
                {filled.map((i) => {
                  const b = buyerOf(i);
                  return (
                    <tr key={i.id}>
                      <td className="ct-nm">
                        {i.name}
                        {i.spec ? <span className="muted"> {i.spec}</span> : null}
                      </td>
                      <td className="r">
                        {free ? (
                          <input className="r ct-buy-in" inputMode="decimal" value={i.buyer ?? ''} placeholder="단가" onChange={(e) => setItem(i.id, { buyer: numIn(e.target.value) })} />
                        ) : b.err ? (
                          <span className="ct-err" title={b.err}>⚠</span>
                        ) : (
                          won(b.v)
                        )}
                      </td>
                      <td className="r ct-amt">{amtOf(b.v, i.qty)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2} className="muted small">합계</td>
                  <td className="r">
                    <b>{won(buyTotal)}</b>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </section>

      {/* ② 코드 연결 */}
      <section className="card ct-sec">
        <div className="ct-sec-head">
          <h2>② 코드 연결</h2>
          <span className="muted small">
            {list.length ? `${kind} 코드 ${list.length.toLocaleString()}개 (마지막 ${lastKnown ?? ''})에서 이름이 비슷한 제품 — 바이어 단가가 같으면 ✓ · 누르면 연결` : `기존 제품코드가 있으면 직접 써 주세요 (관리자가 ${kind} 코드 엑셀을 올리면 비슷한 제품을 찾아 줘요)`}
          </span>
          <span className="ct-sp" />
          <button type="button" className="ct-ghost" disabled={checking.endsWith('…')} onClick={() => void checkNew()} title={lastKnown ? `${kind} 코드 마지막 ${lastKnown} 뒤에 새로 딴 코드를 회사에서 찾아 목록에 더하고, ③ 첫 제품코드도 넣어요` : `관리자가 ${kind} 코드 엑셀을 올리면 쓸 수 있어요`}>
            🔍 최신 코드 확인하기
          </button>
        </div>
        {checking && <p className={checking.startsWith('⚠') ? 'ct-warn' : 'muted small'}>{checking}</p>}
        {!filled.length ? (
          <p className="muted small">① 에 제품을 먼저 적어 주세요.</p>
        ) : (
          <table className="ct-t ct-link">
            <thead>
              <tr>
                <th>제품명</th>
                <th className="r">바이어 단가</th>
                <th>제품코드</th>
                {list.length > 0 && <th>비슷한 제품</th>}
              </tr>
            </thead>
            <tbody>
              {filled.map((i) => (
                <tr key={i.id} className={i.code ? 'ok' : ''}>
                  <td className="ct-nm">
                    {i.name}
                    {i.spec ? <span className="muted"> {i.spec}</span> : null}
                  </td>
                  <td className="r">{won(buyerOf(i).v)}</td>
                  <td className="ct-code">
                    <input value={i.code ?? ''} placeholder="없으면 비워 두기" onChange={(e) => setItem(i.id, { code: e.target.value.trim() || undefined })} />
                  </td>
                  {list.length > 0 && (
                    <td className="ct-sugg">
                      {(sugg.get(i.id) ?? []).map((s) => (
                        <button key={s.code} type="button" className={`ct-chip ${s.same ? 'same' : ''} ${i.code === s.code ? 'on' : ''}`} onClick={() => setItem(i.id, { code: i.code === s.code ? undefined : s.code })} title={`${s.code} · ${s.name} · ₩${won(s.price)}`}>
                          {s.same ? '✓ ' : ''}
                          <b>{s.code}</b> {s.name.replace(/^\(\d+\)\s*/, '')} · ₩{won(s.price)}
                        </button>
                      ))}
                      {!(sugg.get(i.id) ?? []).length && <span className="muted small">비슷한 제품 없음</span>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="ct-new-bar">
          <button type="button" className={`primary ct-new-btn ${openNew ? 'on' : ''}`} onClick={() => setOpenNew(!openNew)} disabled={!need.length && !openNew}>
            {openNew ? '▲ 빈코드따기 닫기' : `▼ 빈코드따기${need.length ? ` (${need.length}개)` : ''}`}
          </button>
          {!need.length && filled.length > 0 && <span className="muted small">모든 제품에 코드가 연결됐어요</span>}
        </div>
      </section>

      {/* ③ 코드 따기 */}
      {openNew && (
        <section className="card ct-sec">
          <div className="ct-sec-head">
            <h2>③ 제품코드 따기</h2>
            <button type="button" className="ct-ghost" disabled={checking.endsWith('…')} onClick={() => void checkNew('new')} title={d.latestChecked ? '회사에 최신 코드를 한 번 더 물어보고, 비어 있는 코드로 첫 제품코드를 넣어요' : '먼저 ② 의 🔍 최신 코드 확인하기를 눌러 주세요'}>
              🔢 신규제품코드설정
            </button>
            {lastKnown && !d.latestChecked && <span className="warn small">먼저 ② 🔍 최신 코드 확인하기</span>}
            <label className="ct-vendor">
              첫 제품코드 <input value={d.first ?? ''} onChange={(e) => setD((x) => ({ ...x, first: e.target.value.trim() }))} placeholder={`예: ${kind}003100`} />
            </label>
            <span className="ct-sp" />
            <button
              type="button"
              className="ct-copy"
              disabled={!first}
              onClick={() => {
                if (lastKnown && !d.latestChecked) return alert('제품코드를 만들기 전에 먼저 ② 코드 연결의 🔍 최신 코드 확인하기를 눌러 주세요.');
                if (!okCopy(codeGaps)) return;
                void copyCells(codeRows.map((x) => codeRow(x.i, x.code)));
                flash('all');
              }}
            >
              {copied === 'all' ? '✓ 복사됨' : '📋 전체 복사'}
            </button>
            <button
              type="button"
              className="ct-ghost"
              disabled={!first}
              onClick={() => {
                if (lastKnown && !d.latestChecked) return alert('제품코드를 만들기 전에 먼저 ② 코드 연결의 🔍 최신 코드 확인하기를 눌러 주세요.');
                if (!okCopy(codeGaps)) return;
                void copyCells([headers.length ? headers : Array.from({ length: width }, (_, k) => colName(k)), ...codeRows.map((x) => codeRow(x.i, x.code))]);
                flash('allh');
              }}
            >
              {copied === 'allh' ? '✓ 복사됨' : '제목줄 포함'}
            </button>
          </div>
          {!tpl && (
            <p className="ct-warn">
              ⚠ 형식 엑셀이 아직 없어서 정해진 칸만 채워져요. {admin ? '⚙️ 설정에서 형식 엑셀을 올려 주세요.' : '관리자에게 형식 엑셀을 올려 달라고 해 주세요.'}
            </p>
          )}
          {checking && <p className={checking.startsWith('⚠') ? 'ct-warn' : 'muted small'}>{checking}</p>}
          {!first && <p className="muted small">첫 제품코드를 쓰면 다음 제품부터 +1 씩 붙어요.</p>}
          {codeGaps.length > 0 ? (
            <div className="ct-warn ct-gaps">
              <b>⚠ 복사 전에 채워 주세요</b> <span className="muted small">(분홍 칸 · 제품재질은 표의 AT 칸에 바로 써요)</span>
              <ul>
                {codeGaps.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </div>
          ) : (
            need.length > 0 && <p className="ct-okline">✓ 비어 있는 칸 없음</p>
          )}
          <div className="ct-wide">
            <table className="ct-x-t">
              <thead>
                <tr>
                  <th className="ct-row-copy" />
                  {Array.from({ length: width }, (_, k) => (
                    <th key={k} className={CHANGED.has(k) ? 'chg' : ''} title={headers[k] || colName(k)}>
                      <span className="ct-col">{colName(k)}</span>
                      {headers[k] || ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {codeRows.map((x) => {
                  const r = codeRow(x.i, x.code);
                  return (
                    <tr key={x.i.id}>
                      <td className="ct-row-copy">
                        <button
                          type="button"
                          title="이 줄만 복사"
                          disabled={!first}
                          onClick={() => {
                            void copyCells([r]);
                            flash(x.i.id);
                          }}
                        >
                          {copied === x.i.id ? '✓' : '📋'}
                        </button>
                      </td>
                      {r.map((v, k) =>
                        k === col('AT') ? (
                          <td key={k} className={`chg ct-due ${x.i.mat?.trim() ? '' : 'ct-empty'}`}>
                            <input value={x.i.mat ?? ''} placeholder="재질" onChange={(e) => setItem(x.i.id, { mat: e.target.value || undefined })} />
                          </td>
                        ) : (
                          <td key={k} className={`${CHANGED.has(k) ? 'chg' : ''} ${(k === col('W') || k === col('AX') || k === col('E')) && v === '' ? 'ct-empty' : ''}`}>
                            {typeof v === 'number' ? won(v) : v}
                          </td>
                        ),
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="ct-master">
            <div className="ct-sec-head">
              <h3>생산마스터 따기</h3>
              <label className="ct-vendor">
                납기일자 <input type="date" value={d.due ?? ''} onChange={(e) => setD((x) => ({ ...x, due: e.target.value || undefined }))} />
              </label>
              <label className="ct-vendor">
                발주일자 <input type="date" value={d.poDate ?? ''} onChange={(e) => setD((x) => ({ ...x, poDate: e.target.value || undefined }))} />
              </label>
              {leaveEmp ? (
                <span className="ct-vendor" title="대체휴가 신청서 (도구함 › 출장신청서) 에 적은 내 사번 — 바꾸려면 거기서">
                  담당자 사번 <b className="ink">{leaveEmp}</b>
                </span>
              ) : (
                <label className="ct-vendor" title="대체휴가 신청서에 사번을 저장하면 자동으로 들어가요">
                  담당자 사번 <input value={empIn} onChange={(e) => setEmp(e.target.value.trim())} placeholder="사번" />
                </label>
              )}
              <span className="ct-sp" />
              <button
                type="button"
                className="ct-copy"
                disabled={!first}
                onClick={() => {
                  if (!okCopy(masterGaps)) return;
                  void copyCells(codeRows.map((x) => masterRow(x.i, x.code, String(codeRow(x.i, x.code)[col('E')])).slice(0, MASTER_COPY_COLS)));
                  flash('mall');
                }}
              >
                {copied === 'mall' ? '✓ 복사됨' : '📋 전체 복사'}
              </button>
              <button
                type="button"
                className="ct-ghost"
                disabled={!first}
                onClick={() => {
                  if (!okCopy(masterGaps)) return;
                  void copyCells([MASTER_HEAD.slice(0, MASTER_COPY_COLS), ...codeRows.map((x) => masterRow(x.i, x.code, String(codeRow(x.i, x.code)[col('E')])).slice(0, MASTER_COPY_COLS))]);
                  flash('mallh');
                }}
              >
                {copied === 'mallh' ? '✓ 복사됨' : '제목줄 포함'}
              </button>
            </div>
            {masterGaps.length > 0 && (
              <div className="ct-warn ct-gaps">
                <b>⚠ 복사 전에 채워 주세요</b>
                <ul>
                  {masterGaps.map((g) => (
                    <li key={g}>{g}</li>
                  ))}
                </ul>
              </div>
            )}
            <p className="muted small">납기일자 · 발주일자 · 사번은 모든 줄에 같이 들어가요 (제품마다 납기가 다르면 표에서 그 줄만 바꿔요). 발주금액 · 노란 칸 · 자동 칸은 비워 둬요.</p>
            <div className="ct-wide">
              <table className="ct-x-t">
                <thead>
                  <tr>
                    <th className="ct-row-copy" />
                    {MASTER_HEAD.map((h, k) => (
                      <th key={k} className={MASTER_SET.has(k) ? 'chg' : ''}>
                        <span className="ct-col">{colName(k)}</span>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {codeRows.map((x) => {
                    const r = masterRow(x.i, x.code, String(codeRow(x.i, x.code)[col('E')]));
                    return (
                      <tr key={x.i.id}>
                        <td className="ct-row-copy">
                          <button
                            type="button"
                            title="이 줄만 복사"
                            disabled={!first}
                            onClick={() => {
                              void copyCells([r]);
                              flash(`m${x.i.id}`);
                            }}
                          >
                            {copied === `m${x.i.id}` ? '✓' : '📋'}
                          </button>
                        </td>
                        {r.map((v, k) =>
                          k === colIdx('F') ? (
                            <td key={k} className="chg ct-due">
                              <input type="date" value={d.dues?.[x.i.id] || d.due || ''} onChange={(e) => setD((y) => ({ ...y, dues: { ...y.dues, [x.i.id]: e.target.value } }))} />
                            </td>
                          ) : (
                            <td key={k} className={MASTER_SET.has(k) ? 'chg' : ''}>
                              {typeof v === 'number' ? won(v) : v}
                            </td>
                          ),
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {kpopOpen && <KpopFinder kp={store.kpop} onClose={() => setKpopOpen(false)} />}
      {setting && <Settings onClose={() => setSetting(false)} admin={admin} formulas={formulas} fx={fx} vendors={vendors} vx={vx} store={store} by={myName} />}
    </div>
  );
}

function Settings({ onClose, admin, formulas, fx, vendors, vx, store, by }: { onClose: () => void; admin: boolean; formulas: Formula[]; fx: ReturnType<typeof useFormulas>[1]; vendors: Vendor[]; vx: ReturnType<typeof useVendors>[1]; store: ReturnType<typeof useCodeStore>; by?: string }) {
  const [edit, setEdit] = useState<Formula | null>(null);
  const [test, setTest] = useState('10000');
  const [testY, setTestY] = useState('20000');
  const [busy, setBusy] = useState('');
  const [q, setQ] = useState(''); // 올린 08 코드 찾아보기
  const [tab, setTab] = useState<'f' | 'v' | 'a'>('f');
  const tplIn = useRef<HTMLInputElement>(null);
  const kpopIn = useRef<HTMLInputElement>(null);
  const codesIn = useRef<Partial<Record<Kind, HTMLInputElement | null>>>({});
  const all = KINDS.flatMap((k) => (store.codes[k]?.list ?? []).map((r) => [k, r] as const));
  const preview = (expr: string) => {
    try {
      return `= ${won(evalFormula(expr, numIn(test) ?? 0, numIn(testY)))}`;
    } catch (e) {
      return `⚠ ${(e as Error).message}`;
    }
  };
  const upKpop = async (f?: File) => {
    if (!f) return;
    setBusy('kpop');
    try {
      const l = await readKpop(f);
      if (!l.length) throw new Error('제품명 · 바코드가 있는 줄이 없어요');
      await saveKpop(l, f.name);
      const has36 = l.some((r) => /^36\d{4,}$/.test(r[0]));
      alert(`KPOP ${l.length.toLocaleString()}개를 저장했어요${has36 ? ' — 이어서 새 케이팝앨범을 회사에서 찾아요 (최대 2분, 창 닫아도 돼요)' : ' (제품코드 36… 칸이 없어서 새 앨범은 못 찾아요)'}`);
      if (has36) void askKpopScan().catch((e) => alert(`새 앨범 찾기 실패: ${(e as Error).message}`));
    } catch (e) {
      alert(`못 올렸어요: ${(e as Error).message} (deploy.bat 확인)`);
    } finally {
      setBusy('');
      if (kpopIn.current) kpopIn.current.value = '';
    }
  };
  const up = async (kind: 'tpl' | Kind, f?: File) => {
    if (!f) return;
    setBusy(kind);
    try {
      if (kind === 'tpl') {
        const t = await readTemplate(f);
        await saveTemplate(t);
        alert(`형식 엑셀을 저장했어요 (${t.headers.length}칸)`);
      } else {
        const l = await readCodes08(f);
        if (!l.length) throw new Error('제품코드 줄이 없어요');
        const mine = l.filter((r) => r[0].startsWith(kind)).length;
        if (mine < l.length / 2 && !confirm(`이 엑셀은 ${kind} 로 시작하는 코드가 ${mine}개뿐이에요 (전체 ${l.length}개). ${kind} 코드 엑셀이 맞나요?`)) return;
        await saveCodes(kind, l, f.name);
        alert(`${kind} 코드 ${l.length.toLocaleString()}개를 저장했어요`);
      }
    } catch (e) {
      alert(`못 올렸어요: ${(e as Error).message} (deploy.bat 확인)`);
    } finally {
      setBusy('');
      if (tplIn.current) tplIn.current.value = '';
      Object.values(codesIn.current).forEach((x) => x && (x.value = ''));
    }
  };
  useEffect(() => setTest((t) => t), []);
  return (
    <Modal title="⚙️ 코드따기 설정" onClose={onClose} wide>
      <div className="ct-set">
        {all.length > 0 && (
          <section className="ct-find-top">
            <h3>
              🔎 올린 코드 찾아보기{' '}
              <span className="muted small">
                — {KINDS.filter((k) => store.codes[k]).map((k) => `${k} ${store.codes[k]!.list.length.toLocaleString()}개 · 마지막 ${store.codes[k]!.meta.last}`).join(' / ')}
              </span>
            </h3>
            <input className="ct-find" placeholder="제품코드 또는 이름 (예: 08003174, 각파이프)" value={q} onChange={(e) => setQ(e.target.value)} />
            {q.trim() && (
              <table className="ct-t ct-ftab">
                <tbody>
                  {(() => {
                    const t = q.trim().toLowerCase();
                    const hit = all.filter(([, r]) => r[0].includes(t) || r[1].toLowerCase().includes(t));
                    return (
                      <>
                        {hit.slice(-30).reverse().map(([k, r]) => (
                          <tr key={k + r[0]}>
                            <td>
                              <span className="ct-kbadge">{k}</span> <b>{r[0]}</b>
                            </td>
                            <td>{r[1]}</td>
                            <td className="r">{r[2] === null ? <span className="muted">판매가 없음</span> : `₩${won(r[2])}`}</td>
                          </tr>
                        ))}
                        <tr>
                          <td colSpan={3} className="muted small">
                            {hit.length ? `${hit.length}개${hit.length > 30 ? ' (최신 30개만)' : ''}` : '없어요'}
                          </td>
                        </tr>
                      </>
                    );
                  })()}
                </tbody>
              </table>
            )}
          </section>
        )}
        <div className="ct-tabs" role="tablist">
          <button type="button" className={tab === 'f' ? 'on' : ''} onClick={() => setTab('f')}>
            🧮 공식 <i>{formulas.length}</i>
          </button>
          <button type="button" className={tab === 'v' ? 'on' : ''} onClick={() => setTab('v')}>
            🏢 업체 번호 <i>{vendors.length}</i>
          </button>
          {admin && (
            <button type="button" className={tab === 'a' ? 'on' : ''} onClick={() => setTab('a')}>
              🔒 관리자
            </button>
          )}
        </div>
        {tab === 'f' && (
        <div className="ct-tabbody">
        <p className="muted small">모두에게 보여요 · <b>x</b> = 공급가 단가 · <b>y</b> = 판매가 (대분류 46 에서 적는 칸)</p>
        <p className="muted small">
          예: <code>x * 1.3</code> · <code>ROUNDUP(x / 0.7, -1)</code> (10원 단위 올림) · <code>ROUND(x * 1.1 * 1.25, 0)</code> · <code>ROUND(y * 0.6, -1)</code> (판매가의 60%)
        </p>
        <label className="ct-test">
          시험 단가 (x) <input value={test} onChange={(e) => setTest(e.target.value)} />
          <span className="ct-sp-s" /> 시험 판매가 (y) <input value={testY} onChange={(e) => setTestY(e.target.value)} />
        </label>
        <table className="ct-t ct-ftab">
          <tbody>
            {formulas.map((f) =>
              edit?.id === f.id ? null : (
                <tr key={f.id}>
                  <td>
                    <b>{f.name}</b>
                    {f.by && <span className="muted small"> · {f.by}</span>}
                  </td>
                  <td>
                    <code>{f.expr}</code>
                  </td>
                  <td className="muted small">{preview(f.expr)}</td>
                  <td className="r">
                    <button type="button" className="link small" onClick={() => setEdit(f)}>
                      고치기
                    </button>{' '}
                    <button type="button" className="link small danger" onClick={() => confirm(`'${f.name}' 공식을 지울까요? (모두에게서 지워져요)`) && void fx.del(f.id)}>
                      지우기
                    </button>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
        {edit ? (
          <div className="ct-fedit">
            <input placeholder="공식 이름 (예: 미국 매대)" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            <input className="ct-expr" placeholder="식 (예: ROUNDUP(x * 1.3, -1))" value={edit.expr} onChange={(e) => setEdit({ ...edit, expr: e.target.value })} />
            <span className="muted small">{edit.expr ? preview(edit.expr) : ''}</span>
            <button
              type="button"
              className="primary"
              disabled={!edit.name.trim() || !edit.expr.trim() || preview(edit.expr).startsWith('⚠')}
              onClick={async () => {
                const f = { ...edit, name: edit.name.trim(), expr: edit.expr.trim(), by, at: edit.at ?? Date.now() };
                if (f.id) await fx.save(f);
                else await fx.add({ name: f.name, expr: f.expr, by: f.by, at: f.at });
                setEdit(null);
              }}
            >
              저장
            </button>
            <button type="button" onClick={() => setEdit(null)}>
              취소
            </button>
          </div>
        ) : (
          <button type="button" className="ct-ghost" onClick={() => setEdit({ id: '', name: '', expr: '' })}>
            + 공식 추가
          </button>
        )}
        </div>
        )}
        {tab === 'v' && (
        <div className="ct-tabbody">
          <VendorSet vendors={vendors} vx={vx} by={by} />
        </div>
        )}
        {admin && tab === 'a' && (
          <section className="ct-tabbody">
            <p className="muted small">다른 사람에게는 안 보여요</p>
            <div className="ct-up">
              <div>
                <b>형식 엑셀</b>
                <p className="muted small">제품코드 등록 형식 — 1번째 줄 제목, 2번째 줄 기본값. 정해진 칸 말고는 이 2번째 줄 값이 그대로 들어가요.</p>
                <p className="small">{store.template ? `✓ ${store.template.file ?? ''} · ${store.template.headers.length}칸` : '아직 없음'}</p>
              </div>
              <button type="button" className="ct-ghost" disabled={!!busy} onClick={() => tplIn.current?.click()}>
                {busy === 'tpl' ? '읽는 중…' : '📥 올리기'}
              </button>
              <input ref={tplIn} type="file" accept=".xlsx" hidden onChange={(e) => void up('tpl', e.target.files?.[0])} />
            </div>
            {KINDS.map((k) => {
              const c = store.codes[k];
              return (
                <div className="ct-up" key={k}>
                  <div>
                    <b>{k} 코드 엑셀</b>
                    <p className="muted small">지금까지의 {k} 제품코드 목록 (제품코드 · 제품명 · 판매가) — 대분류 {k} 일 때 ② 비슷한 제품 찾기와 &lsquo;최신 코드 확인하기 · 신규제품코드설정&rsquo; 에 써요.</p>
                    <p className="small">{c ? `✓ ${c.meta.file ?? ''} · ${c.meta.count.toLocaleString()}개 · 마지막 ${c.meta.last}` : '아직 없음'}</p>
                  </div>
                  <button type="button" className="ct-ghost" disabled={!!busy} onClick={() => codesIn.current[k]?.click()}>
                    {busy === k ? '읽는 중…' : '📥 올리기'}
                  </button>
                  <input ref={(el) => void (codesIn.current[k] = el)} type="file" accept=".xlsx" hidden onChange={(e) => void up(k, e.target.files?.[0])} />
                </div>
              );
            })}
            <div className="ct-up">
              <div>
                <b>🎵 KPOP 바코드 엑셀</b>
                <p className="muted small">제품명 · 바코드 (+ 제품코드) — &lsquo;KPOP 바코드 찾기&rsquo; 에서 이름으로 찾아요. 제품코드(36…)가 있으면 올린 뒤 그 뒤로 새 케이팝앨범을 회사에서 찾아 더해요.</p>
                <p className="small">{store.kpop ? `✓ ${store.kpop.meta.file ?? ''} · ${store.kpop.meta.count.toLocaleString()}개${store.kpop.meta.last ? ` · 마지막 ${store.kpop.meta.last}` : ''}${store.kpop.added ? ` · 새로 찾은 ${store.kpop.added}개` : ''}` : '아직 없음'}</p>
              </div>
              <button type="button" className="ct-ghost" disabled={!!busy} onClick={() => kpopIn.current?.click()}>
                {busy === 'kpop' ? '읽는 중…' : '📥 올리기'}
              </button>
              <input ref={kpopIn} type="file" accept=".xlsx" hidden onChange={(e) => void upKpop(e.target.files?.[0])} />
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
}

/** 🎵 KPOP 바코드 찾기: 앨범 이름 (여러 줄 가능) → 올린 엑셀에서 가장 비슷한 제품의 바코드 */
function KpopFinder({ kp, onClose }: { kp?: KpopStore; onClose: () => void }) {
  const [text, setText] = useState('');
  const [pickIdx, setPickIdx] = useState<Record<number, number>>({});
  const [scan, setScan] = useState('');
  const list = kp?.list ?? [];
  const lines = text.split('\n').map((l) => l.trim());
  const results = useMemo(
    () =>
      lines.map((q) => {
        if (!q) return [];
        const ql = q.toLowerCase().replace(/\s+/g, '');
        return list
          .map((r) => {
            const nl = r[1].toLowerCase().replace(/\s+/g, '');
            const exact = r[2] === q || r[0] === q;
            const sim = exact ? 2 : nl.includes(ql) ? 1 + ql.length / Math.max(nl.length, 1) / 10 : similar(q, r[1]);
            return { r, sim };
          })
          .filter((x) => x.sim >= 0.2)
          .sort((a, b) => b.sim - a.sim)
          .slice(0, 5);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [text, list],
  );
  const chosen = (k: number) => results[k]?.[pickIdx[k] ?? 0];
  const runScan = async () => {
    setScan('회사에서 새 케이팝앨범 찾는 중… (최대 2분)');
    try {
      const r = await askKpopScan();
      setScan(`✓ ${r.checked}개 확인 · 새 케이팝앨범 ${r.found.length}개 더함${r.done ? '' : ' · 더 있을 수 있어요 (한 번 더 눌러 주세요)'}`);
    } catch (e) {
      setScan(`못 불러왔어요: ${(e as Error).message}`);
    }
  };
  const pct = (v: number) => (v >= 1 ? '포함' : `${Math.round(v * 100)}%`);
  return (
    <Modal title="🎵 KPOP 바코드 찾기" onClose={onClose} wide>
      {!list.length ? (
        <p className="muted">아직 KPOP 바코드 엑셀이 없어요 — 관리자가 ⚙️ 설정 › 🔒 관리자에서 올리면 쓸 수 있어요.</p>
      ) : (
        <div className="ct-kp">
          <p className="muted small">
            앨범 이름을 쓰면 올린 목록 {list.length.toLocaleString()}개{kp?.added ? ` (새로 찾은 ${kp.added}개 포함)` : ''}에서 가장 비슷한 제품의 바코드를 찾아요. 여러 줄을 붙여 넣어도 돼요.
          </p>
          <textarea className="ct-kp-in" rows={Math.min(8, Math.max(3, lines.length))} value={text} onChange={(e) => setText(e.target.value)} placeholder="예: 아티스트 3rd Mini Album (Photobook ver.)" autoFocus />
          {lines.some(Boolean) && (
            <>
              <div className="ct-kp-bar">
                <button type="button" className="ct-ghost" onClick={() => void copyCells(lines.map((q, k) => (q ? [chosen(k)?.r[2] ?? ''] : [''])))}>
                  📋 바코드만 복사
                </button>
                <button type="button" className="ct-ghost" onClick={() => void copyCells(lines.map((q, k) => (q ? [chosen(k)?.r[0] ?? ''] : [''])))}>
                  📋 제품코드만 복사
                </button>
              </div>
              <table className="ct-t ct-kp-t">
                <thead>
                  <tr>
                    <th>쓴 이름</th>
                    <th>가장 비슷한 제품</th>
                    <th className="r">비슷함</th>
                    <th>바코드</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((q, k) =>
                    !q ? null : (
                      <tr key={k}>
                        <td className="muted">{q}</td>
                        <td>
                          {results[k].length ? (
                            <select value={pickIdx[k] ?? 0} onChange={(e) => setPickIdx((x) => ({ ...x, [k]: Number(e.target.value) }))}>
                              {results[k].map((x, j) => (
                                <option key={x.r[2] + j} value={j}>
                                  {x.r[1]}
                                  {x.r[0] ? ` (${x.r[0]})` : ''}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="warn small">못 찾았어요</span>
                          )}
                        </td>
                        <td className="r muted small">{chosen(k) ? pct(chosen(k)!.sim) : ''}</td>
                        <td>
                          {chosen(k) && (
                            <button type="button" className="ct-kp-bc" title="눌러서 복사" onClick={() => void navigator.clipboard.writeText(chosen(k)!.r[2])}>
                              {chosen(k)!.r[2]}
                            </button>
                          )}
                        </td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </>
          )}
        </div>
      )}
      {kp?.meta.last && (
        <div className="ct-kp-scan">
          <button type="button" className="ct-ghost" disabled={scan.startsWith('회사에서')} onClick={() => void runScan()}>
            🔄 새 앨범 불러오기
          </button>
          <span className="muted small">{scan || `엑셀 마지막 ${kp.meta.last}${kp.cursor ? ` · 마지막 확인 ${kp.cursor}` : ''} 뒤로 디지털 › 음향기기 › 특정매입 › 케이팝앨범만 더해요`}</span>
        </div>
      )}
    </Modal>
  );
}

/** ⚙️ 설정 › 업체 번호: 업체명 ↔ 매입처코드 (모두 공유) — ① 매입처코드 칸에서 이름으로 찾음 */
function VendorSet({ vendors, vx, by }: { vendors: Vendor[]; vx: ReturnType<typeof useVendors>[1]; by?: string }) {
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Vendor | null>(null);
  const t = q.trim().toLowerCase();
  const shown = t ? vendors.filter((v) => v.name.toLowerCase().includes(t) || v.code.toLowerCase().includes(t)) : vendors;
  const dup = edit && vendors.find((v) => v.id !== edit.id && v.code.trim() === edit.code.trim());
  const save = async () => {
    if (!edit) return;
    const v = { ...edit, name: edit.name.trim(), code: edit.code.trim(), by, at: edit.at ?? Date.now() };
    try {
      if (v.id) await vx.save(v);
      else await vx.add({ name: v.name, code: v.code, by: v.by, at: v.at });
      setEdit(null);
    } catch (e) {
      alert(`저장하지 못했어요: ${(e as Error).message} (deploy.bat 확인)`);
    }
  };
  return (
    <>
      <p className="muted small">모두에게 보여요 · ① 의 매입처코드 칸에서 업체 이름으로 찾을 수 있어요</p>
      {vendors.length > 6 && <input className="ct-find" placeholder="업체명 또는 번호로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />}
      <table className="ct-t ct-ftab">
        <tbody>
          {shown.map((v) =>
            edit?.id === v.id ? null : (
              <tr key={v.id}>
                <td>
                  <b>{v.name}</b>
                </td>
                <td>
                  <code>{v.code}</code>
                </td>
                <td className="r">
                  <button type="button" className="link small" onClick={() => setEdit(v)}>
                    고치기
                  </button>{' '}
                  <button type="button" className="link small danger" onClick={() => confirm(`'${v.name}' 업체 번호를 지울까요? (모두에게서 지워져요)`) && void vx.del(v.id)}>
                    지우기
                  </button>
                </td>
              </tr>
            ),
          )}
          {t && !shown.length && (
            <tr>
              <td className="muted small">찾는 업체가 없어요</td>
            </tr>
          )}
        </tbody>
      </table>
      {edit ? (
        <div className="ct-fedit">
          <input placeholder="업체명" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus />
          <input placeholder="매입처코드 (업체 번호)" value={edit.code} onChange={(e) => setEdit({ ...edit, code: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && edit.name.trim() && edit.code.trim() && !dup && void save()} />
          {dup && <span className="warn small">이미 &lsquo;{dup.name}&rsquo; 번호예요</span>}
          <button type="button" className="primary" disabled={!edit.name.trim() || !edit.code.trim() || !!dup} onClick={() => void save()}>
            저장
          </button>
          <button type="button" onClick={() => setEdit(null)}>
            취소
          </button>
        </div>
      ) : (
        <button type="button" className="ct-ghost" onClick={() => setEdit({ id: '', name: '', code: '' })}>
          + 업체 번호 추가
        </button>
      )}
    </>
  );
}

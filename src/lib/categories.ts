// 수출 분류표 (대분류 · 중분류) + 고른 기록 → 비슷한 제품 추천
//   transCfg/categories: { rows: Cat[], at, by }   (분류 탭에서 엑셀로 올림)
//   catPicks/{제품명}: { ko, cat: '대분류코드-중분류코드', at, by }   (번역 탭에서 고를 때마다)
import { useEffect, useState } from 'react';
import { collection, doc, getDocs, onSnapshot, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';
import { dictId } from './dict';
import { markColReset, useCachedCol } from './cachedCol';

export interface Cat {
  mainCode: string;
  mainName: string;
  mainEn: string;
  subCode: string;
  subName: string;
  subEn: string;
}
/** '선택 안 함' (이 제품은 수출 분류를 비워 둠) — 고른 기록에도 이 값으로 남아 같은 제품명은 자동으로 비워 둠 */
export const NO_CAT = '__none';
export const catKey = (c: Pick<Cat, 'mainCode' | 'subCode'>) => `${c.mainCode}-${c.subCode}`;
export const catLabel = (c: Cat) => `${c.mainName} › ${c.subName}`;

export interface CatPick {
  id: string;
  ko: string;
  cat: string;
  at?: string;
  by?: string;
  season?: 'S' | 'N'; // 시즌품 / 비시즌품 (엑셀 '시즌품구분')
  pre?: string; // 제품코드 앞 2자리
  code?: string; // 제품코드 (분류 찾기에서 눌러서 복사)
}

const lsGet = <T,>(k: string, d: T): T => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d;
  } catch {
    return d;
  }
};
const lsSet = (k: string, v: unknown, ev: string) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* 무시 */
  }
  window.dispatchEvent(new Event(ev));
};

export function useCategories() {
  const [rows, setRows] = useState<Cat[] | null>(null);
  const [meta, setMeta] = useState<{ at?: string; by?: string }>({});
  useEffect(() => {
    if (DATA_MODE === 'local') {
      const load = () => setRows(lsGet<Cat[]>('gd:cats', []));
      load();
      window.addEventListener('gd-cats', load);
      return () => window.removeEventListener('gd-cats', load);
    }
    return onSnapshot(
      doc(db, 'transCfg', 'categories'),
      (d) => {
        setRows((d.data()?.rows as Cat[]) ?? []);
        setMeta({ at: d.data()?.at, by: d.data()?.by });
      },
      () => setRows([]),
    );
  }, []);
  return { rows, meta };
}

export async function saveCategories(rows: Cat[], by?: string) {
  if (DATA_MODE === 'local') return lsSet('gd:cats', rows, 'gd-cats');
  await setDoc(doc(db, 'transCfg', 'categories'), { rows, at: new Date().toISOString(), ...(by ? { by } : {}) });
}

export function useCatPicks() {
  const [list, setList] = useState<CatPick[]>([]);
  useEffect(() => {
    if (DATA_MODE === 'local') {
      const load = () => setList(lsGet<CatPick[]>('gd:catPicks', []));
      load();
      window.addEventListener('gd-catpicks', load);
      return () => window.removeEventListener('gd-catpicks', load);
    }
  }, []);
  const cached = useCachedCol<CatPick>(DATA_MODE === 'local' ? '' : 'catPicks');
  return DATA_MODE === 'local' ? list : cached ?? [];
}

/** 고른 분류 기록 (같은 제품명은 마지막에 고른 걸로) */
export async function savePicks(picks: { ko: string; cat: string; season?: 'S' | 'N'; pre?: string; code?: string }[], by?: string) {
  const at = new Date().toISOString();
  const clean = picks.filter((p) => p.ko.trim() && p.cat);
  if (DATA_MODE === 'local') {
    const m = new Map(lsGet<CatPick[]>('gd:catPicks', []).map((p) => [p.id, p]));
    for (const p of clean) m.set(dictId(p.ko), { ...m.get(dictId(p.ko)), id: dictId(p.ko), ko: p.ko.trim(), cat: p.cat, at, by, ...(p.season ? { season: p.season } : {}), ...(p.pre ? { pre: p.pre } : {}), ...(p.code ? { code: p.code } : {}) });
    return lsSet('gd:catPicks', [...m.values()], 'gd-catpicks');
  }
  // 많으면 400개씩 묶어서 (분류된 엑셀을 통째로 올릴 때)
  for (let i = 0; i < clean.length; i += 400) {
    const b = writeBatch(db);
    for (const p of clean.slice(i, i + 400)) b.set(doc(db, 'catPicks', dictId(p.ko)), { ko: p.ko.trim(), cat: p.cat, at, ...(by ? { by } : {}), ...(p.season ? { season: p.season } : {}), ...(p.pre ? { pre: p.pre } : {}), ...(p.code ? { code: p.code } : {}) }, { merge: true }); // 빈 칸(코드 · 시즌)은 예전 값 그대로
    await b.commit();
  }
}

// ---------- 비슷한 제품 찾기 ----------
// 제품명을 글자 2개씩 묶음(한글) + 단어(영문·숫자 빼고)로 나눠서 겹치는 정도로 비교
export const gramsOf = (name: string) => {
  const s = new Set<string>();
  const words = name
    .toLowerCase()
    .replace(/[0-9]+(\.[0-9]+)?\s*(mm|cm|ml|g|kg|매|개|종|p|ea|입)?/g, ' ') // 숫자·규격은 빼고
    .split(/[\s()[\]{}/,+·_\-|.]+/)
    .filter(Boolean);
  for (const w of words) {
    if (/[가-힣]/.test(w)) {
      s.add(`w:${w}`);
      for (let i = 0; i < w.length - 1; i++) s.add(w.slice(i, i + 2));
      if (w.length === 1) s.add(w);
    } else if (w.length > 1) s.add(`w:${w}`);
  }
  return s;
};
const sim = (a: Set<string>, b: Set<string>) => {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n / Math.min(a.size, b.size) * (2 * n / (a.size + b.size)) ** 0.5; // 겹침 비율 (짧은 쪽 기준) × 전체 닮음
};

export interface Suggestion {
  cat: string;
  score: number; // 0 ~ 1
  like: string; // 가장 비슷한 제품명
  exact: boolean; // 같은 제품명으로 고른 적 있음
}

/** 예시들(고른 기록 + 이 파일에서 이미 분류가 채워진 줄)로 이 제품의 분류를 추천 */
export function makeRecommender(examples: { ko: string; cat: string; season?: 'S' | 'N'; pre?: string; path?: string }[]) {
  // 같은 제품명은 하나로 (마지막 것)
  const uniq = new Map(examples.filter((e) => e.ko && e.cat).map((e) => [e.ko.trim(), e]));
  const exAll = [...uniq.entries()].map(([k, e]) => ({ k, cat: e.cat, season: e.season, pre: e.pre, g: gramsOf(k) }));
  // '선택 안 함' 은 같은 제품명일 때만 (비슷한 제품 추천에는 안 씀)
  const ex = exAll.filter((e) => e.cat !== NO_CAT);
  // 제품코드 앞 2자리별 분류 수 (글자로 못 찾을 때 그 앞자리에서 가장 많은 분류)
  const byPre = new Map<string, Map<string, number>>();
  for (const e of ex) if (e.pre) byPre.set(e.pre, (byPre.get(e.pre) ?? new Map()).set(e.cat, ((byPre.get(e.pre) ?? new Map()).get(e.cat) ?? 0) + 1));
  const exact = new Map(exAll.map((e) => [e.k, e.cat]));
  // SKU 분류 (제품 정보의 대›중›소) → 수출 분류 수: 같은 소분류 제품들이 어느 수출 분류로 갔는지
  const byPath = new Map<string, Map<string, number>>();
  const byMid = new Map<string, Map<string, number>>();
  const add = (m: Map<string, Map<string, number>>, k: string, cat: string) => {
    const x = m.get(k) ?? new Map<string, number>();
    x.set(cat, (x.get(cat) ?? 0) + 1);
    m.set(k, x);
  };
  for (const e of uniq.values()) {
    if (!e.path || e.cat === NO_CAT) continue;
    add(byPath, e.path, e.cat);
    add(byMid, e.path.split('›').slice(0, 2).join('›'), e.cat);
  }
  // 글자 묶음 → 예시 번호 (흔한 묶음은 건너뜀)
  const index = new Map<string, number[]>();
  ex.forEach((e, i) => e.g.forEach((x) => index.set(x, [...(index.get(x) ?? []), i])));
  // season: 이 제품이 시즌품(S)/비시즌품(N)이면 같은 구분 예시를 더 믿고, 다른 구분 예시는 덜 믿음
  //   pre: 제품코드 앞 2자리가 같은 예시를 더 믿고, 다른 앞자리는 덜 믿음
  /** 이 SKU 분류의 수출 분류 비율 (소분류 기록 3개 이상 → 가중치 0.4, 아니면 중분류 5개 이상 → 0.25) */
  const pathDist = (path?: string) => {
    if (!path) return null;
    const full = byPath.get(path);
    const fn = full ? [...full.values()].reduce((a, b) => a + b, 0) : 0;
    if (full && fn >= 3) return { m: full, n: fn, w: 0.4, label: path };
    const mid = path.split('›').slice(0, 2).join('›');
    const mm = byMid.get(mid);
    const mn = mm ? [...mm.values()].reduce((a, b) => a + b, 0) : 0;
    if (mm && mn >= 5) return { m: mm, n: mn, w: 0.25, label: mid };
    return null;
  };
  return (name: string, season?: 'S' | 'N', pre?: string, path?: string): Suggestion | null => {
    const k = name.trim();
    if (!k) return null;
    if (exact.has(k)) return { cat: exact.get(k)!, score: 1, like: k, exact: true };
    const g = gramsOf(k);
    // 겹치는 글자 묶음이 있는 예시만 후보로
    const cand = new Set<number>();
    for (const x of g) {
      const l = index.get(x);
      if (l && l.length < 800) for (const i of l) cand.add(i);
    }
    // 분류마다 비슷한 예시 점수를 더하고 (가장 비슷한 것 위주), 제일 높은 분류
    const by = new Map<string, { score: number; best: number; like: string }>();
    for (const i of cand) {
      const e = ex[i];
      const s0 = sim(g, e.g);
      let s = season && e.season ? (season === e.season ? Math.min(1, s0 * 1.15) : s0 * 0.7) : s0;
      if (pre && e.pre) s = pre === e.pre ? Math.min(1, s * 1.15) : s * 0.9;
      if (s < 0.2) continue;
      const cur = by.get(e.cat) ?? { score: 0, best: 0, like: '' };
      cur.score += s * s;
      if (s > cur.best) {
        cur.best = s;
        cur.like = e.k;
      }
      by.set(e.cat, cur);
    }
    // SKU 분류 연결: 같은 소(중)분류 제품들이 간 수출 분류에 비율 × 가중치를 더함
    const pd = pathDist(path);
    const bonus = new Map<string, number>();
    if (pd) for (const [cat, n] of pd.m) bonus.set(cat, (n / pd.n) * pd.w);
    for (const cat of bonus.keys()) if (!by.has(cat)) by.set(cat, { score: 0, best: 0, like: '' });
    const val = (c: string, v: { score: number; best: number }) => v.best + v.score * 0.2 + (bonus.get(c) ?? 0);
    const top = [...by.entries()].sort((a, b) => val(b[0], b[1]) - val(a[0], a[1]))[0];
    const tb = top ? (bonus.get(top[0]) ?? 0) : 0;
    // 글자로는 약해도 SKU 분류가 확실하면 (그 분류 비율 70% 이상) 추천
    if (top && top[1].best < 0.3 && pd && tb >= pd.w * 0.7) {
      const n = pd.m.get(top[0]) ?? 0;
      return { cat: top[0], score: Math.min(1, top[1].best + tb), like: `SKU 분류 ${pd.label} 제품 ${pd.n}개 중 ${n}개`, exact: false };
    }
    if (!top || top[1].best < 0.3) {
      // 글자로 못 찾으면: 같은 코드 앞자리 제품들이 가장 많이 고른 분류 (그 앞자리 예시의 60% 이상일 때만)
      const m = pre ? byPre.get(pre) : undefined;
      if (!m) return null;
      const all = [...m.values()].reduce((a, b) => a + b, 0);
      const [cat, n] = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
      if (all < 3 || n / all < 0.6) return null;
      return { cat, score: 0.3, like: `코드 ${pre}… 제품 ${all}개 중 ${n}개`, exact: false };
    }
    return { cat: top[0], score: Math.min(1, top[1].best + tb), like: top[1].like, exact: false };
  };
}

/** 고른 기록 모두 지우기 (자동 적용 · 추천을 처음부터 다시 쌓기) */
export async function clearPicks() {
  if (DATA_MODE === 'local') return lsSet('gd:catPicks', [], 'gd-catpicks');
  const snap = await getDocs(collection(db, 'catPicks'));
  for (let i = 0; i < snap.docs.length; i += 400) {
    const b = writeBatch(db);
    snap.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
    await b.commit();
  }
  await markColReset('catPicks');
}

/** 이 제품명들의 고른 기록만 지우기 (페이지 단위 초기화) */
export async function deletePicks(kos: string[]) {
  const ids = [...new Set(kos.map((k) => dictId(k)))];
  if (!ids.length) return;
  if (DATA_MODE === 'local') return lsSet('gd:catPicks', lsGet<CatPick[]>('gd:catPicks', []).filter((p) => !ids.includes(p.id)), 'gd-catpicks');
  for (let i = 0; i < ids.length; i += 400) {
    const b = writeBatch(db);
    ids.slice(i, i + 400).forEach((id) => b.delete(doc(db, 'catPicks', id)));
    await b.commit();
  }
  await markColReset('catPicks');
}

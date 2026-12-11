// 번역 사전 (한글 → 영어): 모두가 같이 쓰고 계속 늘려감. dict/{id}: { ko, en, by, at }
import { useEffect, useState } from 'react';
import { deleteDoc, doc, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';
import { markColReset, useCachedCol } from './cachedCol';

export interface DictEntry {
  id: string;
  ko: string;
  en: string;
  tags?: string[]; // 태그 (예: '캐릭터')
  type?: string; // 구분 (sku_type_name: 상품 · 제품 …) — 있으면 그 구분 제품에만 (예: 오토 → 상품이면 auto, 제품이면 Otto)
  by?: string;
  at?: string;
}

const LOCAL = 'gd:dict';
const readLocal = (): DictEntry[] => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL) ?? '[]') as DictEntry[];
  } catch {
    return [];
  }
};
const writeLocal = (l: DictEntry[]) => {
  try {
    localStorage.setItem(LOCAL, JSON.stringify(l));
  } catch {
    /* 무시 */
  }
  window.dispatchEvent(new Event('gd-dict'));
};
/** 한글 단어 → 문서 id (같은 단어는 한 줄로) */
export const dictId = (ko: string, type?: string) => encodeURIComponent(ko.trim() + (type ? `@${type}` : '')).replace(/\./g, '%2E').slice(0, 700);

export function useDict() {
  const [list, setList] = useState<DictEntry[] | null>(null);
  useEffect(() => {
    if (DATA_MODE === 'local') {
      const load = () => setList(readLocal());
      load();
      window.addEventListener('gd-dict', load);
      return () => window.removeEventListener('gd-dict', load);
    }
  }, []);
  const cached = useCachedCol<DictEntry>(DATA_MODE === 'local' ? '' : 'dict');
  return DATA_MODE === 'local' ? list : cached;
}

export async function saveDict(entries: { ko: string; en: string; type?: string; tags?: string[] }[], by?: string) {
  const at = new Date().toISOString();
  // 태그(캐릭터 등)도 같이 저장 (예전엔 빠졌음)
  const clean = entries.map((e) => ({ ko: e.ko.trim(), en: e.en.trim(), ...(e.type?.trim() ? { type: e.type.trim() } : {}), ...(e.tags?.length ? { tags: e.tags } : {}) })).filter((e) => e.ko && e.en);
  if (DATA_MODE === 'local') {
    const map = new Map(readLocal().map((e) => [e.id, e]));
    for (const e of clean) map.set(dictId(e.ko, e.type), { ...map.get(dictId(e.ko, e.type)), id: dictId(e.ko, e.type), ...e, by, at });
    return writeLocal([...map.values()]);
  }
  await Promise.all(clean.map((e) => setDoc(doc(db, 'dict', dictId(e.ko, e.type)), { ...e, ...(by ? { by } : {}), at }, { merge: true })));
}

/** 태그 켜고 끄기 (예: '캐릭터') */
export async function setDictTags(e: DictEntry, tags: string[]) {
  if (DATA_MODE === 'local') return writeLocal(readLocal().map((x) => (x.id === e.id ? { ...x, tags } : x)));
  await setDoc(doc(db, 'dict', e.id), { tags, at: new Date().toISOString() }, { merge: true });
}

/** 이상한 구분 정리: 실제 구분(상품 · 제품 …)이 아닌 단어를 '구분 없음' 으로. 같은 한글이 여러 개면 하나로 합침
 *  (구분 없는 단어가 이미 있으면 그걸 두고 겹치는 건 지움 · 영어가 서로 다르면 그대로 두고 kept 로 알려줌) */
export async function fixJunkTypes(all: DictEntry[], real: Set<string>, by?: string, onProgress?: (done: number, total: number) => void) {
  const byKo = new Map<string, DictEntry[]>();
  for (const e of all) byKo.set(e.ko.trim(), [...(byKo.get(e.ko.trim()) ?? []), e]);
  let fixed = 0;
  let removed = 0;
  const kept: string[] = [];
  const at = new Date().toISOString();
  const put: DictEntry[] = [];
  const del: string[] = [];
  for (const [ko, es] of byKo) {
    const junk = es.filter((e) => e.type && !real.has(e.type));
    if (!junk.length) continue;
    const plain = es.find((e) => !e.type);
    const ens = new Set(junk.map((e) => e.en.trim()));
    const tags = [...new Set([...(plain?.tags ?? []), ...junk.flatMap((e) => e.tags ?? [])])];
    if (plain) {
      // 구분 없는 단어가 이미 있음: 그걸 두고 이상한 구분 단어는 다 지움 (태그는 합침)
      junk.forEach((e) => del.push(e.id));
      removed += junk.length;
      if (tags.length !== (plain.tags ?? []).length) put.push({ ...plain, tags });
      junk.filter((e) => e.en.trim() !== plain.en.trim()).forEach((e) => kept.push(`${ko}: ${e.en} → ${plain.en}`));
      continue;
    }
    // 영어가 서로 다르면 가장 최근에 넣은 영어로 하나만 남김
    junk.sort((x, y) => String(y.at ?? '').localeCompare(String(x.at ?? '')));
    if (ens.size > 1) junk.slice(1).filter((e) => e.en.trim() !== junk[0].en.trim()).forEach((e) => kept.push(`${ko}: ${e.en} → ${junk[0].en}`));
    const base = junk[0];
    put.push({ id: dictId(ko), ko, en: base.en.trim(), ...(tags.length ? { tags } : {}), ...(base.by ?? by ? { by: base.by ?? by } : {}), at } as DictEntry);
    junk.forEach((e) => del.push(e.id));
    fixed++;
    removed += junk.length - 1;
  }
  if (DATA_MODE === 'local') {
    const map = new Map(readLocal().map((e) => [e.id, e]));
    del.forEach((id) => map.delete(id));
    put.forEach((e) => map.set(e.id, e));
    writeLocal([...map.values()]);
    return { fixed, removed, kept };
  }
  // 만들기 + 지우기를 한 단어씩 같은 묶음에 (400개씩) — 빠르고, 도는 동안 이상한 단어 수가 같이 줄어듦
  const order: ({ set: DictEntry } | { del: string })[] = [];
  const putBy = new Map(put.map((e) => [e.ko.trim(), e]));
  const delBy = new Map<string, string[]>();
  for (const e of all) if (del.includes(e.id)) delBy.set(e.ko.trim(), [...(delBy.get(e.ko.trim()) ?? []), e.id]);
  for (const ko of new Set([...putBy.keys(), ...delBy.keys()])) {
    const pe = putBy.get(ko);
    if (pe) order.push({ set: pe });
    for (const id of delBy.get(ko) ?? []) order.push({ del: id });
  }
  let done = 0;
  for (let k = 0; k < order.length; k += 400) {
    const b = writeBatch(db);
    for (const o of order.slice(k, k + 400)) {
      if ('set' in o) {
        const { id, ...rest } = o.set;
        b.set(doc(db, 'dict', id), JSON.parse(JSON.stringify({ ...rest, at: new Date().toISOString() })));
      } else b.delete(doc(db, 'dict', o.del));
    }
    await b.commit();
    done = Math.min(order.length, k + 400);
    onProgress?.(done, order.length);
  }
  if (order.some((o) => 'del' in o)) await markColReset('dict');
  return { fixed, removed, kept };
}

export async function deleteDict(id: string) {
  if (DATA_MODE === 'local') return writeLocal(readLocal().filter((e) => e.id !== id));
  await deleteDoc(doc(db, 'dict', id));
  await markColReset('dict');
}

const HANGUL = /[가-힣]/;
// 사전 단어를 첫 글자별로 묶어 둠 (긴 단어부터) — 제품이 많아도 빠르게
const firstCache = new WeakMap<string[], Map<string, string[]>>();
const byFirst = (keys: string[]) => {
  let m = firstCache.get(keys);
  if (!m) {
    m = new Map();
    for (const k of keys) if (!isPattern(k)) m.set(k[0], [...(m.get(k[0]) ?? []), k]);
    firstCache.set(keys, m);
  }
  return m;
};
export type Piece = { text: string; en?: string; unknown?: boolean };
/** '…용' 으로 끝나도 'for' 가 아닌 낱말 */
const NOT_FOR = new Set(['사용', '전용', '겸용', '공용', '활용', '실용', '다용', '내용', '비용', '미용', '효용', '적용', '이용', '허용', '수용', '운용', '응용', '혼용', '통용', '신용', '중용', '애용', '작용', '고용', '채용', '착용', '범용', '무용']);

/**
 * 제품명 번역: 띄어쓰기·기호로 나누고, 한글 덩어리는 사전에서 가장 긴 단어부터 맞춰 바꿈.
 * 사전에 없는 한글 조각은 unknown 으로 돌려줌 (화면에서 채워 사전에 추가)
 */
// 숫자가 들어간 사전 단어 = '틀' (예: 0호0합 → No.0 0-Ply). 숫자 자리는 아무 숫자나 맞고, 영어의 숫자 자리에 차례로 들어감
type Pat = { re: RegExp; en: string; len: number };
const patCache = new WeakMap<string[], Pat[]>();
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const isPattern = (ko: string) => /\d/.test(ko) && /[가-힣]/.test(ko);
type Phrase = { re: RegExp; en: string; ko: string };
const phraseCache = new WeakMap<string[], Phrase[]>();
/** 띄어쓰기가 들어간 사전 단어 (틀 아닌 것) — 긴 것부터 */
const phrasesOf = (keys: string[], dict: Map<string, string>) => {
  let l = phraseCache.get(keys);
  if (!l) {
    l = keys
      .filter((k) => /\s/.test(k.trim()) && !isPattern(k))
      .map((ko) => ({ ko, en: dict.get(ko) ?? '', re: new RegExp(ko.trim().split(/\s+/).map((w) => [...w].map(esc).join('')).join('\\s*'), 'g') }))
      .sort((a, b) => b.ko.length - a.ko.length);
    phraseCache.set(keys, l);
  }
  return l;
};
const patternsOf = (keys: string[], dict: Map<string, string>) => {
  let l = patCache.get(keys);
  if (!l) {
    l = keys
      .filter(isPattern)
      .map((ko) => {
        // 글자 사이 띄어쓰기는 있어도 되고 없어도 됨
        const body = ko
          .replace(/\s+/g, '')
          .split(/(\d+)/)
          .filter(Boolean)
          .map((part) => (/^\d+$/.test(part) ? '(\\d+(?:\\.\\d+)?)' : [...part].map(esc).join('\\s*')))
          .join('\\s*');
        return { re: new RegExp(body, 'g'), en: dict.get(ko) ?? '', len: ko.length };
      })
      .sort((a, b) => b.len - a.len);
    patCache.set(keys, l);
  }
  return l;
};

export function translate(name: string, dict: Map<string, string>, keys: string[]): { en: string; pieces: Piece[]; unknown: string[] } {
  const pieces: Piece[] = [];
  // 먼저 틀(숫자 들어간 단어)을 통째로 바꿔 둠 — 3호5합 이 [호] [합] 으로 따로 나뉘지 않게
  const filled: string[] = [];
  const origin: string[] = []; // 바꿔 둔 자리의 원래 한글 (캐릭터 태그 · 사전 저장 제안에 씀)
  // 띄어쓰기가 들어간 사전 단어 (예: 귀멸의 칼날) — 띄어쓰기로 나누기 전에 통째로 (붙여 써도 맞음)
  for (const ph of phrasesOf(keys, dict)) {
    name = name.replace(ph.re, (m0) => {
      filled.push(ph.en);
      origin.push(ph.ko);
      void m0;
      return ` \uE000${filled.length - 1}\uE001 `;
    });
  }
  for (const pt of patternsOf(keys, dict)) {
    name = name.replace(pt.re, (...m) => {
      const nums = (m.slice(1).filter((x) => typeof x === 'string' && /^\d/.test(x)) as string[]);
      let i = 0;
      filled.push(pt.en.replace(/\d+(?:\.\d+)?/g, () => nums[i++] ?? ''));
      origin.push(String(m[0]).trim());
      return ` \uE000${filled.length - 1}\uE001 `;
    });
  }
  const tokens = name.split(/(\s+|[()[\]{}/,+·_\-|]+)/).filter((t) => t !== '');
  for (const tok of tokens) {
    const ph = tok.match(/^\uE000(\d+)\uE001$/);
    if (ph) {
      pieces.push({ text: origin[Number(ph[1])] ?? tok, en: filled[Number(ph[1])] ?? '' });
      continue;
    }
    if (!HANGUL.test(tok)) {
      pieces.push({ text: tok, en: tok });
      continue;
    }
    // 덩어리 전체가 사전에 있으면 그대로
    if (dict.has(tok)) {
      pieces.push({ text: tok, en: dict.get(tok) });
      continue;
    }
    // '00용' (아동용 · 차량용 · 아이폰용): 끝의 '용' 은 Dragon 이 아니라 'for 00'
    //   덩어리 전체 · '…용' 으로 끝나는 사전 단어(전용 · 휴대용 …)가 있으면 그걸 쓰고, 사용 · 비용 같은 낱말은 빼요
    let tk = tok;
    if (tk.length >= 2 && tk.endsWith('용') && !NOT_FOR.has(tk) && ![...NOT_FOR].some((w) => tk.endsWith(w)) && !keys.some((k) => k.length >= 2 && k.endsWith('용') && tk.endsWith(k))) {
      pieces.push({ text: '용', en: 'for' });
      tk = tk.slice(0, -1);
    }
    // 사전 단어로 자르기: 모르는 글자가 가장 적게 남는 쪽으로 (앞에서부터 욕심내서 자르면 '기타이어폰' → 기 · 타이 · 어폰 처럼 틀림)
    //   점수 = 모르는 글자 100 + 모르는 덩어리 하나 10 + 사전 단어 하나 1 (작을수록 좋음 · 같으면 앞에서 긴 단어)
    const n = tk.length;
    const first = byFirst(keys);
    type Step = { c: number; next: number; kind: 'w' | 'x' | 'u'; w?: string };
    const best: Step[][] = Array.from({ length: n + 1 }, () => []);
    best[n][0] = best[n][1] = { c: 0, next: n, kind: 'x' };
    for (let p = n - 1; p >= 0; p--) {
      for (const u of [0, 1]) {
        let b: Step = { c: Infinity, next: p + 1, kind: 'u' };
        if (!HANGUL.test(tk[p])) {
          let q = p;
          while (q < n && !HANGUL.test(tk[q])) q++;
          b = { c: best[q][0].c, next: q, kind: 'x' };
        } else {
          for (const key of first.get(tk[p]) ?? []) {
            if (!tk.startsWith(key, p)) continue;
            const c = 1 + best[p + key.length][0].c;
            if (c < b.c) b = { c, next: p + key.length, kind: 'w', w: key };
          }
          const cu = 100 + (u ? 0 : 10) + best[p + 1][1].c;
          if (cu < b.c) b = { c: cu, next: p + 1, kind: 'u' };
        }
        best[p][u] = b;
      }
    }
    let unk = '';
    const flush = () => {
      if (unk) pieces.push({ text: unk, unknown: true });
      unk = '';
    };
    for (let p = 0, u = 0; p < n; ) {
      const b = best[p][u];
      if (b.kind === 'u') {
        unk += tk[p];
        u = 1;
      } else {
        flush();
        const t = tk.slice(p, b.next);
        pieces.push(b.kind === 'w' ? { text: t, en: dict.get(b.w!) } : { text: t, en: t });
        u = 0;
      }
      p = b.next;
    }
    flush();
  }
  // 영어 이어 붙이기: 공백·기호는 그대로, 단어 사이엔 띄어쓰기
  let en = '';
  for (const p of pieces) {
    const t = p.unknown ? `[${p.text}]` : p.en ?? '';
    if (/^\s+$/.test(t)) {
      en += ' ';
      continue;
    }
    if (en && !/[\s(/[-]$/.test(en) && !/^[)\],.]/.test(t) && !/^[()[\]{}/,+·_\-|]+$/.test(p.text)) en += ' ';
    en += t;
  }
  en = en.replace(/\uE000(\d+)\uE001/g, (_, i) => filled[Number(i)] ?? '').replace(/\s{2,}/g, ' ').trim();
  return { en, pieces, unknown: [...new Set(pieces.filter((p) => p.unknown).map((p) => p.text))] };
}

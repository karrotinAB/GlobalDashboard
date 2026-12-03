// 📚 제품명 중앙 저장소: 제품코드 → 한글명 (sku_nickname_kor) (+ 영문명)
//   Firestore skuNames/{제품코드 앞 5자리} = { data: '{"코드":["한글명","영문명"]}', at } — 서버(skuNameLookup)만 씀 · 누구나 읽음
//   어느 페이지에서든: const names = await skuNames(['12345678', …])  → { '12345678': { kor, eng } }
//     저장소에 없는 코드는 서버가 찾아서 (번역 목록 → 회사 API getproductinfo) 저장소에 넣고 돌려줌
//   한 번 읽은 묶음은 이 화면이 열려 있는 동안 기억
import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../firebase';
import { DATA_MODE } from '../data/store';

export interface SkuName {
  kor?: string;
  eng?: string;
}
type Chunk = Record<string, [string, string?]>;
const chunks = new Map<string, Promise<Chunk>>();
const prefixOf = (c: string) => c.slice(0, 5);

function chunk(p: string, fresh = false): Promise<Chunk> {
  if (fresh || !chunks.has(p))
    chunks.set(
      p,
      getDoc(doc(db, 'skuNames', p))
        .then((d) => {
          if (d.get('v') !== 2) return {}; // 예전 (sku_name_kor) 것은 안 씀 → 서버가 다시 찾음
          try {
            return JSON.parse((d.get('data') as string) ?? '{}') as Chunk;
          } catch {
            return {};
          }
        })
        .catch(() => {
          chunks.delete(p);
          return {};
        }),
    );
  return chunks.get(p)!;
}

/** 저장소에 있는 것만 (서버 안 부름) */
export async function storedSkuNames(codes: string[]): Promise<Record<string, SkuName>> {
  if (DATA_MODE === 'local') return {};
  const list = [...new Set(codes.map((c) => String(c).trim()).filter(Boolean))];
  const out: Record<string, SkuName> = {};
  await Promise.all(
    [...new Set(list.map(prefixOf))].map(async (p) => {
      const ch = await chunk(p);
      for (const c of list) if (prefixOf(c) === p && ch[c]?.[0]) out[c] = { kor: ch[c][0] || undefined, eng: ch[c][1] || undefined };
    }),
  );
  return out;
}

export interface SkuNameResult {
  names: Record<string, SkuName>;
  left: string[]; // 못 찾은 코드
  note?: string; // 서버 오류 · 멈춘 이유
}
/** 저장소 → 없으면 서버가 찾아서 저장소에 넣음 (회사 API 는 2초에 하나씩이라 새 코드가 많으면 조금 걸림) */
export async function skuNames(codes: string[], onProgress?: (done: number, total: number) => void): Promise<SkuNameResult> {
  const list = [...new Set(codes.map((c) => String(c).trim()).filter((c) => /^\d{4,10}$/.test(c)))];
  if (DATA_MODE === 'local' || !list.length) return { names: {}, left: list };
  const names = await storedSkuNames(list);
  const want = list.filter((c) => !names[c]);
  if (!want.length) return { names, left: [] };
  // 서버는 한 번에 최대 60개 · 100초 → 40개씩 나눠서 끝까지 (회사 API 2초에 하나)
  const call = httpsCallable(functions, 'skuNameLookup', { timeout: 160000 });
  let note: string | undefined;
  try {
    for (let i = 0; i < want.length; i += 40) {
      onProgress?.(i, want.length);
      const part = want.slice(i, i + 40);
      const r = (await call({ codes: part })).data as { names: Record<string, string>; stopped?: string; asked?: number };
      for (const [c, kor] of Object.entries(r.names ?? {})) names[c] = { ...names[c], kor };
      // 서버가 새로 넣은 묶음은 다음에 다시 읽게
      for (const p of new Set(Object.keys(r.names ?? {}).map(prefixOf))) chunks.delete(p);
      if (r.stopped && !/시간/.test(r.stopped)) {
        note = r.stopped; // 회사 API 오류 · 제한 → 멈춤
        break;
      }
    }
    return { names, left: list.filter((c) => !names[c]), note };
  } catch (e) {
    const m = (e as Error).message;
    return { names, left: list.filter((c) => !names[c]), note: /not.?found/i.test(m) || /^internal$/i.test(m.trim()) ? '서버에 아직 안 올라갔어요 — deploy.bat 을 돌린 뒤 다시' : m };
  }
}

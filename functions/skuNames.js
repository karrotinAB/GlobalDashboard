// 제품 한글명 (클레임 › Credit Note 제품명 채우기): 제품코드 → sku_nickname_kor (없으면 sku_name_kor) (+ 영문명은 같이 기억만)
//   1) 한 번 찾은 건 skuNames/{코드 앞 5자리} = { data: '{"코드":["한글명","영문명"]}' } 에서 바로
//   2) 번역 탭이 모아 둔 목록 (skuMissing — 영문명이 빈 제품들) 에 있으면 거기서
//   3) 그래도 없으면 getproductinfo.asp?SKU_CODE= 로 하나씩 (회사 API 1분 30번 제한 → 2.1초씩 쉼)
import { exCfg, listOf, rowOf, call, shardOf } from './skuMissing.js';

const ONE = 'https://ex.artbox.kr/api/getproductinfo.asp';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const str = (v) => (v === null || v === undefined ? '' : String(v).trim());
const readJson = (snap) => {
  try {
    return JSON.parse(snap.get('data') ?? '{}');
  } catch {
    return {};
  }
};

export async function skuNames(db, codes0, { fetchImpl = fetch, wait = sleep, budgetMs = 100000, max = 60 } = {}) {
  const codes = [...new Set((codes0 ?? []).map(str).filter((c) => /^\d{4,10}$/.test(c)))].slice(0, 500);
  const out = {}; // 코드 → 한글명
  const cache = {}; // 앞 5자리 → { 코드: [kor, eng] }
  for (const p of [...new Set(codes.map((c) => c.slice(0, 5)))]) {
    const snap = await db.doc(`skuNames/${p}`).get();
    cache[p] = snap.get('v') === 2 ? readJson(snap) : {}; // v2 = sku_nickname_kor 기준 (예전 것은 다시 찾음)
  }
  const dirty = new Set();
  const keep = (c, kor, eng) => {
    const p = c.slice(0, 5);
    cache[p][c] = [kor, eng];
    dirty.add(p);
  };
  let want = [];
  for (const c of codes) {
    const hit = cache[c.slice(0, 5)]?.[c];
    if (hit?.[0]) out[c] = hit[0];
    else want.push(c);
  }
  // 번역 목록 (영문명이 빈 제품): [닉네임/한글명, 구분, 대분류, 중분류, 영문명, …]
  if (want.length) {
    const shards = {};
    for (const s of [...new Set(want.map(shardOf))]) shards[s] = readJson(await db.doc(`skuMissing/${s}`).get());
    want = want.filter((c) => {
      const row = shards[shardOf(c)]?.[c];
      const kor = Array.isArray(row) ? str(row[0]) : '';
      if (!kor) return true;
      out[c] = kor;
      keep(c, kor, str(row[4]));
      return false;
    });
  }
  // 회사 API 로 하나씩
  let asked = 0;
  let stopped = '';
  if (want.length) {
    const sec = (await db.doc('secrets/sku').get()).data() ?? {};
    const cfg = { ...(await exCfg(db, sec)) };
    const url = str(sec.oneUrl) || ONE;
    const last = { at: 0 };
    const t0 = Date.now();
    for (const c of want.slice(0, max)) {
      if (Date.now() - t0 > budgetMs) {
        stopped = '시간이 다 돼서';
        break;
      }
      try {
        const rows = listOf(await call(url, cfg, { SKU_CODE: c }, fetchImpl, wait, last)).map(rowOf);
        const r = rows.find((x) => x.code === c) ?? (rows.length === 1 ? rows[0] : undefined);
        asked++;
        const kor = str(r?.nick) || str(r?.kor); // 한글명 = sku_nickname_kor (없으면 sku_name_kor)
        if (kor) {
          out[c] = kor;
          keep(c, kor, str(r?.eng));
        }
      } catch (e) {
        stopped = e.message;
        break;
      }
    }
  }
  const at = new Date().toISOString();
  for (const p of dirty) await db.doc(`skuNames/${p}`).set({ data: JSON.stringify(cache[p]), at, v: 2 });
  const left = codes.filter((c) => !out[c]).length;
  return { names: out, asked, left, stopped };
}

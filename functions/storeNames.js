// 매장명: 회사 API getpartnerinfo.asp?STORE_ID= 의 STORE_NAME → storeNames/{STORE_ID} = { name, at }
//   주문 관리에서 '주문 이름을 매장명으로' 를 켠 업체의 주문 이름에 씀. 한 번 찾은 매장은 다시 안 물음
//   회사 API 제한 (1분 30번) → 부를 때마다 2.1초 이상 쉼 · 4자리 점포코드로 한 번에 (하위 매장 전부) · 한 번에 최대 25개 점포코드
import { call, exCfg, flat, listOf } from './skuMissing.js';
import { RateLimited } from './sku.js';

const URL = 'https://ex.artbox.kr/api/getpartnerinfo.asp';
const MAX = 25;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// force: 이미 적어 둔 매장도 (이름이 빈 것 포함) 다시 물음 · 결과마다 응답 앞부분을 같이 돌려줌 (관리자 확인용)
export async function lookupStoreNames(db, ids0, { fetchImpl = fetch, wait = sleep, force = false } = {}) {
  const ids = [...new Set((ids0 ?? []).map((x) => String(x ?? '').trim()).filter((x) => /^[0-9A-Za-z-]{3,20}$/.test(x)))];
  const todo = [];
  for (const id of ids) if (force || !(await db.doc(`storeNames/${id}`).get()).exists) todo.push(id);
  if (!todo.length) return { asked: 0, found: 0, left: 0, results: [] };
  const sec = (await db.doc('secrets/sku').get()).data() ?? {};
  // 키: 매장 정보는 주문(ERP) 쪽 키로 열리는 경우가 많음 → partnerKey(있으면) · ERP 키 · 제품(번역) 키 순서로, 401/403 이면 다음 키
  const erp = (await db.doc('secrets/erp').get()).data() ?? {};
  const erpField = Object.keys(erp).find((k) => k.replace(/[_\s-]/g, '').toLowerCase() === 'apikey');
  const cfgs = [];
  if (sec.partnerKey) cfgs.push({ key: String(sec.partnerKey).trim(), header: String(sec.partnerHeader ?? 'X-API-Key').trim() || 'X-API-Key' });
  if (erpField && erp[erpField]) cfgs.push({ key: String(erp[erpField]).trim(), header: 'X-API-Key' });
  try {
    cfgs.push(await exCfg(db, sec));
  } catch {
    /* 제품 키가 없어도 됨 */
  }
  if (!cfgs.length) throw new Error('API 키가 없어요 (secrets/erp 또는 secrets/sku)');
  let ki = 0;
  const url = String(sec.partnerUrl ?? URL).trim() || URL;
  const last = { at: 0 };
  let found = 0;
  let asked = 0;
  let stopped = '';
  const results = [];
  // 4자리(점포코드)로 한 번 부르면 하위 매장이 다 옴 (IT실 안내) → 같은 4자리 매장들은 한 번에
  const groups = new Map();
  for (const id of todo) {
    const g = /^\d{6}$/.test(id) ? id.slice(0, 4) : id;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(id);
  }
  const nameIn = (row) => {
    const f = flat(row);
    const k = Object.keys(f).find((x) => /storename$|^storenm$/.test(x));
    return k ? String(f[k] ?? '').trim() : '';
  };
  const idIn = (row) => {
    const f = flat(row);
    const k = Object.keys(f).find((x) => /^storeid$/.test(x));
    return k ? String(f[k] ?? '').trim() : '';
  };
  let doneIds = 0;
  for (const [g, ids] of [...groups].slice(0, MAX)) {
    let body;
    try {
      for (;;) {
        try {
          body = await call(url, cfgs[ki], { STORE_ID: g }, fetchImpl, wait, last);
          break;
        } catch (e) {
          // 키가 안 맞으면 다음 키로 (맞는 키를 찾으면 그 뒤 매장도 그 키로)
          if (/API 40[13]/.test(e.message) && ki < cfgs.length - 1) {
            ki++;
            continue;
          }
          throw e;
        }
      }
    } catch (e) {
      stopped = e instanceof RateLimited ? e.message : `오류: ${e.message}${/API 40[13]/.test(e.message) ? ` — 키 ${cfgs.length}개(${cfgs.length > 1 ? 'ERP · 제품' : '하나'}) 모두 안 맞아요` : ''}`;
      results.push({ id: g, name: '', error: stopped });
      break;
    }
    asked++;
    const rows = listOf(body);
    const byId = new Map(rows.map((r) => [idIn(r), nameIn(r)]));
    const at = new Date().toISOString();
    // 같이 온 하위 매장 이름도 적어 둠 (다음에 그 매장 주문이 들어와도 다시 안 물음)
    for (const [sid, name] of byId) if (sid && name && !ids.includes(sid)) await db.doc(`storeNames/${sid}`).set({ name, at });
    for (const id of ids) {
      const name = byId.get(id) ?? (ids.length === 1 && rows.length === 1 && !idIn(rows[0]) ? nameIn(rows[0]) : '');
      // 못 찾아도 적어 둠 (빈 이름) → 다시 안 물음
      await db.doc(`storeNames/${id}`).set({ name, at });
      if (name) found++;
      results.push({ id, name, raw: JSON.stringify(body).slice(0, 300) });
      doneIds++;
    }
  }
  return { asked, found, left: todo.length - doneIds, stopped, results };
}

// 🔨 코드따기 › 새 코드 확인하기: 제품코드 +1 을 getproductinfo.asp?SKU_CODE= 로 물어봄
//   있으면 (이미 누가 딴 코드) codeTool/found 에 적어 두고 다음 +1 · 없으면 그 코드가 새 코드
//   1분 30번 제한 → 2.1초씩 쉼 · 한 번에 최대 25개까지 (그래도 계속 있으면 다음에 거기서부터)
const PRODUCT = 'https://ex.artbox.kr/api/getproductinfo.asp';
const plus = (c, n = 1) => String(BigInt(c) + BigInt(n)).padStart(c.length, '0');
//   count: 새로 딸 제품 수 → 연달아 비어 있는 count 개를 찾음 (중간에 있으면 그 뒤부터 다시)
export async function nextFreeCode(db, start0, { count: count0 = 1, fetchImpl = fetch, wait = sleep, max = 25 } = {}) {
  const count = Math.max(1, Math.min(20, Number(count0) || 1));
  const start = String(start0 ?? '').trim();
  if (!/^\d{6,12}$/.test(start)) throw new Error('시작 코드가 숫자가 아니에요');
  const sec = (await db.doc('secrets/sku').get()).data() ?? {};
  const cfg = await exCfg(db, sec);
  const last = { at: 0 };
  const ref = db.doc('codeTool/found');
  const prev = (await ref.get()).data() ?? {};
  const rows = Array.isArray(prev.rows) ? prev.rows : [];
  const seen = new Set(rows.map((r) => JSON.parse(r)[0]));
  // 지난번에 이미 찾아 둔 코드는 건너뜀
  let code = plus(start);
  while (seen.has(code)) code = plus(code);
  const found = [];
  let sample = '';
  let run = code; // 비어 있는 줄의 시작
  let free = 0; // run 부터 연달아 빈 개수
  for (let i = 0; i < max; i++) {
    if (seen.has(code)) {
      code = plus(code);
      run = code;
      free = 0;
      continue;
    }
    const body = await call(PRODUCT, cfg, { SKU_CODE: code }, fetchImpl, wait, last);
    const item = listOf(body).map((x) => flat(x)).find((f) => Object.entries(f).some(([k, v]) => /sku|code/.test(k) && String(v ?? '').trim() === code));
    if (!sample) sample = JSON.stringify(body).slice(0, 300);
    if (!item) {
      free++;
      if (free >= count) {
        if (found.length) await ref.set({ rows: [...rows, ...found.map((r) => JSON.stringify(r))], at: Date.now() });
        return { next: run, found, done: true, sample };
      }
      code = plus(code);
      continue;
    }
    const pick = (re) => Object.entries(item).find(([k, v]) => re.test(k) && v !== '' && v !== null && typeof v !== 'object')?.[1];
    const price = Number(String(pick(/saleprice|sellprice|price/) ?? '').replace(/[,\s]/g, ''));
    found.push([code, String(pick(/skuname|productname|nickname|name/) ?? ''), isFinite(price) && price ? price : null]);
    code = plus(code);
    run = code;
    free = 0;
  }
  await ref.set({ rows: [...rows, ...found.map((r) => JSON.stringify(r))], at: Date.now() });
  return { next: run, found, done: false, sample };
}

// 🎵 코드따기 › KPOP 바코드 찾기: 관리자가 올린 KPOP 엑셀의 마지막 36 코드 +1 부터 회사에 물어보고,
//   분류가 디지털(03) › 음향기기(02) › 특정매입(99) › 케이팝앨범(01) 인 제품만 codeTool/kpopFound 에 [코드, 이름, 바코드]
//   다른 분류 제품은 건너뛰고 cursor (마지막으로 있던 코드) 만 앞으로 · 연달아 5개 없으면 끝
//   1분 30번 제한 → 2.1초씩 · 한 번에 최대 max 개
const catVal = (f, part) => {
  const k = Object.keys(f).find((x) => !/export/.test(x) && new RegExp(`categor(y)?${part}$`).test(x));
  return k ? String(f[k] ?? '').trim() : '';
};
export const isKpopAlbum = (f) =>
  /케이팝\s*앨범/.test(catVal(f, '(sml|small)(name|nm)')) ||
  (catVal(f, 'team(code|cd)') === '03' && catVal(f, '(lrg|large)(code|cd)') === '02' && catVal(f, '(midd|mid|middle)(code|cd)') === '99' && catVal(f, '(sml|small)(code|cd)') === '01');
export async function kpopScan(db, { fetchImpl = fetch, wait = sleep, max = 50 } = {}) {
  const meta = (await db.doc('codeTool/kpop').get()).data() ?? {};
  const base = String(meta.last ?? '');
  if (!/^\d{6,12}$/.test(base)) throw new Error('KPOP 엑셀에 36 제품코드가 없어서 이어서 찾을 수 없어요');
  const sec = (await db.doc('secrets/sku').get()).data() ?? {};
  const cfg = await exCfg(db, sec);
  const last = { at: 0 };
  const ref = db.doc('codeTool/kpopFound');
  const prev = (await ref.get()).data() ?? {};
  const rows = Array.isArray(prev.rows) ? prev.rows : [];
  let cursor = String(prev.cursor ?? '');
  if (cursor.length !== base.length || cursor < base) cursor = base;
  let code = plus(cursor);
  let miss = 0;
  let checked = 0;
  let done = false;
  let sample = '';
  const found = [];
  for (let i = 0; i < max; i++) {
    const body = await call(PRODUCT, cfg, { SKU_CODE: code }, fetchImpl, wait, last);
    checked++;
    const item = listOf(body).map((x) => flat(x)).find((f) => Object.entries(f).some(([k, v]) => /sku|code/.test(k) && String(v ?? '').trim() === code));
    if (!item) {
      if (++miss >= 5) {
        done = true;
        break;
      }
      code = plus(code);
      continue;
    }
    if (!sample) sample = JSON.stringify(body).slice(0, 400);
    miss = 0;
    cursor = code;
    if (isKpopAlbum(item)) {
      const pick = (re) => Object.entries(item).find(([k, v]) => re.test(k) && v !== '' && v !== null && typeof v !== 'object')?.[1];
      found.push([code, String(pick(/skuname|productname|nickname|name/) ?? ''), String(pick(/barcode|bar_?cd|ean/) ?? '')]);
    }
    code = plus(code);
  }
  await ref.set({ rows: [...rows, ...found.map((r) => JSON.stringify(r))], cursor, at: Date.now() });
  return { found, checked, cursor, done, sample };
}

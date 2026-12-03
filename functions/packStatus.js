// 관리부 패킹 상태 (회사 API getExportPackingData): 주문마다 '패킹리스트 등록여부' · '최종승인(마감) 여부' · 포장 방식
//   요청: STORE_ID (6자리) + ORDER_DATE (yyyy.mm.dd) → data[]: { orderDate, expNo, storeId, packingRequest, packingListRegisteredYn, finalApprovalYn }
//   → 주문 문서의 packListDone / packListAt · finalApproved / finalApprovedAt · packingRequest 를 채움
//   사이트(주문 관리 › 관리부 패킹)는 이 칸만 보면 ✓ 패킹 완료 · ⚠ 지연 · 팔렛트 원(박스 포장은 팔렛트 작업 없음)을 그림
//   키: 다른 회사 API 와 같은 키 (secrets/sku · secrets/erp — skuMissing.exCfg 가 맞는 키를 찾아 씀)
//   회사 API 제한: 같은 키로 1분 20번 (넘으면 429 + Retry-After) → 3.5초에 한 번 (1분 17번) · 429 면 call() 이 쉬었다 다시
//   같은 매장 + 주문일자는 한 번만 · 다 끝난 주문(등록 + 승인, 박스면 등록만) · 아직 접수 전 주문은 안 부름
import { call, exCfg } from './skuMissing.js';

const API_URL = 'https://artbox.kr/api_ab/getExportPackingData.asp';
const DAYS = 90; // 주문일자가 이보다 오래된 건 안 봄
const PACK_GAP = 3500; // 1분 20번 제한보다 넉넉히
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const yn = (v) => (v === null || v === undefined || v === '' ? undefined : String(v).trim().toUpperCase() === 'Y');
const todayIso = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); // 서울 날짜

/** 이 주문을 더 확인할 필요가 있나: 패킹리스트 등록 + (팔렛트면 최종승인까지) 끝났으면 그만 */
export const needsPack = (o, since) =>
  !!o.erp &&
  !o.erpArchive &&
  !o.shipped &&
  /^\d{6}$/.test(String(o.storeCode ?? '').trim()) &&
  /^\d{4}-\d{2}-\d{2}/.test(String(o.orderDate ?? '')) &&
  String(o.orderDate) >= since &&
  String(o.acceptDate || o.orderDate).slice(0, 10) <= todayIso() && // 아직 관리부로 안 넘어간(접수 전) 주문은 나중에
  !(o.packListDone && (o.finalApproved || (o.packingRequest && o.packingRequest !== '팔레트')));

/** API 줄(들) → 주문에 넣을 칸 (여러 줄이면: 모두 등록돼야 등록 · 모두 승인돼야 승인) */
export function statusOf(rows, o, today = todayIso()) {
  if (!rows.length) return {};
  const pack = rows.map((r) => yn(r.packingListRegisteredYn));
  const appr = rows.map((r) => yn(r.finalApprovalYn)).filter((x) => x !== undefined);
  const req = [...new Set(rows.map((r) => String(r.packingRequest ?? '').trim()).filter(Boolean))];
  const out = {};
  if (pack.some((x) => x !== undefined)) {
    const done = pack.every((x) => x === true);
    out.packListDone = done;
    // 등록한 날: API 는 Y/N 만 줌 → N 이었다가 Y 로 바뀐 걸 본 날 (1시간마다 보니까 거의 그날) · 처음부터 Y 면 날짜 모름
    if (done && !o.packListAt && o.packListDone === false) out.packListAt = today;
    // 처음 볼 때부터 Y: 정확한 날은 모르지만 '늦어도 이날까지는 끝남' (간트 줄 끝)
    else if (done && !o.packListAt && !o.packListSeenAt) out.packListSeenAt = today;
  }
  if (appr.length) {
    const done = appr.every((x) => x === true);
    out.finalApproved = done;
    if (done && !o.finalApprovedAt && o.finalApproved === false) out.finalApprovedAt = today;
  }
  if (req.length) out.packingRequest = req.includes('팔레트') ? '팔레트' : req[0]; // 하나라도 팔레트면 팔렛트 작업 있음
  return out;
}

/** 진행중 ERP 등록 주문들의 패킹 상태를 API 로 확인해서 바뀐 칸만 저장 */
export async function syncPackStatus(db, colOf, { teams = ['1', '2', '3'], fetchImpl = fetch, wait = sleep, budgetMs = 480000, onProgress, days = DAYS } = {}) {
  const t0 = Date.now();
  const sec = (await db.doc('secrets/sku').get()).data() ?? {};
  const cfg = await exCfg(db, sec);
  const last = { at: 0 };
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  // matched: API 에 그 주문 줄이 있었음 · noRow: 불렀는데 그 주문 줄이 없음 (아직 관리부 데이터 없음) · changes: 바뀐 주문 이름 (최근 것)
  const result = { called: 0, checked: 0, updated: 0, matched: 0, noRow: 0, changes: [], errors: [], stopped: '' };
  // 매장 + 주문일자 → 주문들 (여러 조에 걸쳐도 한 번만 부름)
  const groups = new Map();
  for (const team of teams) {
    // 최근 주문만 읽음 (주문일자 범위) — ERP 등록 여부는 아래 needsPack 에서 거름 (예전엔 ERP 등록 주문 전부를 매시간 읽었음)
    const snap = await db.collection(colOf(team, 'orders')).where('orderDate', '>=', since).get();
    for (const d of snap.docs) {
      const o = d.data();
      if (!needsPack(o, since)) continue;
      const k = `${String(o.storeCode).trim()}|${String(o.orderDate).slice(0, 10)}`;
      groups.set(k, [...(groups.get(k) ?? []), { ref: d.ref, o }]);
    }
  }
  // 오래전에 확인한 매장 · 날짜부터 (시간이 모자라 중간에 멈춰도 다음 번엔 못 한 것부터 — 늘 같은 데서 끊기지 않게)
  const cursorRef = db.doc('apiImports/_packCursor');
  const cursor = (await cursorRef.get()).data()?.checked ?? {};
  const ordered = [...groups.entries()].sort((a, b) => String(cursor[a[0]] ?? '').localeCompare(String(cursor[b[0]] ?? '')));
  const checkedNow = {};
  let i = 0;
  const progress = (current) => onProgress?.({ running: true, done: i, total: groups.size, current, called: result.called, updated: result.updated, matched: result.matched, noRow: result.noRow, changes: result.changes.slice(-5), startedAt: new Date(t0).toISOString() });
  progress('');
  for (const [k, list] of ordered) {
    i++;
    if (Date.now() - t0 > budgetMs) {
      result.stopped = '시간이 다 돼서 다음 번에 이어서 해요';
      break;
    }
    const [storeId, date] = k.split('|');
    await progress(`매장 ${storeId} · ${date.replace(/-/g, '.')} (주문 ${list.length}건)`);
    let rows;
    const gap = Date.now() - last.at;
    if (gap < PACK_GAP) await wait(PACK_GAP - gap);
    try {
      const body = await call(API_URL, cfg, { STORE_ID: storeId, ORDER_DATE: date.replace(/-/g, '.') }, fetchImpl, wait, last);
      result.called++;
      checkedNow[k] = new Date().toISOString();
      if (body && body.success === false) {
        result.noRow += list.length; // 데이터 없음
        continue;
      }
      rows = Array.isArray(body?.data) ? body.data : [];
    } catch (e) {
      result.errors.push(`${storeId} ${date}: ${e.message}`);
      if (/너무 잦다|키 확인/.test(e.message)) {
        result.stopped = e.message;
        break;
      }
      continue;
    }
    // 수출번호가 안 맞는 줄 · 주문이 하나씩만 남으면 (예: 수출번호를 나중에 다시 딴 경우) 그 둘을 짝지음
    const ourExp = new Set(list.map((x) => String(x.o.expNo ?? '')).filter(Boolean));
    const freeRows = rows.filter((r) => !ourExp.has(String(r.expNo ?? '')));
    const freeOrders = list.filter((x) => x.o.expNo && !rows.some((r) => String(r.expNo ?? '') === String(x.o.expNo)));
    const pair = freeRows.length === 1 && freeOrders.length === 1 ? { o: freeOrders[0].o, row: freeRows[0] } : null;
    for (const { ref, o } of list) {
      result.checked++;
      // 수출번호(expNo)가 있으면 그 줄만 · 없으면 그 매장 · 주문일자의 모든 줄
      const mine = pair && pair.o === o ? [pair.row] : o.expNo ? rows.filter((r) => String(r.expNo ?? '') === String(o.expNo)) : rows;
      if (!mine.length) {
        result.noRow++;
        continue;
      }
      result.matched++;
      const next = statusOf(mine, o);
      const changed = Object.fromEntries(Object.entries(next).filter(([key, v]) => o[key] !== v));
      if (!Object.keys(changed).length) continue;
      await ref.update({ ...changed, packSyncedAt: new Date().toISOString() });
      result.updated++;
      result.changes.push(`${o.name ?? ''} (${storeId} ${date.slice(5).replace('-', '.')})${changed.packListDone ? ' · 패킹리스트 등록' : ''}${changed.finalApproved ? ' · 팔렛트 작업 완료' : ''}`);
    }
  }
  // 확인한 때 기록 (지금 대상인 것만 남김 — 끝난 주문 것은 버림)
  const nextCursor = Object.fromEntries([...groups.keys()].map((k) => [k, checkedNow[k] ?? cursor[k] ?? '']).filter(([, v]) => v));
  await cursorRef.set({ checked: nextCursor, at: new Date().toISOString() }).catch(() => {});
  result.errors = result.errors.slice(0, 10);
  result.changes = result.changes.slice(-20);
  result.groups = groups.size;
  result.at = new Date().toISOString();
  return result;
}

/** 주문 하나만 지금 불러와서 저장 (관리부 패킹 상세의 '↻ 이 주문 불러오기')
 *  수출번호가 같은 줄 → 없으면 (응답이 한 줄뿐이면) 그 줄 · 수출번호가 없는 주문은 그 매장 · 날짜 전체 */
export async function syncPackOne(db, colOf, team, orderId, { fetchImpl = fetch } = {}) {
  const ref = db.doc(`${colOf(team, 'orders')}/${orderId}`);
  const o = (await ref.get()).data();
  if (!o) throw new Error('주문을 찾지 못했어요');
  const storeId = String(o.storeCode ?? '').trim();
  if (!/^\d{6}$/.test(storeId)) throw new Error('매장코드가 6자리 숫자가 아니에요');
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(o.orderDate ?? ''))) throw new Error('주문일자가 없어요');
  const sec = (await db.doc('secrets/sku').get()).data() ?? {};
  const cfg = await exCfg(db, sec);
  const body = await call(API_URL, cfg, { STORE_ID: storeId, ORDER_DATE: String(o.orderDate).slice(0, 10).replace(/-/g, '.') }, fetchImpl, sleep, { at: 0 });
  const rows = body?.success === false ? [] : Array.isArray(body?.data) ? body.data : [];
  const exp = String(o.expNo ?? '');
  let mine = exp ? rows.filter((r) => String(r.expNo ?? '') === exp) : rows;
  let how = exp ? '수출번호로 찾음' : '매장 · 날짜 전체';
  if (!mine.length && exp && rows.length === 1) {
    mine = rows;
    how = '수출번호는 다르지만 그 매장 · 날짜에 한 줄뿐이라 그 줄로';
  }
  if (!mine.length) return { found: false, rows: rows.length, msg: rows.length ? `응답 ${rows.length}줄 중 수출번호 ${exp} 줄이 없어요` : '회사 API 에 이 매장 · 날짜 관리부 데이터가 아직 없어요' };
  const next = statusOf(mine, o);
  const changed = Object.fromEntries(Object.entries(next).filter(([key, v]) => o[key] !== v));
  if (Object.keys(changed).length) await ref.update({ ...changed, packSyncedAt: new Date().toISOString() });
  return { found: true, how, changed: Object.keys(changed).length, row: mine[0] };
}

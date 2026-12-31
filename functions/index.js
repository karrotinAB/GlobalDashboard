// Firebase 서버 함수 (배포: 저장소 폴더에서  npx firebase-tools deploy --only functions)
//  - syncOrderAmounts     : 평일 9:00~18:30 (서울) 30분마다 자동으로 주문 금액 갱신
//  - syncOrderAmountsNow  : 주문 관리의 '금액 새로고침' 버튼 (대시보드 사용자만)
//  - inspectOrderApi      : 관리자 확인용 — ERP API 응답 원본 보기 (아무것도 저장 안 함)
//  - syncMemAttendance / syncMemNow : mem 근태 자동 가져오기 (맨 아래)
// API 키: Firestore 콘솔 > secrets 컬렉션 > erp 문서 > apiKey 필드 (보안 규칙상 사이트에서는 못 읽음)

import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { diff, inspect, keepManual, needsSync, syncOne } from './sync.js';
import { fetchMemRows, toRecords } from './mem.js';
import { importNewOrders } from './importOrders.js';
import { loadCalendars } from './calendar.js';
import { countryHolidays } from './holidays.js';
import { defineSecret } from 'firebase-functions/params';

initializeApp();
const db = getFirestore();
// 📊 서버 읽기 측정 (meter.js): 정해진 시간에 도는 작업마다 읽은 문서 수 → readStats (관리자 설정 › 📊 읽기 측정)
import { metered } from './meter.js';
const onScheduleM = (name, opts, fn) => onSchedule(opts, (ev) => metered(db, name, () => fn(ev)));
const REGION = 'asia-northeast3'; // 서울 (Firestore 와 같은 곳)

async function apiKey() {
  const snap = await db.doc('secrets/erp').get();
  // 칸 이름 대소문자가 달라도 읽음 (apiKey / apikey / API_KEY …)
  const data = snap.data() ?? {};
  const field = Object.keys(data).find((k) => k.replace(/[_\s-]/g, '').toLowerCase() === 'apikey');
  const key = field ? data[field] : undefined;
  if (!key) throw new Error('secrets/erp 문서에 apiKey 칸이 없어요');
  return String(key).trim();
}

// 조마다 컬렉션이 따로: 2조 = orders, 1조 = t1_orders, 3조 = t3_orders (config 도 같은 규칙)
// 팀장님·이사님 개인 대시보드: p1a2b3c4_orders …
const TEAMS = ['1', '2', '3'];
const isPersonal = (t) => typeof t === 'string' && /^p[a-z0-9]+$/.test(t);
const colOf = (team, name) => (team === '2' ? name : isPersonal(team) ? `${team}_${name}` : `t${team}_${name}`);

/** 모든 조 + 개인 대시보드 공간 */
async function allSpaces() {
  const roles = await db.collection('roles').get();
  const personal = roles.docs.map((d) => d.get('space')).filter(isPersonal);
  return [...TEAMS, ...new Set(personal)];
}
// 모든 조 · 공간의 업체 문서 — 판매 · 환율 작업이 한 번 돌 때 여러 번 부르므로 5분 동안 재사용 (읽기 아끼기)
let _cosCache = null;
async function allCompanyDocs() {
  if (_cosCache && Date.now() - _cosCache.at < 5 * 60000) return _cosCache.docs;
  const docs = [];
  for (const space of await allSpaces()) docs.push(...(await db.collection(colOf(space, 'companies')).get()).docs);
  _cosCache = { at: Date.now(), docs };
  return docs;
}

// 서울 시각 (시 · 분)
const kstNow = () => {
  const d = new Date(Date.now() + 9 * 3600000);
  return { h: d.getUTCHours(), m: d.getUTCMinutes() };
};
async function runSync({ companyId, team, deep = true } = {}) {
  const key = await apiKey();
  const teams = team && (TEAMS.includes(team) || isPersonal(team)) ? [team] : await allSpaces();
  // ① 새 주문 자동 등록 (매장코드가 있는 업체만) → ② 금액 갱신 (새로 만든 주문도 같이)
  // 30분마다는 최근 3일 · 하루 첫 번(9:00)과 버튼은 최근 7일 — 금요일 저녁(18:30 뒤) · 주말에 들어온 주문이 월요일에 빠지지 않게
  const imp = await importNewOrders(db, colOf, teams, key, { days: deep ? 7 : 3 }).catch((e) => ({ created: 0, errors: [e.message] }));
  if (imp.created || imp.errors?.length) logger.info('order import', imp);
  let all = { checked: 0, updated: 0, errors: [...(imp.errors ?? [])].slice(0, 5) };
  for (const t of teams) {
    const r = await runTeam(key, t, companyId, deep);
    all = { checked: all.checked + r.checked, updated: all.updated + r.updated, errors: [...all.errors, ...r.errors].slice(0, 10) };
  }
  return { ...all, imported: imp.created ?? 0, at: new Date().toISOString() };
}

async function runTeam(key, team, companyId, deep = true) {
  const orders = db.collection(colOf(team, 'orders'));
  // 자동 갱신(업체 지정 없음)은 최근 6개월 주문만 읽음 — 예전엔 끝난 지 오래된 주문까지 30분마다 전부 읽어서 Firestore 읽기가 많았음
  //   (업체 하나를 버튼으로 갱신할 때는 그 업체 것 전부)
  //   30분마다 도는 것은 최근 35일 주문만 · 하루 첫 번째(9:00)와 버튼은 6개월 (오래된 주문은 하루 한 번이면 충분)
  const since = new Date(Date.now() - (deep ? 183 : 35) * 86400000).toISOString().slice(0, 10);
  const snap = companyId ? await orders.where('companyId', '==', companyId).get() : await orders.where('orderDate', '>=', since).get();
  const now = Date.now();
  let checked = 0;
  let updated = 0;
  const errors = [];
  for (const d of snap.docs) {
    const o = { ...d.data(), id: d.id };
    if (!needsSync(o, now)) continue;
    checked++;
    try {
      const next = keepManual(o, await syncOne(o, key));
      const changed = next ? diff(o, next) : {};
      const stamp = { apiSyncedAt: new Date().toISOString() };
      if (Object.keys(changed).length) {
        await d.ref.update({ ...changed, ...stamp });
        updated++;
      } else if (next && (!o.apiSyncedAt || Date.parse(stamp.apiSyncedAt) - Date.parse(o.apiSyncedAt) > 6 * 3600000)) {
        // 바뀐 게 없으면 '확인한 시각'만 6시간에 한 번 (예전엔 30분마다 모든 주문에 써서, 열어 둔 화면마다 주문 수만큼 읽기가 생겼음)
        await d.ref.update(stamp);
      }
    } catch (e) {
      errors.push(`${o.name}: ${e.message}`);
      logger.warn('sync failed', o.id, e.message);
    }
  }
  const result = { checked, updated, errors: errors.slice(0, 10), at: new Date().toISOString() };
  await db.doc(`${colOf(team, 'config')}/apiSync`).set({ id: 'apiSync', ...result, ranAt: FieldValue.serverTimestamp() }, { merge: true });
  logger.info('sync done', team, result);
  return result;
}

// 평일(월~금) 업무시간에만: 서울 시간 9:00 ~ 18:30, 30분마다
export const syncOrderAmounts = onScheduleM('syncOrderAmounts', { schedule: '*/30 9-18 * * 1-5', region: REGION, timeZone: 'Asia/Seoul' }, async () => {
  const { h, m } = kstNow();
  await runSync({ deep: h === 9 && m < 25 });
});

export const syncOrderAmountsNow = onCall({ region: REGION }, async (req) => {
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email) throw new HttpsError('unauthenticated', '로그인이 필요해요');
  const me = await db.doc(`roles/${email}`).get();
  const role = me.get('level');
  if (!['admin', 'member', 'lead', 'director'].includes(role)) throw new HttpsError('permission-denied', '대시보드 사용자만 쓸 수 있어요');
  let team = typeof req.data?.team === 'string' ? req.data.team : undefined;
  // 개인 대시보드는 그 주인(또는 관리자)만
  if (isPersonal(team) && role !== 'admin' && me.get('space') !== team) throw new HttpsError('permission-denied', '내 대시보드만 새로고침할 수 있어요');
  if (!team && role !== 'admin') team = role === 'member' ? String(me.get('team') ?? '2') : me.get('space');
  try {
    return await runSync({
      companyId: typeof req.data?.companyId === 'string' ? req.data.companyId : undefined,
      team,
    });
  } catch (e) {
    throw new HttpsError('internal', e.message);
  }
});

export const inspectOrderApi = onCall({ region: REGION }, async (req) => {
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email) throw new HttpsError('unauthenticated', '로그인이 필요해요');
  const role = (await db.doc(`roles/${email}`).get()).get('level');
  if (role !== 'admin') throw new HttpsError('permission-denied', '관리자만 쓸 수 있어요');
  const { orderDate, storeCode, expNo } = req.data ?? {};
  try {
    return await inspect({ orderDate, storeCode, expNo }, await apiKey());
  } catch (e) {
    throw new HttpsError('internal', e.message);
  }
});

// ------------------------------------------------------------------
// mem 근태 자동 가져오기 (노트북을 안 켜도 됨)
//  - syncMemAttendance(+Morning) : 평일 9~10시 10분마다, 12·14·16·17·18·19시 (서울)
//  - syncMemNow        : 설정 화면 '지금 가져오기' 버튼 (관리자만, 결과·오류 확인용)
// 아이디·비밀번호: Firebase 비밀값 저장소 (MEM_ID, MEM_PASSWORD) — 이 함수만 읽음
// 주소·칸 이름: Firestore secrets/mem 문서 (functions/mem.js 맨 위 설명)
// ------------------------------------------------------------------
const MEM_ID = defineSecret('MEM_ID');
const MEM_PASSWORD = defineSecret('MEM_PASSWORD');

const seoulDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()); // 2026-11-11

async function runMemSync() {
  const date = seoulDate();
  const status = db.doc('memDirectory/_status');
  try {
    const cfg = (await db.doc('secrets/mem').get()).data();
    if (!cfg) throw new Error('secrets/mem 문서가 없어요 (로그인 주소·근태 주소를 넣어 주세요)');
    // 입력할 때 같이 들어간 줄바꿈·앞뒤 공백 제거 (비밀번호 안쪽 글자는 그대로)
    const id = String(MEM_ID.value() ?? '').trim();
    const pw = String(MEM_PASSWORD.value() ?? '').replace(/^[\r\n]+|[\r\n]+$/g, '');
    if (!id || !pw) throw new Error('MEM_ID / MEM_PASSWORD 비밀값이 없어요');
    // 모든 공간(1~3조·팀장님·이사님·무역사무)이 올려 둔 mem 이름
    const dir = await db.collection('memDirectory').get();
    const names = [...new Set(dir.docs.flatMap((d) => (d.id === '_status' ? [] : d.get('names') ?? [])))];
    if (!names.length) throw new Error('공용 mem 이름 목록이 비어 있어요 (대시보드를 한 번 열면 채워져요)');
    const rows = await fetchMemRows(cfg, id, pw, date);
    const recs = toRecords(rows, names, date);
    const batch = db.batch();
    for (const r of recs) batch.set(db.doc(`memAttendance/${r.id}`), JSON.parse(JSON.stringify(r)));
    await batch.commit();
    const result = { ok: true, at: new Date().toISOString(), date, read: rows.length, saved: recs.length, names: recs.map((r) => r.name) };
    await status.set({ id: '_status', names: [], lastRun: result }, { merge: true });
    logger.info('mem sync', result);
    return result;
  } catch (e) {
    const result = { ok: false, at: new Date().toISOString(), date, error: e.message };
    await status.set({ id: '_status', names: [], lastRun: result }, { merge: true });
    logger.warn('mem sync failed', e.message);
    return result;
  }
}

// 평일: 9시 · 10시 · 12시 · 2시 · 4시 · 5시 · 6시 · 7시 (서울, 정각)
// + 출근 시간대 9:10 ~ 9:50 은 10분마다 (9:00 · 10:00 은 위에서) → 9~10시는 10분 간격 · 10:10 한 번 더
const memOpts = { region: REGION, timeZone: 'Asia/Seoul', secrets: [MEM_ID, MEM_PASSWORD] };
export const syncMemAttendance = onScheduleM('syncMemAttendance', { ...memOpts, schedule: '0 9,10,12,14,16,17,18,19 * * 1-5' }, async () => {
  await runMemSync();
});
export const syncMemAttendanceMorning = onScheduleM('syncMemAttendanceMorning', { ...memOpts, schedule: '10-50/10 9 * * 1-5' }, async () => {
  await runMemSync();
});
// 10시 출근(시차 등) 한 번 더: 10:10
export const syncMemAttendanceTen = onScheduleM('syncMemAttendanceTen', { ...memOpts, schedule: '10 10 * * 1-5' }, async () => {
  await runMemSync();
});

export const syncMemNow = onCall({ region: REGION, secrets: [MEM_ID, MEM_PASSWORD] }, async (req) => {
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email) throw new HttpsError('unauthenticated', '로그인이 필요해요');
  const role = (await db.doc(`roles/${email}`).get()).get('level');
  if (role !== 'admin') throw new HttpsError('permission-denied', '관리자만 쓸 수 있어요');
  return runMemSync();
});

// ------------------------------------------------------------------
// 업체 담당 조 바꾸기 (팀장님·이사님·관리자): 업체와 그 업체의 할일·주문·클레임을 다른 조로 옮김
// 조원은 다른 조 데이터를 못 고치므로 서버에서 권한 확인 후 처리
// ------------------------------------------------------------------
export const moveCompanyTeam = onCall({ region: REGION }, async (req) => {
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email) throw new HttpsError('unauthenticated', '로그인이 필요해요');
  const role = (await db.doc(`roles/${email}`).get()).get('level');
  if (!['admin', 'lead', 'director'].includes(role)) throw new HttpsError('permission-denied', '팀장님·이사님·관리자만 바꿀 수 있어요');
  const { companyId, from, to } = req.data ?? {};
  if (typeof companyId !== 'string' || !TEAMS.includes(from) || !TEAMS.includes(to) || from === to) throw new HttpsError('invalid-argument', '업체·조를 확인해 주세요');

  const src = db.doc(`${colOf(from, 'companies')}/${companyId}`);
  const snap = await src.get();
  if (!snap.exists) throw new HttpsError('not-found', '업체를 찾을 수 없어요');
  const destCount = (await db.collection(colOf(to, 'companies')).count().get()).data().count;

  // 옮길 것: 업체 + 그 업체의 할일·주문·클레임
  const moves = [{ from: src, to: db.doc(`${colOf(to, 'companies')}/${companyId}`), data: { ...snap.data(), order: destCount } }];
  const counts = {};
  for (const name of ['tasks', 'orders', 'claims']) {
    const docs = (await db.collection(colOf(from, name)).where('companyId', '==', companyId).get()).docs;
    counts[name] = docs.length;
    for (const d of docs) moves.push({ from: d.ref, to: db.doc(`${colOf(to, name)}/${d.id}`), data: d.data() });
  }
  for (let i = 0; i < moves.length; i += 200) {
    const batch = db.batch();
    for (const m of moves.slice(i, i + 200)) {
      batch.set(m.to, m.data);
      batch.delete(m.from);
    }
    await batch.commit();
  }
  logger.info('company moved', { companyId, from, to, by: email, ...counts });
  return { ok: true, name: snap.get('name'), ...counts };
});

// ------------------------------------------------------------------
// 구글 캘린더 (iCal 비공개 주소). 주소는 secrets/calendars 에만 — 사이트에서는 일정만 받음
//  - calendarEvents : 기간 안 일정 (대시보드 사용자 모두)
//  - calendarConfig / saveCalendars : 달력 목록 보기·저장 (관리자, 주소는 가려서 보여줌)
// ------------------------------------------------------------------
async function roleOf(req) {
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email) throw new HttpsError('unauthenticated', '로그인이 필요해요');
  return (await db.doc(`roles/${email}`).get()).get('level');
}
const calList = async () => ((await db.doc('secrets/calendars').get()).get('list') ?? []).filter((c) => c && c.url);

export const calendarEvents = onCall({ region: REGION }, async (req) => {
  const role = await roleOf(req);
  if (!['admin', 'member', 'trade', 'lead', 'director', 'auditor'].includes(role)) throw new HttpsError('permission-denied', '대시보드 사용자만 볼 수 있어요');
  const from = new Date(req.data?.from);
  const to = new Date(req.data?.to);
  if (Number.isNaN(+from) || Number.isNaN(+to) || to <= from || to - from > 70 * 86400000) throw new HttpsError('invalid-argument', '기간을 확인해 주세요');
  const shared = await calList();
  // 내 달력: userCalendars/{내 이메일} (본인만 읽고 쓰는 문서)
  const email = req.auth.token.email.toLowerCase();
  const mine = ((await db.doc(`userCalendars/${email}`).get()).get('list') ?? [])
    .filter((c) => c && typeof c.url === 'string' && /^https:\/\//.test(c.url.replace(/^webcal:/, 'https:')))
    .slice(0, 10)
    .map((c, i) => ({ id: `u_${c.id ?? i}`, name: String(c.name || '내 달력'), color: c.color || '#7a4bb0', url: c.url.replace(/^webcal:/, 'https:'), mine: true }));
  const list = [...shared, ...mine];
  const { events, errors } = await loadCalendars(list, from, to);
  return { calendars: list.map(({ id, name, color, mine: m }) => ({ id, name, color, mine: !!m })), events, errors };
});

export const calendarConfig = onCall({ region: REGION }, async (req) => {
  if (!['admin', 'auditor'].includes(await roleOf(req))) throw new HttpsError('permission-denied', '관리자만 볼 수 있어요');
  return { list: (await calList()).map(({ id, name, color, url }) => ({ id, name, color, masked: `${url.slice(0, 48)}…` })) };
});

export const saveCalendars = onCall({ region: REGION }, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만 바꿀 수 있어요');
  const old = await calList();
  const input = Array.isArray(req.data?.list) ? req.data.list.slice(0, 10) : [];
  const list = [];
  for (const c of input) {
    const id = String(c.id || Math.random().toString(36).slice(2, 10));
    const url = c.url ? String(c.url).trim().replace(/^webcal:/, 'https:') : old.find((o) => o.id === id)?.url;
    if (!url || !/^https:\/\//.test(url)) throw new HttpsError('invalid-argument', `'${c.name}' 주소를 확인해 주세요 (https:// 로 시작하는 iCal 주소)`);
    list.push({ id, name: String(c.name || '달력').slice(0, 30), color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '#8c2f3c', url });
  }
  await db.doc('secrets/calendars').set({ list });
  return { ok: true, count: list.length };
});

// ------------------------------------------------------------------
// 나라별 공휴일·기념일 (음력 포함, 구글 공휴일 달력) — 홈 세계 시계용
// 나라·해마다 holidayCache/{코드}_{해} 에 7일 보관 (사이트에서는 이 함수로만 받음)
// ------------------------------------------------------------------
export const worldHolidays = onCall({ region: REGION }, async (req) => {
  const role = await roleOf(req);
  if (!['admin', 'member', 'trade', 'lead', 'director', 'auditor'].includes(role)) throw new HttpsError('permission-denied', '대시보드 사용자만');
  const year = Number(req.data?.year);
  const codes = (Array.isArray(req.data?.codes) ? req.data.codes : []).map((c) => String(c).toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)).slice(0, 15);
  if (!Number.isInteger(year) || year < 2025 || year > 2100) throw new HttpsError('invalid-argument', '해를 확인해 주세요');
  const out = {};
  for (const cc of [...new Set(codes)]) {
    const ref = db.doc(`holidayCache/${cc}_${year}`);
    const hit = await ref.get();
    if (hit.exists && Date.now() - Date.parse(hit.get('at')) < 7 * 86400000) {
      out[cc] = hit.get('days') ?? null;
      continue;
    }
    try {
      const days = await countryHolidays(cc, year);
      await ref.set({ at: new Date().toISOString(), days: days ?? null });
      out[cc] = days;
    } catch (e) {
      logger.warn('holiday fetch failed', cc, e.message);
      out[cc] = hit.exists ? hit.get('days') ?? null : null;
    }
  }
  return out;
});

// ------------------------------------------------------------------
// 판매 데이터 (POS 계산 건 → 지점·일자별 합계) — 홈 맨 아래 '업체별 판매 데이터'
// 매주 월요일 아침 7시(서울) 지난 달 + 이번 달을 다시 계산 (salesBackfill). 주소·칸 이름은 secrets/sales
// ------------------------------------------------------------------
import { detectFields, fetchSales, isAbbr, lastDays, monthDays, syncSalesDates, aggregate, breakdown } from './sales.js';
import { syncFx } from './fx.js';

// 기본값: getExportSalesData.asp?STORE_CODE=8254&DATE_FROM=2026.10.01&DATE_TO=2026.10.10
const SALES_DEFAULTS = { dateParam: 'DATE_FROM', endParam: 'DATE_TO', storeParam: 'STORE_CODE', dateFormat: 'dot' };
const salesCfg = async () => {
  const d = (await db.doc('secrets/sales').get()).data() ?? {};
  const out = { ...SALES_DEFAULTS, fields: {} };
  for (const [k, v] of Object.entries(d)) if (v !== undefined && v !== null) out[k] = v;
  return out;
};
/** 매장코드 → { STORE_ID: 지점 약자(BRANCH_NAME) } (storeBranches 에 7일 보관) */
async function branchesFor(code) {
  const ref = db.doc(`storeBranches/${code}`);
  const hit = await ref.get();
  if (hit.exists && Object.keys(hit.get('branches') ?? {}).length && hit.get('nicks') && hit.get('currencies') && hit.get('leads') && hit.get('policies') && hit.get('regions') && hit.get('nations') && Date.now() - Date.parse(hit.get('at')) < 7 * 86400000) return hit.get('branches');
  const forms = {};
  const nicks = {};
  const currencies = {};
  const leads = {};
  const policies = {};
  const regions = {};
  const nations = {};
  const branches = await branchesOf(code, await apiKey(), { forms, nicks, currencies, leads, policies, regions, nations });
  await ref.set({ code, branches, forms, nicks, currencies, leads, policies, regions, nations, at: new Date().toISOString() });
  return branches;
}
// 설정 › 매장 평수에서 직접 넣은 지점 약자 (STORE_ID → 약자) — 자동으로 불러온 이름보다 먼저
let abbrOverrides = {};
async function allStoreCodes() {
  const codes = new Set();
  abbrOverrides = {};
  {
    for (const d of await allCompanyDocs()) {
      if (!d.get('salesOn')) continue; // 설정에서 '판매데이터 수집 중' 켠 업체만
      for (const c of d.get('storeCodes') ?? []) codes.add(String(c).trim());
      for (const [sid, a] of Object.entries(d.get('storeAbbr') ?? {})) if (a) abbrOverrides[sid] = String(a).trim();
    }
  }
  return codes;
}
/** 지점 목록 + 직접 넣은 약자 */
async function branchesWithAbbr(code) {
  const base = await branchesFor(code).catch(() => ({}));
  const out = { ...base };
  for (const [sid, a] of Object.entries(abbrOverrides)) if (sid.startsWith(code)) out[sid] = a;
  return out;
}
async function runSales({ days = 3, month, only, stores, from, to } = {}) {
  const cfg = await salesCfg();
  if (!cfg.url) return { skipped: '판매 데이터 API 주소가 아직 없어요' };
  const key = await apiKey();
  let codes = await allStoreCodes();
  // 업체 하나만 (그 업체 매장코드만) — API 를 덜 부르려고
  if (only?.length) codes = new Set([...codes].filter((c) => only.includes(c)));
  if (!codes.size) return { skipped: "'판매데이터 수집 중'을 켠 업체(매장코드 있는)가 없어요" };
  const today = lastDays(1)[0];
  // 기간: 직접 (from~to) / 한 달 / 최근 n일
  let dates = month ? monthDays(month, today) : lastDays(days);
  if (from && to) {
    dates = [];
    for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`) && dates.length < 93; d.setUTCDate(d.getUTCDate() + 1)) dates.push(d.toISOString().slice(0, 10));
    dates = dates.filter((d) => d <= today);
  }
  const r = await syncSalesDates(db, cfg, key, dates, [...codes], { branchesFor: branchesWithAbbr, onlyStores: stores?.length ? new Set(stores) : undefined });
  // 로열티 환율 (ECOS): 그 달 + 앞 달 (월초 주말은 앞 달 마지막 영업일 환율을 씀)
  const fxMonth = month ?? today.slice(0, 7);
  const fx = await runFx([prevMonth(fxMonth), fxMonth]).catch((e) => ({ errors: [e.message] }));
  const result = { ...r, errors: [...(r.errors ?? []), ...(fx.errors ?? [])].slice(0, 10), fxSaved: fx.saved ?? 0, month: month ?? null, at: new Date().toISOString() };
  await db.doc('salesStatus/last').set(result);
  logger.info('sales sync', result);
  return result;
}

// ---- ECOS 환율 (로열티: 판매일 환율로 원화·달러 환산) ----
const prevMonth = (m) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
async function ecosKey() {
  const k = (await db.doc('secrets/ecos').get()).get('apiKey');
  return k ? String(k).trim() : '';
}
async function fxCurrencies() {
  // 주문 외화(ERP 통화)가 업체 설정과 달라도 바꿀 수 있게 자주 쓰는 통화는 늘
  const set = new Set(['USD', 'EUR', 'JPY', 'GBP', 'CNY']);
  {
    for (const d of await allCompanyDocs()) {
      if ((d.get('royalty') || d.get('salesOn')) && d.get('salesCurrency')) set.add(String(d.get('salesCurrency')));
      // 수출 통화가 USD 가 아닌 업체 (주문 외화 → USD 로 바꿔 보여줄 때)
      if (d.get('exportCurrency') && d.get('exportCurrency') !== 'KRW') set.add(String(d.get('exportCurrency')));
      // 수출 통화가 바뀐 업체: 예전 통화 환율도 (바뀐 달 전 주문)
      for (const p of d.get('exportCurrencyPrev') ?? []) if (p?.cur && p.cur !== 'KRW') set.add(String(p.cur));
    }
  }
  // 전도금 금액 통화 (영수증 날짜 환율로 원화 환산)
  {
    const pc = (await db.doc('pcCfg/main').get()).get('currencies');
    for (const c of Array.isArray(pc) ? pc : ['USD', 'JPY']) if (c && c !== 'KRW') set.add(String(c));
    // 출장신청서 금액 통화
    const tc = (await db.doc('tripCfg/main').get()).get('currencies');
    for (const c of Array.isArray(tc) ? tc : ['USD', 'JPY']) if (c && c !== 'KRW') set.add(String(c));
  }
  return [...set];
}
/** 로열티 판매 통화 (대미달러환율 731Y002 로 달러 환산) */
async function royaltyCurrencies() {
  const set = new Set();
  {
    for (const d of await allCompanyDocs()) {
      if (d.get('royalty') && d.get('salesCurrency')) set.add(String(d.get('salesCurrency')));
    }
  }
  return [...set];
}
async function runFx(months) {
  const key = await ecosKey();
  if (!key) return { saved: 0, errors: ['ECOS 인증키가 아직 없어요 (설정 > 판매 데이터 API)'] };
  return syncFx(db, key, await fxCurrencies(), months, fetch, await royaltyCurrencies());
}
// 환율은 따로 매일 (예전엔 판매 데이터 채울 때 월 · 수 · 금 아침 7시에만 → 그날 환율이 아직 없어서 며칠씩 늦음)
//  하루 한 번 아침 10시 (그날 매매기준율이 ECOS 에 올라온 뒤) · 이번 달 + 지난 달
export const fxDaily = onScheduleM('fxDaily', { schedule: '0 10 * * *', region: REGION, timeZone: 'Asia/Seoul', timeoutSeconds: 300 }, async () => {
  const month = lastDays(1)[0].slice(0, 7);
  const r = await runFx([prevMonth(month), month]).catch((e) => ({ errors: [e.message] }));
  logger.info('fx daily', r);
});
export const syncFxNow = onCall({ region: REGION, timeoutSeconds: 300 }, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만 할 수 있어요');
  const month = typeof req.data?.month === 'string' && /^\d{4}-\d{2}$/.test(req.data.month) ? req.data.month : lastDays(1)[0].slice(0, 7);
  if (req.data?.year) {
    // 올해 1월 ~ 이번 달 (+ 작년 12월: 1월 초 주말용)
    const months = [prevMonth(`${month.slice(0, 4)}-01`)];
    for (let m = `${month.slice(0, 4)}-01`; m <= month; m = (() => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`; })()) months.push(m);
    return runFx(months);
  }
  return runFx([prevMonth(month), month]);
});

// (자동 가져오기는 아래 salesBackfill: 월 · 수 · 금 + 매달 1일 7시)

// 관리자: 지금 가져오기 (최근 n일 또는 한 달 통째로 — 지난 달 채우기)
export const syncSalesNow = onCall({ region: REGION, timeoutSeconds: 540 }, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만 할 수 있어요');
  const month = typeof req.data?.month === 'string' && /^\d{4}-\d{2}$/.test(req.data.month) ? req.data.month : undefined;
  const days = Math.min(Math.max(Number(req.data?.days) || 3, 1), 31);
  const only = Array.isArray(req.data?.codes) ? req.data.codes.map((c) => String(c).trim()).filter((c) => /^\d{4}$/.test(c)).slice(0, 20) : undefined;
  try {
    const stores = Array.isArray(req.data?.branches) ? req.data.branches.map((x) => String(x).trim()).filter((x) => /^\d{5,8}$/.test(x)).slice(0, 50) : undefined;
    const isoOk = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
    if (isoOk(req.data?.from) && isoOk(req.data?.to) && req.data.from <= req.data.to) return await runSales({ from: req.data.from, to: req.data.to, only, stores });
    return await runSales(month ? { month, only, stores } : { days, only, stores });
  } catch (e) {
    throw new HttpsError('internal', e.message);
  }
});

// 관리자: API 응답 원본 보기 (저장 안 함) — 칸 이름 확인용
export const inspectSalesApi = onCall({ region: REGION }, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만 볼 수 있어요');
  const date = typeof req.data?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.data.date) ? req.data.date : lastDays(2)[1];
  const cfg = await salesCfg();
  try {
    // 확인용: 고른 매장코드·지점·기간 (없으면 판매데이터 켠 첫 업체 · 최근 7일)
    await allStoreCodes();
    const code = /^\d{4}$/.test(String(req.data?.code ?? '')) ? String(req.data.code) : [...(await allStoreCodes())][0];
    const branches = code ? await branchesWithAbbr(code) : {};
    const abbrToId = {};
    for (const [sid, a] of Object.entries(branches)) if (a) abbrToId[String(a).toUpperCase()] = sid;
    const isoOk = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
    const to = isoOk(req.data?.to) ? req.data.to : date;
    const from = isoOk(req.data?.from) ? req.data.from : cfg.endParam ? lastDays(8)[7] : date;
    const pickSid = /^\d{5,8}$/.test(String(req.data?.sid ?? '')) ? String(req.data.sid) : Object.entries(branches).find(([, a]) => isAbbr(a))?.[0];
    const abbr = pickSid ? branches[pickSid] : undefined;
    const bp = cfg.branchParam || 'BRANCH_ABBR';
    // 매장코드 4자리 + 지점 약자 (API 가 둘 다 꼭 받음)
    const tries = [];
    if (code && abbr) tries.push({ [cfg.storeParam]: code, [bp]: abbr });
    const key = await apiKey();
    const attempts = [];
    let res = null;
    let extra = {};
    let first = pickSid ? [abbr, pickSid] : undefined;
    for (const t of tries) {
      const q = Object.entries(t).map(([k, v]) => `${k}=${v}`).join('&');
      try {
        const r = await fetchSales(cfg, key, from, to, fetch, t);
        attempts.push(`${q} → ${r.rows.length}줄`);
        if (r.rows.length && !res) {
          res = r;
          extra = t;
          if (!t[bp] && t[cfg.storeParam] === code) first = undefined;
        }
      } catch (e) {
        attempts.push(`${q} → ${e.message.slice(0, 160)}`);
      }
      if (res) break;
    }
    if (!res) res = { rows: [], body: null };
    const { rows, body } = res;
    const fields = detectFields(rows, cfg.fields ?? {});
    const sums = aggregate(rows, fields, from === to ? to : undefined, first?.[1], { abbrToId, code, onlyAbbr: extra[bp] }).sort((a, b) => b.amount - a.amount).slice(0, 15);
    const u = new URL(cfg.url);
    return { api: `${u.host}${u.pathname}`, attempts, date: from === to ? to : `${from} ~ ${to}`, called: Object.entries(extra).map(([k, v]) => `${k}=${v}`).join('&'), total: rows.length, keys: Object.keys(rows[0] ?? {}), sample: rows.slice(0, 5), fields, sums, split: breakdown(rows, fields), top: rows.length ? undefined : JSON.stringify(body).slice(0, 500) };
  } catch (e) {
    throw new HttpsError('internal', e.message);
  }
});

export const salesConfig = onCall({ region: REGION }, async (req) => {
  if (!['admin', 'auditor'].includes(await roleOf(req))) throw new HttpsError('permission-denied', '관리자만 볼 수 있어요');
  const c = await salesCfg();
  return { hasEcos: !!(await ecosKey()), hasUrl: !!c.url, masked: c.url ? `${c.url.slice(0, 40)}…` : '', dateParam: c.dateParam, endParam: c.endParam, storeParam: c.storeParam, dateFormat: c.dateFormat, fields: c.fields ?? {} };
});

export const saveSalesConfig = onCall({ region: REGION }, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만 바꿀 수 있어요');
  const d = req.data ?? {};
  const old = await salesCfg();
  const url = d.url ? String(d.url).trim() : old.url;
  if (url && !/^https?:\/\//.test(url)) throw new HttpsError('invalid-argument', 'http(s):// 로 시작하는 주소를 넣어 주세요');
  const name = (v) => String(v ?? '').trim().replace(/[^\w가-힣]/g, '').slice(0, 40);
  const fields = Object.fromEntries(['date', 'amount', 'store', 'storeCode', 'name'].map((k) => [k, name(d.fields?.[k])]).filter(([, v]) => v));
  if (d.ecosKey) await db.doc('secrets/ecos').set({ apiKey: String(d.ecosKey).trim() });
  await db.doc('secrets/sales').set({
    url: url ?? '',
    dateParam: name(d.dateParam) || 'DATE_FROM',
    endParam: name(d.endParam),
    storeParam: name(d.storeParam),
    dateFormat: ['dot', 'dash', 'compact'].includes(d.dateFormat) ? d.dateFormat : 'dot',
    fields,
  });
  return { ok: true };
});

// ------------------------------------------------------------------
// 지점 목록·이름 (설정 > 매장 평수): 매장코드 4자리로 시작하는 지점을 ERP 거래처 정보에서
// storeBranches/{코드} 에 7일 보관 (사이트는 읽기만)
// ------------------------------------------------------------------
import { branchesOf } from './branches.js';

export const storeBranches = onCall({ region: REGION, timeoutSeconds: 300 }, async (req) => {
  const role = await roleOf(req);
  if (!['admin', 'member', 'lead', 'director', 'trade'].includes(role)) throw new HttpsError('permission-denied', '대시보드 사용자만');
  const codes = (Array.isArray(req.data?.codes) ? req.data.codes : []).map((c) => String(c).trim()).filter((c) => /^\d{4}$/.test(c)).slice(0, 30);
  const refresh = !!req.data?.refresh;
  const key = await apiKey();
  const out = {};
  for (const code of [...new Set(codes)]) {
    const ref = db.doc(`storeBranches/${code}`);
    const hit = await ref.get();
    // forms(수출 형태) · nicks(업체 약자 STORE_NICK_NAME) · currencies(수출 통화 CURRENCY) · leads(LEAD_TIME_DAYS) · policies(OUT_RATE_POLICY)가 없는 예전 보관본은 한 번 다시 불러옴
    if (!refresh && hit.exists && hit.get('forms') && hit.get('nicks') && hit.get('currencies') && hit.get('leads') && hit.get('policies') && hit.get('regions') && hit.get('nations') && Date.now() - Date.parse(hit.get('at')) < 7 * 86400000) {
      out[code] = hit.get('branches') ?? {};
      continue;
    }
    const forms = {};
    const nicks = {};
    const currencies = {};
    const leads = {};
    const policies = {};
    const regions = {};
    const nations = {};
    const branches = await branchesOf(code, key, { forms, nicks, currencies, leads, policies, regions, nations });
    await ref.set({ code, branches, forms, nicks, currencies, leads, policies, regions, nations, at: new Date().toISOString() });
    out[code] = branches;
  }
  return out;
});
// 🏬 매장 설정 지점 정보 (지점 · 약자 · 수출 형태 · 통화 · 출고율 정책 …) 매달 1일 · 15일 새벽에 자동으로 다시 불러오기
export const storeBranchesAuto = onScheduleM('storeBranchesAuto', { region: REGION, schedule: '40 5 1,15 * *', timeZone: 'Asia/Seoul', timeoutSeconds: 540 }, async () => {
  const key = await apiKey();
  let n = 0;
  for (const code of [...(await everyStoreCode())].filter((c) => /^\d{4}$/.test(c))) {
    try {
      const forms = {};
      const nicks = {};
      const currencies = {};
      const leads = {};
      const policies = {};
      const regions = {};
      const nations = {};
      const branches = await branchesOf(code, key, { forms, nicks, currencies, leads, policies, regions, nations });
      await db.doc(`storeBranches/${code}`).set({ code, branches, forms, nicks, currencies, leads, policies, regions, nations, at: new Date().toISOString() });
      n++;
    } catch (e) {
      logger.warn('storeBranchesAuto', code, e.message);
    }
  }
  logger.info('storeBranchesAuto', n);
});

// ------------------------------------------------------------------
// 수출매출 지난 데이터 한 번 채우기 (2026-01-01 ~ 시작한 날): ERP 에서 직접 → exportMonthly
// 새벽 4시부터 (4:00~5:50) 10분마다 이어서 하고, 다 채우면 그 뒤로는 아무것도 안 함 (앞으로는 주문 관리 데이터로)
// ------------------------------------------------------------------
import { runExportSync } from './exportData.js';

async function everyStoreCode() {
  const codes = new Set();
  for (const space of await allSpaces()) {
    for (const d of (await db.collection(colOf(space, 'companies')).get()).docs) for (const c of d.get('storeCodes') ?? []) codes.add(String(c).trim());
  }
  return codes;
}
async function runBackfill() {
  const r = await runExportSync(db, await apiKey(), await everyStoreCode(), { from: '2026-01-01' });
  logger.info('export backfill', r);
  return r;
}
export const exportBackfill = onScheduleM('exportBackfill', { schedule: '*/10 4-5 * * *', region: REGION, timeZone: 'Asia/Seoul', timeoutSeconds: 540, memory: '512MiB' }, async () => {
  await runBackfill();
});
export const exportBackfillNow = onCall({ region: REGION, timeoutSeconds: 540, memory: '512MiB' }, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만 할 수 있어요');
  try {
    return await runBackfill();
  } catch (e) {
    throw new HttpsError('internal', e.message);
  }
});

// ------------------------------------------------------------------
// 판매 데이터 지난 달 한 번 채우기 (2026-01 ~ 이번 달): 첫 월요일 7시부터 10분마다 한 달씩 이어서, 다 채우면 멈춤
// 어디까지 했는지: salesBackfill/state { next: 'YYYY-MM', done }
// ------------------------------------------------------------------
// ver: 가져오는 방식이 바뀌면 올림 → 1월부터 한 번 다시 채움 (2: 한 달 통째로 부르면 큰 매장이 잘려서 7일씩으로)
const SALES_BACKFILL_VER = 3; // 3: 기간으로 부르면 날짜가 빠져서 하루씩
async function runSalesBackfill({ from = '2026-01', budgetMs = 450000 } = {}) {
  const ref = db.doc('salesBackfill/state');
  let st = (await ref.get()).data() ?? {};
  if (st.ver !== SALES_BACKFILL_VER) st = {}; // 새 방식으로 처음부터
  if (st.from === from && st.done) return { skipped: '이미 다 채웠어요', ...st };
  const until = Date.now() + budgetMs;
  const thisMonth = lastDays(1)[0].slice(0, 7);
  const end = st.from === from && st.end ? st.end : thisMonth;
  let next = st.from === from && st.next ? st.next : from;
  const results = [];
  while (next <= end && Date.now() < until) {
    const r = await runSales({ month: next });
    results.push({ month: next, rows: r.rows ?? 0, errors: (r.errors ?? []).length, skipped: r.skipped });
    if (r.skipped) break; // 주소·업체 설정이 없으면 다음에
    const [y, m] = next.split('-').map(Number);
    next = `${m === 12 ? y + 1 : y}-${String((m % 12) + 1).padStart(2, '0')}`;
  }
  const state = { ver: SALES_BACKFILL_VER, from, end, next, done: next > end, at: new Date().toISOString(), last: results };
  await ref.set(state);
  logger.info('sales backfill', state);
  return state;
}
// 월 · 수 · 금 + 매달 1일 아침 7시 (7:00~7:50 10분마다 이어서) — cron 은 날짜 · 요일을 같이 쓰면 '둘 중 하나' 라서 1일이 무슨 요일이든 돔
//  처음 한 번은 2026년 1월부터 이번 달까지 → 그 뒤로는 매번 '지난 달 + 이번 달' 만 다시 (한 달 치를 한꺼번에 올리는 매장도 잡히게 · 1일엔 지난달 마감분까지)
export const salesBackfill = onScheduleM('salesBackfill', { schedule: '*/10 7 1 * 1,3,5', region: REGION, timeZone: 'Asia/Seoul', timeoutSeconds: 540, memory: '512MiB' }, async () => {
  const ref = db.doc('salesBackfill/state');
  const st = (await ref.get()).data() ?? {};
  if (!st.done || st.ver !== SALES_BACKFILL_VER) {
    await runSalesBackfill();
    return;
  }
  const today = lastDays(1)[0];
  const thisMonth = today.slice(0, 7);
  const months = [prevMonth(thisMonth), thisMonth];
  // 이번 주 몇 번째 달까지 했는지 (10분마다 이어서)
  let idx = st.weeklyDate === today ? st.weeklyIdx ?? 0 : 0;
  const until = Date.now() + 450000;
  const results = [];
  while (idx < months.length && Date.now() < until) {
    const r = await runSales({ month: months[idx] });
    results.push({ month: months[idx], rows: r.rows ?? 0, errors: (r.errors ?? []).length, skipped: r.skipped ?? null });
    idx++;
  }
  await ref.set({ weeklyDate: today, weeklyIdx: idx, lastWeekly: { at: new Date().toISOString(), results } }, { merge: true });
});
export const salesBackfillNow = onCall({ region: REGION, timeoutSeconds: 540, memory: '512MiB' }, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만 할 수 있어요');
  try {
    return await runSalesBackfill();
  } catch (e) {
    throw new HttpsError('internal', e.message);
  }
});

// ------------------------------------------------------------------
// 지난 수출 주문 (ERP 채우기 결과 exportOrders) → 각 조 주문 관리에 넣기 (관리자 버튼)
// 이미 같은 EXP_NO 주문이 있으면 건너뜀. 전부 출고승인 난 건은 '완료'로, 아니면 진행중으로
// 다 끝난 건은 erpArchive 표시 → 금액 자동 갱신이 다시 안 부름 (API 를 덜 부르려고)
// ------------------------------------------------------------------
export const importExportOrders = onCall({ region: REGION, timeoutSeconds: 300, memory: '512MiB' }, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만 할 수 있어요');
  // 특정 업체만: { team, companyId } → 그 업체 매장코드의 주문만 · 없으면 모든 업체
  const onlyTeam = req.data?.team ? String(req.data.team) : '';
  const onlyCo = req.data?.companyId ? String(req.data.companyId) : '';
  if (onlyCo && !TEAMS.includes(onlyTeam)) throw new HttpsError('invalid-argument', '조를 같이 보내 주세요');
  const batchAt = new Date().toISOString(); // 이번에 넣은 것 표시 (되돌리기용)
  const all = (await db.collection('exportOrders').get()).docs.map((d) => d.data());
  const iso = (v) => (v ? String(v).replaceAll('.', '-').slice(0, 10) : undefined);
  const r2 = (n) => Math.round(n * 100) / 100;
  let created = 0;
  let skipped = 0;
  const perTeam = {};
  for (const team of TEAMS) {
    if (onlyCo && team !== onlyTeam) continue;
    const cos = (await db.collection(colOf(team, 'companies')).get()).docs.filter((d) => !onlyCo || d.id === onlyCo);
    const byCode = new Map();
    for (const d of cos) for (const c of d.get('storeCodes') ?? []) byCode.set(String(c).trim(), d.id);
    if (!byCode.size) continue;
    const ordersCol = db.collection(colOf(team, 'orders'));
    const existing = (await ordersCol.get()).docs.map((d) => d.data());
    const have = new Set(existing.map((d) => String(d.expNo ?? '')).filter(Boolean));
    // 같은 매장코드 + 같은 주문일 = 같은 주문 (주문번호 없이 사람이 만든 주문도 같은 걸로 봄)
    const sameDay = new Set(existing.filter((d) => d.storeCode && d.orderDate).map((d) => `${String(d.storeCode).trim()}|${iso(d.orderDate)}`));
    let batch = db.batch();
    let n = 0;
    for (const o of all) {
      const companyId = byCode.get(o.code);
      if (!companyId) continue;
      if (have.has(o.expNo) || sameDay.has(`${String(o.storeId ?? '').trim()}|${iso(o.orderDate)}`)) {
        skipped++;
        continue;
      }
      const rows = o.outRows ?? [];
      const ok = rows.filter((x) => x.status === '출고승인');
      const done = rows.length > 0 && ok.length === rows.length;
      const id = `erp${o.expNo}`;
      const order = {
        id,
        companyId,
        name: `ERP ${o.expNo}`,
        realOrder: true,
        erp: true,
        inbound: done,
        invoice: done,
        shipped: done,
        storeCode: o.storeId,
        orderDate: iso(o.orderDate),
        expNo: o.expNo,
        amountKRW: Math.round(ok.length ? ok.reduce((a, x) => a + (x.k ?? 0), 0) : o.planK ?? 0),
        amountForeign: r2(ok.length ? ok.reduce((a, x) => a + (x.f ?? 0), 0) : o.planF ?? 0),
        planKRW: Math.round(o.planK ?? 0),
        planForeign: r2(o.planF ?? 0),
        amountSource: ok.length ? 'api-outbound' : 'api-order',
        outStatus: done ? 'approved' : ok.length ? 'partial' : 'pending',
        outDate: ok.map((x) => iso(x.date)).filter(Boolean).sort().pop(),
        outRows: rows.map((x) => ({ date: x.date ?? null, status: x.status ?? '', k: x.k ?? null, f: x.f ?? null })),
        autoImported: true,
        importBatch: batchAt,
        erpArchive: done || undefined,
        apiSyncedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      };
      for (const k of Object.keys(order)) if (order[k] === undefined) delete order[k];
      batch.set(ordersCol.doc(id), order);
      have.add(o.expNo);
      sameDay.add(`${String(o.storeId ?? '').trim()}|${iso(o.orderDate)}`);
      n++;
      created++;
      perTeam[team] = (perTeam[team] ?? 0) + 1;
      if (n >= 400) {
        await batch.commit();
        batch = db.batch();
        n = 0;
      }
    }
    if (n) await batch.commit();
  }
  await db.doc('exportSync/state').set({ lastImport: { at: batchAt, created, perTeam, team: onlyTeam || null, companyId: onlyCo || null } }, { merge: true });
  return { created, skipped, perTeam, total: all.length };
});

// 🔗 겹친 주문 합치기 (관리자): ERP 에서 끌고 온 주문(이름 'ERP 번호' 그대로)과 사람이 쓴 주문이
//   같은 매장코드 + 같은 주문일이면 같은 주문 → 사람이 쓴 주문에 주문번호를 옮기고, 끌고 온 쪽은 지움
//   사람이 쓴 주문에 다른 주문번호가 이미 있으면 다른 주문이라 안 건드림 · { go?: true } 없으면 미리보기
export const mergeDupOrders = onCall({ region: REGION, timeoutSeconds: 300, memory: '512MiB' }, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만 할 수 있어요');
  const go = req.data?.go === true;
  const iso = (v) => (v ? String(v).replaceAll('.', '-').slice(0, 10) : '');
  const pairs = [];
  for (const team of TEAMS) {
    const col = db.collection(colOf(team, 'orders'));
    const docs = (await col.get()).docs;
    const keyOf = (d) => (d.get('storeCode') && d.get('orderDate') ? `${String(d.get('storeCode')).trim()}|${iso(d.get('orderDate'))}` : '');
    const isAuto = (d) => d.get('autoImported') === true && /^ERP \d+$/.test(String(d.get('name') ?? '')) && !!d.get('expNo');
    const manual = new Map();
    for (const d of docs) if (!isAuto(d) && keyOf(d)) (manual.get(keyOf(d)) ?? manual.set(keyOf(d), []).get(keyOf(d))).push(d);
    for (const a of docs) {
      if (!isAuto(a) || !keyOf(a)) continue;
      const exp = String(a.get('expNo'));
      const cands = (manual.get(keyOf(a)) ?? []).filter((m) => !m.get('expNo') || String(m.get('expNo')) === exp);
      if (cands.length !== 1) continue; // 짝이 없거나 여러 개면 헷갈려서 안 건드림
      const m = cands[0];
      pairs.push({ team, keep: m.id, keepName: m.get('name') ?? '', drop: a.id, expNo: exp, storeCode: String(a.get('storeCode')), orderDate: iso(a.get('orderDate')) });
      if (go) {
        const up = {};
        if (!m.get('expNo')) up.expNo = exp;
        for (const k of ['outRows', 'outStatus', 'outDate', 'planKRW', 'planForeign']) if (m.get(k) === undefined && a.get(k) !== undefined) up[k] = a.get(k);
        // 금액이 비었거나 ERP 금액과 같으면 → ERP 금액으로 (그 뒤로도 자동 갱신) · 사람이 다른 금액을 쓴 건 그대로
        const sameAmt = m.get('amountKRW') === undefined || Math.round(m.get('amountKRW')) === Math.round(a.get('amountKRW') ?? NaN);
        if (sameAmt && String(a.get('amountSource') ?? '').startsWith('api')) {
          for (const k of ['amountKRW', 'amountForeign', 'amountSource', 'outRows', 'outStatus', 'outDate', 'planKRW', 'planForeign', 'apiSyncedAt']) if (a.get(k) !== undefined) up[k] = a.get(k);
        }
        if (Object.keys(up).length) await m.ref.update(up);
        await a.ref.delete();
      }
    }
  }
  return { count: pairs.length, pairs: pairs.slice(0, 200), done: go };
});

// ↩ 지난 주문 넣기 되돌리기 (관리자): '주문 관리에 넣기' 로 만들어진 주문(아이디 erp + 주문번호)만, 그날(서울) 만든 것
//   { date: 'YYYY-MM-DD', team?, companyId?, go?: true } — go 없으면 미리보기(몇 건 · 업체별)만
export const undoExportImport = onCall({ region: REGION, timeoutSeconds: 300, memory: '512MiB' }, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만 할 수 있어요');
  const date = String(req.data?.date ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpsError('invalid-argument', '날짜를 넣어 주세요');
  const onlyTeam = req.data?.team ? String(req.data.team) : '';
  const onlyCo = req.data?.companyId ? String(req.data.companyId) : '';
  const go = req.data?.go === true;
  const seoulDay = (iso) => new Date(Date.parse(iso) + 9 * 3600000).toISOString().slice(0, 10);
  const groups = {};
  let n = 0;
  for (const team of TEAMS) {
    if (onlyTeam && team !== onlyTeam) continue;
    const names = Object.fromEntries((await db.collection(colOf(team, 'companies')).get()).docs.map((d) => [d.id, d.get('name') ?? d.id]));
    const snap = await db.collection(colOf(team, 'orders')).where('autoImported', '==', true).get();
    const hit = snap.docs.filter((d) => /^erp\d+$/.test(d.id) && (!onlyCo || d.get('companyId') === onlyCo) && seoulDay(String(d.get('importBatch') ?? d.get('createdAt') ?? '1970-01-01T00:00:00Z')) === date);
    for (const d of hit) {
      const k = `${team}조 ${names[d.get('companyId')] ?? '(업체 없음)'}`;
      groups[k] = (groups[k] ?? 0) + 1;
    }
    n += hit.length;
    if (go) for (let i = 0; i < hit.length; i += 400) {
      const b = db.batch();
      hit.slice(i, i + 400).forEach((d) => b.delete(d.ref));
      await b.commit();
    }
  }
  return { count: n, groups, deleted: go };
});

// 관리자 확인용: 주문번호(EXP_NO) 하나가 어디 있는지 — ERP 채우기 결과(exportOrders)에 있는지 · 각 조 주문 관리 어디에 있는지
//   없으면 그날 ERP 주문 목록을 바로 물어봐서 매장코드가 뭐로 오는지도 보여줌
export const findExpNo = onCall({ region: REGION, timeoutSeconds: 60 }, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만 할 수 있어요');
  const nos = String(req.data?.expNo ?? '').split(/[\s,]+/).map((x) => x.trim()).filter((x) => /^\d{6,14}$/.test(x)).slice(0, 10);
  if (!nos.length) throw new HttpsError('invalid-argument', '주문번호를 넣어 주세요');
  const st = (await db.doc('exportSync/state').get()).data() ?? {};
  const out = [];
  for (const no of nos) {
    const ex = (await db.doc(`exportOrders/${no}`).get()).data() ?? null;
    const where = [];
    for (const team of TEAMS) {
      const snap = await db.collection(colOf(team, 'orders')).where('expNo', '==', no).get();
      for (const d of snap.docs) {
        const cid = d.get('companyId');
        const co = cid ? (await db.doc(`${colOf(team, 'companies')}/${cid}`).get()).get('name') : '';
        where.push({ team, id: d.id, name: d.get('name') ?? '', company: co || '(업체 없음)', shipped: !!d.get('shipped') });
      }
    }
    out.push({
      expNo: no,
      exportOrder: ex ? { code: ex.code, storeId: ex.storeId, orderDate: ex.orderDate, outRows: (ex.outRows ?? []).length, checked: !!ex.checkedAt } : null,
      where,
    });
  }
  return { results: out, scanCodes: st.codes ?? null, pending: st.pending ?? null, cursor: st.cursor ?? null, end: st.end ?? null };
});

// ---------- 제품 정보 (팀 · 대/중분류): getproductinfo_bulk 하나로 (getSkuList · getproductinfo 개별은 안 씀 — IT실 안내) ----------
//   매일 아침 7시 skuMissingNightly 가 bulk 를 훑으며 번역 빈 목록 + skuInfo 를 같이 채움
const skuOpts = { region: REGION, timeoutSeconds: 540, memory: '512MiB' };
// 버튼 (관리자 · 번역 페이지 '제품 정보 받기'): bulk 불러오기를 지금 한 번
export const syncSkuNow = onCall(skuOpts, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만 할 수 있어요');
  try {
    const r = await loadMissing(db);
    return { count: r.info ?? 0, pages: 0, done: r.phase === 'inc' && !r.stopped, nextPage: null, stopped: r.busy ? '다른 불러오기가 도는 중이에요' : r.stopped ?? '', keys: [] };
  } catch (e) {
    throw new HttpsError('failed-precondition', e.message);
  }
});

// 번역: 수출 분류 · 영문명이 빈 제품 목록 (모두가 같이 봄) — ⬇ 없는거 불러오기 · 🔄 새로고침
import { loadMissing, recheckMissing, lookupInfo } from './skuMissing.js';
const dashRole = async (req) => {
  const role = await roleOf(req);
  if (!['admin', 'member', 'trade', 'lead', 'director'].includes(role)) throw new HttpsError('permission-denied', '대시보드 사용자만 할 수 있어요');
  return role;
};
export const skuMissingLoad = onCall({ ...skuOpts }, async (req) => {
  await dashRole(req);
  try {
    // mode: 'all' = 빈 제품 전체받기 (재고 · 수출 상관없이) · 'default' = 기본으로 · 없으면 지난번 그대로
    const mode = req.data?.mode === 'all' || req.data?.mode === 'default' ? req.data.mode : undefined;
    return await loadMissing(db, { mode, refresh: true }); // 누를 때마다 목록 전체를 ERP 지금 값으로 새로
  } catch (e) {
    throw new HttpsError('failed-precondition', e.message);
  }
});
// 매일 아침 7시 한 번 (IT실 안내). 7:15 · 7:30 · 7:45 는 처음 전부 훑기가 7시에 안 끝났을 때만 이어서 — 끝났으면 그날은 안 부름
// ⏸ 잠시 멈춤 (영어 번역 빈 제품 자동 불러오기) — 다시 켜려면 아래 SKU_NIGHTLY_ON 을 true 로
const SKU_NIGHTLY_ON = false;
export const skuMissingNightly = onScheduleM('skuMissingNightly', { ...skuOpts, schedule: '0,15,30,45 7 * * *', timeZone: 'Asia/Seoul' }, async () => {
  if (!SKU_NIGHTLY_ON) return;
  const meta = (await db.doc('skuMissing/_meta').get()).data() ?? {};
  const kstDay = (iso) => new Date(Date.parse(iso) + 9 * 3600000).toISOString().slice(0, 10);
  const today = kstDay(new Date().toISOString());
  if (meta.phase === 'inc' && meta.at && kstDay(meta.at) === today) return; // 오늘 밤 이미 확인함
  // 일주일에 한 번은 처음부터 전부 다시 훑기: ERP 에서 직접 채운 제품도 목록에서 빠지게
  //   (평소엔 새로 등록된 제품만 봐서, 예전부터 목록에 있던 제품이 ERP 에서 채워져도 모름) · 2,000개씩이라 몇십 번이면 끝
  if (meta.phase === 'inc' && (!meta.fullAt || Date.now() - Date.parse(meta.fullAt) > 7 * 86400000)) {
    await db.doc('skuMissing/_meta').set({ phase: 'full', page: 1, weeklyRescanAt: new Date().toISOString() }, { merge: true });
  }
  const r = await loadMissing(db).catch((e) => ({ error: e.message }));
  await db.doc('skuMissing/_meta').set({ nightAt: new Date().toISOString(), nightError: r.error ?? '' }, { merge: true });
  logger.info('sku missing nightly', r);
});
// 주문 이름을 매장명으로: 매장코드 → STORE_NAME (한 번 찾은 매장은 다시 안 물음)
import { kpopScan, lookupStoreNames, nextFreeCode } from './storeNames.js';
// 🔨 코드따기 › 새 코드 확인하기: 마지막 코드 +1 이 회사에 이미 있으면 없을 때까지 +1
export const codeNextFree = onCall({ region: REGION, timeoutSeconds: 120 }, async (req) => {
  await dashRole(req);
  try {
    return await nextFreeCode(db, req.data?.start, { count: req.data?.count });
  } catch (e) {
    throw new HttpsError('failed-precondition', e.message);
  }
});
// 🎵 코드따기 › KPOP 바코드 찾기: 엑셀 마지막 36 코드 뒤로 케이팝앨범만 (버튼 누를 때 · 엑셀 올린 직후)
export const codeKpopScan = onCall({ region: REGION, timeoutSeconds: 180 }, async (req) => {
  await dashRole(req);
  try {
    return await kpopScan(db);
  } catch (e) {
    throw new HttpsError('failed-precondition', e.message);
  }
});
export const storeNamesLookup = onCall({ region: REGION, timeoutSeconds: 120 }, async (req) => {
  const role = await dashRole(req);
  try {
    const force = !!req.data?.force && role === 'admin';
    const out = await lookupStoreNames(db, Array.isArray(req.data?.ids) ? req.data.ids.slice(0, force ? 25 : 200) : [], { force });
    return force ? out : { ...out, results: undefined };
  } catch (e) {
    throw new HttpsError('failed-precondition', e.message);
  }
});
export const skuMissingRecheck = onCall({ ...skuOpts, timeoutSeconds: 300 }, async (req) => {
  await dashRole(req);
  const codes = Array.isArray(req.data?.codes) ? req.data.codes.slice(0, 2000) : [];
  try {
    return await recheckMissing(db, codes);
  } catch (e) {
    throw new HttpsError('failed-precondition', e.message);
  }
});

// 번역 페이지: 엑셀에서 정보가 없는 제품코드만 bulk (SKU_CODE) 로 찾아오기 (한 번에 300개까지 · 그날 찾아본 건 다시 안 물음)
export const lookupSku = onCall({ ...skuOpts, timeoutSeconds: 300 }, async (req) => {
  const role = await roleOf(req);
  if (!['admin', 'member', 'trade', 'lead', 'director'].includes(role)) throw new HttpsError('permission-denied', '대시보드 사용자만 할 수 있어요');
  const codes = Array.isArray(req.data?.codes) ? req.data.codes.slice(0, 2000) : [];
  try {
    return await lookupInfo(db, codes);
  } catch (e) {
    throw new HttpsError('failed-precondition', e.message);
  }
});

// ---------- 날씨 (기상청 초단기예보): 하루 종일 매시 10분 · 50분 → weatherNow/main (퇴근 후 · 밤에도 헤더 날씨) ----------
//   키: secrets/weather 문서 apiKey (공공데이터포털) · 홈 인사말 옆에 '곧 비가 와요'
import { syncWeather } from './weather.js';
export const syncWeatherHourly = onScheduleM('syncWeatherHourly', { region: REGION, schedule: '10,50 * * * *', timeZone: 'Asia/Seoul' }, async () => {
  const r = await syncWeather(db).catch((e) => ({ error: e.message }));
  if (r.error) logger.warn('weather', r.error);
});
export const syncWeatherNow = onCall({ region: REGION }, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만 할 수 있어요');
  try {
    const w = await syncWeather(db);
    return { temp: w.temp, rain: w.rain, now: w.now, base: w.base };
  } catch (e) {
    throw new HttpsError('failed-precondition', e.message);
  }
});

// ---------- 대시보드 사용자 빼기 (관리자): 로그인 계정은 지우고, 이름 · 기록은 그대로 ----------
//   roles/{이메일} 지움 → 사이트 권한 없음 · Firebase 로그인 계정 삭제 → 로그인 안 됨
//   이름은 contacts/{이메일}.name 에 남겨서 예전 기록(보고 · 댓글 · 업무)에 계속 이름으로 보임
import { getAuth } from 'firebase-admin/auth';
/** IT 검토용 계정이 만든 가짜 문서 지우기: 맨 위 컬렉션 전부에서 dummyBy == 이메일 */
async function purgeDummy(email) {
  let n = 0;
  for (const col of await db.listCollections()) {
    if (['secrets', 'roles', 'contacts'].includes(col.id)) continue; // 계정 · 주소록은 그대로 (IT 계정이 추가한 다른 IT 계정은 남김)
    const snap = await col.where('dummyBy', '==', email).get();
    for (let i = 0; i < snap.docs.length; i += 400) {
      const b = db.batch();
      snap.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
      await b.commit();
    }
    n += snap.size;
  }
  return n;
}
export const removeUser = onCall({ region: REGION }, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만 할 수 있어요');
  const email = String(req.data?.email ?? '').trim().toLowerCase();
  if (!email || !email.includes('@')) throw new HttpsError('invalid-argument', '이메일이 없어요');
  if (email === req.auth?.token?.email?.toLowerCase()) throw new HttpsError('failed-precondition', '나 자신은 뺄 수 없어요');
  const roleRef = db.doc(`roles/${email}`);
  const role = (await roleRef.get()).data() ?? {};
  // IT 검토용 계정: 그 계정이 넣은 가짜 데이터(dummyBy = 그 이메일)를 모든 컬렉션에서 지움
  let dummies = 0;
  if (role.level === 'auditor') dummies = await purgeDummy(email);
  const contact = (await db.doc(`contacts/${email}`).get()).data() ?? {};
  const name = contact.name || role.name || email.split('@')[0];
  await db.doc(`contacts/${email}`).set({ name, removed: true, removedAt: new Date().toISOString() }, { merge: true });
  await roleRef.delete();
  let account = 'deleted';
  try {
    const u = await getAuth().getUserByEmail(email);
    await getAuth().deleteUser(u.uid);
  } catch (e) {
    if (e?.code === 'auth/user-not-found') account = 'none';
    else throw new HttpsError('internal', `권한은 뺐는데 로그인 계정을 못 지웠어요: ${e.message}`);
  }
  return { ok: true, name, account, dummies };
});

// ---------- 휴대폰 알림 (웹 푸시) ----------
//   보고방 새 보고 · 답글 · 반응 → 관련된 사람 / 전도금 마감 전날 오전 10시 → 알림 켠 모두 / 상태 메시지 → 같은 조
import { onDocumentCreated, onDocumentUpdated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onReportCreated, onReportUpdated, pettyReminder } from './push.js';
export const pushReportCreated = onDocumentCreated({ document: 'reports/{id}', region: REGION }, async (e) => {
  const r = e.data?.data();
  if (r) await onReportCreated(db, e.params.id, r).catch((err) => logger.warn('push report', err.message));
});
export const pushReportUpdated = onDocumentUpdated({ document: 'reports/{id}', region: REGION }, async (e) => {
  const before = e.data?.before.data();
  const after = e.data?.after.data();
  if (before && after) await onReportUpdated(db, e.params.id, before, after).catch((err) => logger.warn('push reply', err.message));
});
// 광장 게시판 새 공지 → 볼 사람에게
import { onNoticeCreated } from './push.js';
export const pushNoticeCreated = onDocumentCreated({ document: 'notices/{id}', region: REGION }, async (e) => {
  const n = e.data?.data();
  if (n) await onNoticeCreated(db, e.params.id, n).catch((err) => logger.warn('push notice', err.message));
});
// 광장 게임 결과 공유 → 볼 사람에게
import { onGameShared } from './push.js';
export const pushGameShared = onDocumentCreated({ document: 'gameShares/{id}', region: REGION }, async (e) => {
  const s = e.data?.data();
  if (s) await onGameShared(db, e.params.id, s).catch((err) => logger.warn('push game share', err.message));
});
// 업체 공유 요청 → 받는 조에게
import { onShareRequested } from './push.js';
export const pushShareRequested = onDocumentWritten({ document: 'companyShares/{id}', region: REGION }, async (e) => {
  const before = e.data?.before?.data();
  const after = e.data?.after?.data();
  // 새로 요청됐을 때만 (승인 대기로 바뀐 순간)
  if (after && after.accepted === false && (!before || before.accepted !== false)) await onShareRequested(db, e.params.id, after).catch((err) => logger.warn('push share', err.message));
});
// 광장 쪽지 → 받는 사람에게
import { onPlazaNote } from './push.js';
export const pushPlazaNote = onDocumentCreated({ document: 'plazaNotes/{id}', region: REGION }, async (e) => {
  const n = e.data?.data();
  if (n) await onPlazaNote(db, e.params.id, n).catch((err) => logger.warn('push plaza note', err.message));
});
// 상태 메시지(말풍선) 바꾸면 → 같은 조 사람들 (본인 빼고)
import { onStatusChanged } from './push.js';
export const pushStatusChanged = onDocumentWritten({ document: 'profiles/{email}', region: REGION }, async (e) => {
  const before = e.data?.before?.data();
  const after = e.data?.after?.data();
  if (after) await onStatusChanged(db, e.params.email, before, after).catch((err) => logger.warn('push status', err.message));
});
export const pushPettyReminder = onScheduleM('pushPettyReminder', { schedule: '0 10 * * *', region: REGION, timeZone: 'Asia/Seoul' }, async () => {
  const r = await pettyReminder(db).catch((err) => ({ error: err.message }));
  if (!r.skipped) logger.info('petty reminder', r);
});
// 무역사무: 새 업무 요청 → 무역사무 사람들 (1·2·3조 요청 컬렉션 · 2조 = requests)
import { onRequestCreated } from './push.js';
import { sendPush } from './push.js';
// 🔔 테스트 알림: 누른 사람이 알림을 켠 모든 기기로 하나 보냄
export const pushTest = onCall({ region: REGION }, async (req) => {
  const role = await roleOf(req);
  if (!['admin', 'member', 'trade', 'lead', 'director'].includes(role)) throw new HttpsError('permission-denied', '대시보드 사용자만 할 수 있어요');
  const email = req.auth.token.email.toLowerCase();
  const now = new Date(Date.now() + 9 * 3600000).toISOString().slice(11, 16);
  try {
    return await sendPush(db, [email], { title: '🔔 테스트 알림', body: `알림이 잘 와요! (${now}) — 누르면 설정이 열려요`, link: './#/settings', tag: `test-${Date.now()}` });
  } catch (e) {
    throw new HttpsError('failed-precondition', e.message);
  }
});
const reqTrigger = (col, team) =>
  onDocumentCreated({ document: `${col}/{id}`, region: REGION }, async (e) => {
    const r = e.data?.data();
    if (r) await onRequestCreated(db, e.params.id, r, team).catch((err) => logger.warn('push request', err.message));
  });
export const pushRequestT2 = reqTrigger('requests', '2');
export const pushRequestT1 = reqTrigger('t1_requests', '1');
export const pushRequestT3 = reqTrigger('t3_requests', '3');

// ------------------------------------------------------------------
// 관리부 패킹 상태 (getExportPackingData): 패킹리스트 등록 · 최종승인 · 포장 방식 → 주문 칸에 저장
// 평일 9~19시 1시간마다 (매시 15분 — 금액 갱신 0 · 30분과 안 겹치게) + 토요일(팔렛트 작업) 9~15시 매시 15분 · 관리자 버튼으로 바로
// ------------------------------------------------------------------
import { syncPackStatus, syncPackOne } from './packStatus.js';
// 주문 하나만 지금 불러오기 (관리자)
export const syncPackOrder = onCall({ region: REGION }, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만 할 수 있어요');
  const team = String(req.data?.team ?? '');
  if (!TEAMS.includes(team)) throw new HttpsError('invalid-argument', '조가 없어요');
  try {
    return await syncPackOne(db, colOf, team, String(req.data?.orderId ?? ''));
  } catch (e) {
    throw new HttpsError('internal', e.message);
  }
});
async function runPackSync({ days } = {}) {
  // 한 번에 하나만: 이미 돌고 있으면 (10분 안에 시작한 게 있으면) 안 돌림 — 버튼 · 자동이 겹치면 API 를 두 배로 부르고 진행 표시가 섞임
  const lock = db.doc('apiImports/_packLock');
  const got = await db.runTransaction(async (tx) => {
    const cur = (await tx.get(lock)).data();
    if (cur?.startedAt && Date.now() - Date.parse(cur.startedAt) < 10 * 60000) return false;
    tx.set(lock, { startedAt: new Date().toISOString() });
    return true;
  });
  if (!got) return { skipped: '이미 확인하는 중이에요 — 끝나면 결과가 나와요' };
  try {
    return await runPackSyncLocked(days);
  } finally {
    await lock.delete().catch(() => {});
  }
}
async function runPackSyncLocked(days) {
  // 진행 상황: 각 조 config/packSyncLive 에 (사이트가 실시간으로 보여 줌) — 너무 자주 안 쓰게 20초에 한 번
  let lastWrite = 0;
  const onProgress = async (p) => {
    if (Date.now() - lastWrite < 20000 && p.done > 0) return; // 20초에 한 번 (쓸 때마다 열어 둔 화면 × 3조 만큼 읽기)
    lastWrite = Date.now();
    await Promise.all(TEAMS.map((t) => db.doc(`${colOf(t, 'config')}/packSyncLive`).set({ id: 'packSyncLive', ...p, at: new Date().toISOString() }).catch(() => {})));
  };
  let r;
  try {
    r = await syncPackStatus(db, colOf, { teams: TEAMS, onProgress, days });
  } finally {
    await Promise.all(TEAMS.map((t) => db.doc(`${colOf(t, 'config')}/packSyncLive`).set({ id: 'packSyncLive', running: false, at: new Date().toISOString() }).catch(() => {})));
  }
  for (const t of TEAMS) await db.doc(`${colOf(t, 'config')}/packSync`).set({ id: 'packSync', ...r }, { merge: false }).catch(() => {});
  logger.info('pack sync', r);
  return r;
}
// 1시간마다는 최근 35일 주문만 · 하루 첫 번째(9:15)는 90일 전부
export const syncPackStatusJob = onScheduleM('syncPackStatusJob', { schedule: '15 9-19 * * 1-5', region: REGION, timeZone: 'Asia/Seoul', timeoutSeconds: 540 }, async () => {
  await runPackSync({ days: kstNow().h === 9 ? 90 : 35 }).catch((e) => logger.warn('pack sync', e.message));
});
export const syncPackStatusSat = onScheduleM('syncPackStatusSat', { schedule: '15 9-15 * * 6', region: REGION, timeZone: 'Asia/Seoul', timeoutSeconds: 540 }, async () => {
  await runPackSync({ days: kstNow().h === 9 ? 90 : 35 }).catch((e) => logger.warn('pack sync', e.message));
});
export const syncPackStatusNow = onCall({ region: REGION, timeoutSeconds: 540 }, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만 할 수 있어요');
  try {
    return await runPackSync();
  } catch (e) {
    throw new HttpsError('internal', e.message);
  }
});

// ------------------------------------------------------------------
// 업체 공유가 끝나면 (매일 0시 5분): 받은 조 사람이 담당자로 들어간 그 업체 할일 → 담당자에서 빼고 비고에 "담당: 이름(N조)" 남김
//   할일은 원래 조에 그대로 · 공유 문서에 done 표시 (한 번만)
// ------------------------------------------------------------------
export async function endCompanyShares() {
  const now = new Date();
  const snap = await db.collection('companyShares').where('endAt', '<=', now).get();
  let fixed = 0;
  for (const d of snap.docs) {
    const s = d.data();
    if (s.done) continue;
    const members = (await db.collection(colOf(s.toTeam, 'members')).get()).docs.map((m) => ({ id: m.id, name: m.get('name') ?? '' }));
    const theirs = new Map(members.map((m) => [m.id, m.name]));
    const tasks = await db.collection(colOf(s.fromTeam, 'tasks')).where('companyId', '==', s.companyId).get();
    const end = String(s.to ?? '').slice(5).replace('-', '.');
    for (const t of tasks.docs) {
      const ids = t.get('assigneeIds') ?? [];
      const gone = ids.filter((id) => theirs.has(id));
      if (!gone.length) continue;
      const line = `담당: ${gone.map((id) => `${theirs.get(id)}(${s.toTeam}조)`).join(', ')} — 업체 공유 끝 (${end})`;
      const note = t.get('note') ? `${t.get('note')}\n${line}` : line;
      await t.ref.update({ assigneeIds: ids.filter((id) => !theirs.has(id)), note });
      fixed++;
    }
    await d.ref.update({ done: true, doneAt: new Date().toISOString(), fixedTasks: fixed });
  }
  return { checked: snap.size, fixed };
}
export const endCompanySharesJob = onScheduleM('endCompanySharesJob', { schedule: '5 0 * * *', region: REGION, timeZone: 'Asia/Seoul' }, async () => {
  const r = await endCompanyShares().catch((e) => ({ error: e.message }));
  logger.info('company shares end', r);
});

// ------------------------------------------------------------------
// 클레임 › 작성하기: 주문 상세 (수출번호 → 제품 줄 · 단가) — 한 번 받으면 저장해 두고 다시 안 부름
// ------------------------------------------------------------------
import { fetchOrderDetail } from './orderDetail.js';
export const orderDetail = onCall({ region: REGION, timeoutSeconds: 120 }, async (req) => {
  const role = await roleOf(req);
  if (!['admin', 'member', 'trade', 'lead', 'director'].includes(role)) throw new HttpsError('permission-denied', '대시보드 사용자만 할 수 있어요');
  try {
    return await fetchOrderDetail(db, await apiKey(), req.data?.expNo, { refresh: !!req.data?.refresh });
  } catch (e) {
    throw new HttpsError('internal', e.message);
  }
});

// 제품 한글명 (클레임 › Credit Note 제품명 채우기): 저장해 둔 것 → 번역 목록 → getproductinfo.asp 하나씩
import { skuNames } from './skuNames.js';
export const skuNameLookup = onCall({ region: REGION, timeoutSeconds: 150 }, async (req) => {
  const role = await roleOf(req);
  if (!['admin', 'member', 'trade', 'lead', 'director'].includes(role)) throw new HttpsError('permission-denied', '대시보드 사용자만 할 수 있어요');
  try {
    return await skuNames(db, Array.isArray(req.data?.codes) ? req.data.codes : []);
  } catch (e) {
    throw new HttpsError('internal', e.message);
  }
});

// 전도금 PDF 영수증 내용 보기: 예전에 올린 PDF 는 브라우저가 저장소에서 바로 못 읽어서 (CORS) 서버가 대신 받아 넘겨 줌 → 화면이 그림으로 그림
import { getStorage } from 'firebase-admin/storage';
export const pettyPdf = onCall({ region: REGION, timeoutSeconds: 60, memory: '512MiB' }, async (req) => {
  await dashRole(req);
  const path = String(req.data?.path ?? '');
  if (!/^petty\/[^/]+\/[^/]+\.pdf$/i.test(path)) throw new HttpsError('invalid-argument', '전도금 PDF 만 볼 수 있어요');
  const f = getStorage().bucket().file(path);
  const [meta] = await f.getMetadata();
  if (Number(meta.size) > 8 * 1024 * 1024) throw new HttpsError('failed-precondition', 'PDF 가 너무 커요 (8MB 넘음)');
  const [buf] = await f.download();
  return { b64: buf.toString('base64') };
});

// 매뉴얼 PPT 미리보기: 브라우저가 저장소 파일을 바로 못 읽어서 (CORS) 서버가 대신 받아 넘겨 줌 → 화면에서 슬라이드로 그림
export const manualFile = onCall({ region: REGION, timeoutSeconds: 60, memory: '1GiB' }, async (req) => {
  await dashRole(req);
  const path = String(req.data?.path ?? '');
  if (!/^manuals\/[^/]+\/[^/]+\.(pptx|ppsx|potx)$/i.test(path) || path.includes('..')) throw new HttpsError('invalid-argument', '매뉴얼 PPT 파일만 볼 수 있어요');
  const f = getStorage().bucket().file(path);
  const [meta] = await f.getMetadata();
  if (Number(meta.size) > 20 * 1024 * 1024) throw new HttpsError('failed-precondition', 'PPT 가 너무 커요 (20MB 넘음) — ⬇ 받아서 열어 주세요');
  const [buf] = await f.download();
  return { b64: buf.toString('base64') };
});

// ------------------------------------------------------------------
// 글사부 출근 (#/office): 부서원 전부의 오늘 근태 · 캐릭터 — 대시보드 계정 누구나 + 이 페이지 전용 계정(level: office)
//   전용 계정은 다른 데이터를 못 읽으니 서버가 모아서 줌 (이름 · 캐릭터 · 색 · 오늘 근태만)
// ------------------------------------------------------------------
const OFFICE_ROLES = ['admin', 'member', 'trade', 'lead', 'director', 'auditor', 'office'];
export const officeBoard = onCall({ region: REGION }, async (req) => {
  if (!OFFICE_ROLES.includes(await roleOf(req))) throw new HttpsError('permission-denied', '볼 수 있는 계정이 아니에요');
  const today = lastDays(1)[0];
  const [rolesSnap, profSnap, attSnap, t1, t2, t3, tm, ctSnap] = await Promise.all([
    db.collection('roles').get(),
    db.collection('profiles').get(),
    db.collection('memAttendance').where('date', '==', today).get(),
    db.collection('t1_members').get(),
    db.collection('members').get(),
    db.collection('t3_members').get(),
    db.collection('tradeMembers').get(),
    db.collection('contacts').get(),
  ]);
  // 사내번호: 주소록 회사번호의 마지막 세 자리 (02-520-6044 → 044)
  const extOf = Object.fromEntries(ctSnap.docs.map((d) => [d.id.toLowerCase(), String(d.get('office') ?? '').replace(/\D/g, '').slice(-3)]));
  const profiles = Object.fromEntries(profSnap.docs.map((d) => [d.id.toLowerCase(), d.data()]));
  const pick = (m, group, order) => {
    const p = m.email ? profiles[String(m.email).toLowerCase()] : undefined;
    const v = (k) => (p && p[k] !== undefined && p[k] !== null && p[k] !== '' ? p[k] : m[k]);
    return { id: String(m.id), group, order: order ?? m.order ?? 0, name: String(v('name') ?? ''), character: v('character') ?? null, color: v('color') ?? null, memName: v('memName') ?? null, email: m.email ? String(m.email).toLowerCase() : null, ext: (m.email && extOf[String(m.email).toLowerCase()]) || null };
  };
  const people = [];
  // 이사님 · 팀장님: 개인 대시보드의 내 카드 (없으면 사용자 목록 이름)
  const leaders = rolesSnap.docs.filter((d) => ['director', 'lead'].includes(d.get('level'))).sort((a, b) => (a.get('level') === b.get('level') ? 0 : a.get('level') === 'director' ? -1 : 1));
  for (const d of leaders) {
    const email = d.id.toLowerCase();
    const space = d.get('space');
    let card;
    if (space) {
      const ms = (await db.collection(`${space}_members`).get()).docs.map((x) => ({ ...x.data(), id: x.id }));
      card = ms.find((x) => String(x.email ?? '').toLowerCase() === email) ?? ms[0];
    }
    const base = { id: email, name: d.get('name') || email.split('@')[0], email, order: 0, ...(card ? { character: card.character, color: card.color, memName: card.memName || card.name } : {}) };
    const p = pick(base, 'leader');
    p.title = d.get('level') === 'director' ? '이사님' : '팀장님';
    p.altNames = [d.get('name'), card?.name].filter(Boolean);
    people.push(p);
  }
  for (const [g, snap] of [['1', t1], ['2', t2], ['3', t3], ['trade', tm]]) for (const x of snap.docs) people.push(pick({ ...x.data(), id: x.id }, g));
  const att = attSnap.docs.map((d) => d.data());
  return { today, people, attendance: att.map((a) => ({ name: a.name, date: a.date, status: a.status, start: a.start ?? null, end: a.end ?? null, period: a.period ?? null })) };
});

// 📣 마케팅 달력 → '마케팅' 업체 주간 할일 (일정을 올리거나 고치면 바로)
import { syncMktTask, syncAllMktTasks } from './mktTasks.js';
export const mktTaskSync = onDocumentWritten({ document: 'mkt/{id}', region: REGION }, async (ev) => {
  const after = ev.data?.after?.exists ? ev.data.after.data() : null;
  const before = ev.data?.before?.exists ? ev.data.before.data() : null;
  if ((after ?? before)?.kind !== 'post') return;
  try {
    await syncMktTask(db, ev.params.id, after);
  } catch (e) {
    logger.error('mktTaskSync', e);
  }
});
export const mktTasksSyncAll = onCall({ region: REGION, timeoutSeconds: 300 }, async (req) => {
  if ((await roleOf(req)) !== 'admin') throw new HttpsError('permission-denied', '관리자만');
  return syncAllMktTasks(db);
});

// ---------- 주문 변경 기록 (관리자만 봄 · 설정 › 관리자) ----------
import { onDocumentWrittenWithAuthContext } from 'firebase-functions/v2/firestore';
import { logOrderWrite } from './orderLog.js';
// + ERP 새 주문이 자동으로 들어오면 그 조 + 무역사무에 알림 (같은 트리거에서)
import { onNewOrder } from './push.js';
const orderLogTrigger = (team) =>
  onDocumentWrittenWithAuthContext({ document: `${colOf(team, 'orders')}/{id}`, region: REGION }, async (e) => {
    await logOrderWrite(db, getAuth, FieldValue, team, e).catch((err) => logger.warn('orderLog', err.message));
    const o = !e.data?.before?.exists && e.data?.after?.exists ? e.data.after.data() : null;
    if (o?.autoImported) {
      const co = o.companyId ? (await db.doc(`${colOf(team, 'companies')}/${o.companyId}`).get()).data() : null;
      const cur = /^[A-Z]{3}$/i.test(o.fxCode ?? '') ? o.fxCode : co?.exportCurrency || 'USD';
      await onNewOrder(db, team, e.params.id, o, co?.name, cur).catch((err) => logger.warn('push new order', err.message));
      // 사이트 왼쪽 아래 🔔 에도 (7일 · 그 조 + 무역사무가 봄)
      await db
        .doc(`orderAlerts/${team}_${e.params.id}`)
        .set(JSON.parse(JSON.stringify({ team, orderId: e.params.id, co: co?.name || '', store: o.storeCode || '', orderDate: o.orderDate || '', k: o.amountKRW ?? null, f: o.amountForeign ?? null, cur, at: Date.now(), exp: new Date(Date.now() + 30 * 86400000).toISOString() })))
        .catch((err) => logger.warn('orderAlert', err.message));
    }
  });
export const orderLog1 = orderLogTrigger('1');
export const orderLog2 = orderLogTrigger('2');
export const orderLog3 = orderLogTrigger('3');
// 180일 지난 기록 지우기 (매일 새벽)
export const orderLogCleanup = onSchedule({ schedule: '20 3 * * *', timeZone: 'Asia/Seoul', region: REGION }, async () => {
  for (const col of ['orderLog', 'orderAlerts']) {
    const old = await db.collection(col).where('exp', '<', new Date().toISOString()).limit(400).get();
    const b = db.batch();
    old.docs.forEach((d) => b.delete(d.ref));
    if (!old.empty) await b.commit();
  }
});

// Compliance: 제품을 다른 사람에게 넘기면 → 받는 사람에게 휴대폰 알림
export const pushCmpHanded = onDocumentWritten({ document: 'cmpReviews/{id}', region: REGION }, async (e) => {
  const b = e.data?.before?.data() ?? {};
  const a = e.data?.after?.data();
  if (!a?.owner || a.owner === b.owner || a.handAt === b.handAt) return;
  const it = (await db.doc(`cmpItems/${e.params.id}`).get()).data() ?? {};
  const name = it.name ? `${it.name} (${it.code ?? ''})` : e.params.id;
  await sendPush(db, [a.owner], { title: '🔎 Compliance: 확인할 제품을 넘겨받았어요', body: `${name}${a.handNote ? ` · ${a.handNote}` : ''}`, link: './#/compliance', tag: `cmp-${e.params.id}` }).catch((err) => logger.warn('push cmp', err.message));
});

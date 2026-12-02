// 주문 상세 (getexorderdatadetail): 수출번호(EXP_NO) → 제품 줄 (SKU_CODE · OUT_COST_K 원화 단가 · OUT_COST_F 외화 단가 · …)
//   클레임 › 작성하기(Credit Note)에서 씀 · 한 번 받은 건 orderDetails/{EXP_NO} 에 저장해 두고 다시 안 부름 (↻ 새로 받기를 누르면 다시)
//   응답 모양이 달라도: 응답 안에서 '제품 줄로 보이는 가장 긴 목록' 을 찾음 (머리 정보 안에 목록이 한 겹 더 있어도)
//   제품 줄이 많아도 문서 하나 (1MB 아래) 에 들어가게 필요한 칸만 남김 · 응답 앞부분 (sample) 을 같이 저장해서 화면에서 확인
const BASE = 'https://ex.artbox.kr/api';

/** 줄에서 남길 칸: 코드 · 이름 · 수량 · 단가/금액 · 날짜 비슷한 것 */
const KEEP = /code|cd$|name|nm$|qty|cnt|cost|price|amt|amount|date|dt$|unit|curr|sku/i;
const slim = (row) => Object.fromEntries(Object.entries(row ?? {}).filter(([k, v]) => KEEP.test(k) && v !== null && v !== '' && typeof v !== 'object'));

/** 응답 안의 '객체 목록' 을 전부 찾음 (몇 겹 안까지) */
function arraysIn(v, depth = 0, out = []) {
  if (depth > 5 || v === null || typeof v !== 'object') return out;
  if (Array.isArray(v)) {
    if (v.some((x) => x && typeof x === 'object' && !Array.isArray(x))) out.push(v);
    for (const x of v.slice(0, 50)) arraysIn(x, depth + 1, out);
  } else for (const x of Object.values(v)) arraysIn(x, depth + 1, out);
  return out;
}
/** 제품 줄 목록 고르기: SKU/코드 칸이 있는 목록 중 가장 긴 것 (없으면 그냥 가장 긴 것) */
export function pickRows(body) {
  const lists = arraysIn(body);
  const hasSku = (l) => l.some((x) => x && Object.keys(x).some((k) => /sku/i.test(k)));
  const cands = lists.filter(hasSku);
  const pool = cands.length ? cands : lists;
  return pool.sort((a, b) => b.length - a.length)[0] ?? [];
}

export async function fetchOrderDetail(db, apiKey, expNo, { refresh = false, fetchImpl = fetch } = {}) {
  const no = String(expNo ?? '').trim();
  if (!/^\d{6,}$/.test(no)) throw new Error('수출번호(EXP_NO)가 이상해요');
  const ref = db.doc(`orderDetails/${no}`);
  if (!refresh) {
    const cur = await ref.get();
    if (cur.exists && (cur.get('ver') ?? 1) >= 2) return { ...cur.data(), cached: true };
  }
  const url = `${BASE}/getexorderdatadetail.asp?${new URLSearchParams({ EXP_NO: no })}`;
  const res = await fetchImpl(url, { headers: { 'X-API-Key': apiKey, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`getexorderdatadetail ${res.status}`);
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`getexorderdatadetail: JSON 이 아님 (${text.slice(0, 80)})`);
  }
  const rows = pickRows(body).map(slim);
  const out = { ver: 2, expNo: no, rows, count: rows.length, fields: rows[0] ? Object.keys(rows[0]) : [], sample: text.slice(0, 1500), at: new Date().toISOString() };
  await ref.set(out);
  return out;
}

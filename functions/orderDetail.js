// 주문 상세 (getexorderdatadetail): 수출번호(EXP_NO) → 제품 줄 (SKU_CODE · OUT_COST_K 원화 단가 · OUT_COST_F 외화 단가 · …)
//   클레임 › 작성하기(Credit Note)에서 씀 · 한 번 받은 건 orderDetails/{EXP_NO} 에 저장해 두고 다시 안 부름 (새로 받기를 누르면 다시)
//   제품 줄이 많아도 문서 하나 (1MB 아래) 에 들어가게 필요한 칸만 남김
const BASE = 'https://ex.artbox.kr/api';

/** 줄에서 남길 칸: 코드 · 이름 · 수량 · 단가/금액 · 날짜 비슷한 것 */
const KEEP = /code|cd$|name|nm$|qty|cnt|cost|price|amt|amount|date|dt$|unit|curr/i;
const slim = (row) => Object.fromEntries(Object.entries(row ?? {}).filter(([k, v]) => KEEP.test(k) && v !== null && v !== '' && typeof v !== 'object'));

export async function fetchOrderDetail(db, apiKey, expNo, { refresh = false, fetchImpl = fetch } = {}) {
  const no = String(expNo ?? '').trim();
  if (!/^\d{6,}$/.test(no)) throw new Error('수출번호(EXP_NO)가 이상해요');
  const ref = db.doc(`orderDetails/${no}`);
  if (!refresh) {
    const cur = await ref.get();
    if (cur.exists) return { ...cur.data(), cached: true };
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
  const raw = Array.isArray(body) ? body : body.Infos ?? body.data ?? body.list ?? [];
  const rows = (Array.isArray(raw) ? raw : []).map(slim);
  const out = { expNo: no, rows, count: rows.length, fields: rows[0] ? Object.keys(rows[0]) : [], at: new Date().toISOString() };
  await ref.set(out);
  return out;
}

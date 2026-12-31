// 주문 변경 기록 (관리자만 봄): 누가 언제 어느 주문의 체크 · 날짜 · 승인을 바꿨는지
//  - 1·2·3조 주문이 바뀔 때마다 서버가 전/후를 비교해서 orderLog 에 한 줄
//  - 묶음은 같은 묶음 · 같은 내용 · 10초 안이면 한 줄로 (주문 이름만 모음)
//  - 서버가 자동으로 바꾼 건 출고 · 완료만 (🤖)
import { createHash } from 'node:crypto';

const STEPS = { realOrder: '실주문', erp: 'ERP 등록', inbound: '입고처리', invoice: '인보이스', shipped: '관리부출고(출고)', closed: '완료 처리', packCoopDone: '패킹 업무협조전' };
const SHIP = { fx: '외화정리', license: '수출면장', truck: '배차', onBoard: 'ON BOARD', co: 'C/O', closeOut: '출고마감', papers: '결재서류' };
const SHIP_VAL = { onBoardDate: 'ON BOARD 날짜', fxDate: '송금일자(외화정리 날짜)', received: '실제 입금', etd: 'ETD' };
const VAL = { shipDate: '관리부출고 날짜', outStatus: '출고승인', packDoneOn: '패킹 완료일(직접)', palletDoneOn: '팔렛트 완료일(직접)', boxCount: '박스 수', palletQty: '팔렛트 수', amountKRW: '원화 금액', amountForeign: '외화 금액', name: '주문 이름' };
const OUT = { pending: '대기', partial: '일부 승인', approved: '승인' };
const SYS_ONLY = new Set(['shipped', 'closed']); // 서버가 바꾼 건 이것만 기록
const show = (k, v) => (v === undefined || v === null || v === '' ? '지움' : k === 'outStatus' ? OUT[v] ?? v : String(v).replace(/^(\d{4})-(\d{2})-(\d{2}).*/, '$1.$2.$3'));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** 전/후 비교 → ['배차 ✓', '관리부출고 날짜 2026.12.23', …] */
export function orderDiff(b = {}, a = {}, system = false) {
  const out = [];
  for (const [k, label] of Object.entries(STEPS)) if (!!b[k] !== !!a[k] && (!system || SYS_ONLY.has(k))) out.push(`${label} ${a[k] ? '✓' : '체크 해제'}`);
  if (system) return out;
  for (const [k, label] of Object.entries(VAL)) if (!same(b[k], a[k])) out.push(`${label} ${show(k, a[k])}`);
  const bs = b.bundle ? b.bundle.ship ?? {} : b.ship ?? {};
  const as = a.bundle ? a.bundle.ship ?? {} : a.ship ?? {};
  for (const [k, label] of Object.entries(SHIP)) if (!!bs[k] !== !!as[k]) out.push(`${label} ${as[k] ? '✓' : '체크 해제'}`);
  for (const [k, label] of Object.entries(SHIP_VAL)) if (!same(bs[k], as[k])) out.push(`${label} ${show(k, as[k])}`);
  if (!same(b.bundle?.shipDate, a.bundle?.shipDate)) out.push(`관리부출고 날짜 ${show('shipDate', a.bundle?.shipDate)}`);
  if ((b.bundle?.id ?? '') !== (a.bundle?.id ?? '')) out.push(a.bundle ? `묶음 넣음 "${a.bundle.name || '묶음'}"` : `묶음에서 뺌 "${b.bundle?.name || '묶음'}"`);
  const sk = (x) => [...(x.skipSteps ?? [])].sort().join(',');
  if (sk(b) !== sk(a)) out.push(`필요 없는 단계 ${(a.skipSteps ?? []).map((s) => STEPS[s] ?? s).join(', ') || '없음'}`);
  return [...new Set(out)];
}

const names = new Map(); // uid → 이름 (함수 인스턴스가 살아 있는 동안)
async function whoIs(db, getAuth, uid) {
  if (!uid) return { by: '알 수 없음' };
  if (names.has(uid)) return names.get(uid);
  let v = { by: uid.slice(0, 6) };
  try {
    const email = ((await getAuth().getUser(uid)).email ?? '').toLowerCase();
    const r = email ? (await db.doc(`roles/${email}`).get()).data() : null;
    v = { by: r?.name || email.split('@')[0] || v.by, email };
  } catch {
    /* 지운 계정 등 */
  }
  names.set(uid, v);
  return v;
}

/** 트리거 본문: e = onDocumentWrittenWithAuthContext 이벤트 */
export async function logOrderWrite(db, getAuth, FieldValue, team, e) {
  const b = e.data?.before?.exists ? e.data.before.data() : null;
  const a = e.data?.after?.exists ? e.data.after.data() : null;
  // 사람이 바꿈 = 로그인한 사용자 (authId = uid). 서버(관리자 SDK)는 service_account · system 이거나 authId 가 이메일(서비스 계정)
  //   예전엔 authType === 'app_user' 만 사람으로 봤는데, 실제로는 사용자 쓰기도 'unknown' 으로 와서 전부 🤖 자동(서버)로 찍혔음
  const aid = String(e.authId ?? '');
  const system = !(e.authType === 'app_user' || (aid && !aid.includes('@') && !['service_account', 'system', 'api_key'].includes(e.authType)));
  let what;
  if (!b && a) what = system ? [] : ['주문 만듦'];
  else if (b && !a) what = [system ? '🤖 주문 지워짐' : '🗑 주문 삭제'];
  else what = orderDiff(b, a, system);
  if (!what.length) return;
  const o = a ?? b;
  const who = system ? { by: '🤖 자동(서버)' } : await whoIs(db, getAuth, e.authId);
  const group = o.bundle?.id || e.params.id;
  const bucket = Math.floor(Date.now() / 10000);
  const id = createHash('sha1').update(`${team}|${group}|${who.by}|${what.join('|')}|${bucket}`).digest('hex').slice(0, 24);
  await db.doc(`orderLog/${id}`).set(
    {
      at: new Date().toISOString(),
      team,
      by: who.by,
      ...(who.email ? { email: who.email } : {}),
      what,
      bundle: o.bundle?.name || null,
      orders: FieldValue.arrayUnion(o.name || '(이름 없음)'),
      ids: FieldValue.arrayUnion(e.params.id),
      authType: e.authType ?? null, // 확인용
      exp: new Date(Date.now() + 180 * 86400000).toISOString(), // 180일 뒤 지움
    },
    { merge: true },
  );
}

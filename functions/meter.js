// 📊 서버 읽기 측정: 서버 함수가 Firestore 에서 읽은 문서 수를 작업별로 세어 readStats/{KST 날짜} 에 더함
//   (사이트 쪽 측정 lib/readMeter 와 같은 문서 · 서버 것은 v_작업이름 · vtotal · vhHH)
//   읽기 = 쿼리 결과 문서 수 + 문서 하나 읽기 1 (Firestore 계산과 같음 · 결과 0건 쿼리는 1)
import { AsyncLocalStorage } from 'node:async_hooks';
import { DocumentReference, FieldValue, Query } from 'firebase-admin/firestore';

const als = new AsyncLocalStorage();
const pending = new Map(); // 작업 → 읽은 수
const add = (n) => {
  const job = als.getStore() ?? 'other';
  pending.set(job, (pending.get(job) ?? 0) + n);
};

let patched = false;
// 불러오자마자 셈을 켬 (작업으로 감싸지 않은 함수의 읽기는 'other' 로 · 다음 측정 작업이 끝날 때 같이 씀)
function patch() {
  if (patched) return;
  patched = true;
  const qGet = Query.prototype.get;
  Query.prototype.get = async function (...a) {
    const s = await qGet.apply(this, a);
    add(Math.max(1, s.size));
    return s;
  };
  const dGet = DocumentReference.prototype.get;
  DocumentReference.prototype.get = async function (...a) {
    const s = await dGet.apply(this, a);
    add(1);
    return s;
  };
}

/** 작업 하나를 세면서 실행 → 끝나면 readStats 에 한 번 씀 */
export async function metered(db, job, fn) {
  patch();
  try {
    return await als.run(job, fn);
  } finally {
    await flush(db).catch(() => {});
  }
}

async function flush(db) {
  if (!pending.size) return;
  const items = [...pending.entries()];
  pending.clear();
  const total = items.reduce((a, [, n]) => a + n, 0);
  const kst = new Date(Date.now() + 9 * 3600000).toISOString();
  const data = { vtotal: FieldValue.increment(total), [`vh${kst.slice(11, 13)}`]: FieldValue.increment(total) };
  for (const [job, n] of items) data[`v_${job.replace(/[^\w-]/g, '_')}`] = FieldValue.increment(n);
  // 이 쓰기 자체는 안 셈 (als 밖)
  await db.doc(`readStats/${kst.slice(0, 10)}`).set(data, { merge: true });
}
patch();

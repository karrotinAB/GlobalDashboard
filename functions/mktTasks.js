// 📣 마케팅 달력 일정 → '마케팅' 업체의 주간 할일 (1조 등 '마케팅' 이라는 업체가 있는 조)
//   mkt/{id} (kind 'post') 하나 = 할일 하나 (id: mkt_{id}) · 제목 '📤 업로드 · 제목' · 마감기한 = 일정 날짜
//   업로드 일정을 '✓ 완료' 로 바꾸면 할일도 완료 (되돌리면 다시 안 끝남) · 일정을 지우면 할일도 지움
//   할일에서 담당 · 비고 · 중요 표시는 그대로 둠 (제목 · 날짜 · 완료만 맞춤)
const LABEL = { upload: '📤 업로드', meeting: '🤝 미팅', shoot: '🎬 촬영', event: '🎉 이벤트' };
const PREFIX = { 1: 't1_', 2: '', 3: 't3_' };
const seoulToday = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);

/** '마케팅' 업체가 있는 조 (처음 찾은 곳) */
export async function marketingCo(db) {
  for (const t of ['1', '2', '3']) {
    const snap = await db.collection(`${PREFIX[t]}companies`).where('name', '==', '마케팅').limit(1).get();
    if (!snap.empty) return { team: t, col: `${PREFIX[t]}tasks`, coId: snap.docs[0].id };
  }
  return null;
}

/** 일정 하나 → 할일 하나 맞추기 (post 가 없으면 할일 지움) */
export async function syncMktTask(db, id, post, co) {
  const target = co ?? (await marketingCo(db));
  if (!target) return 'no-company';
  const ref = db.doc(`${target.col}/mkt_${id}`);
  const cur = await ref.get();
  if (!post || post.kind !== 'post' || !post.date) {
    if (cur.exists) await ref.delete();
    return 'deleted';
  }
  const date = String(post.date).slice(0, 10);
  const title = `${LABEL[post.etype ?? 'upload'] ?? LABEL.upload} · ${post.title || '(제목 없음)'}`;
  const upload = (post.etype ?? 'upload') === 'upload';
  const today = seoulToday();
  const prev = cur.exists ? cur.data() : null;
  const data = {
    companyId: target.coId,
    title,
    dueDate: date,
    mktId: id,
    order: Number(date.replace(/-/g, '')) || 0, // 날짜 순서로
  };
  if (upload) {
    const done = !!post.done;
    if (!prev || !!prev.done !== done) {
      data.done = done;
      data.doneAt = done ? (date <= today ? date : today) : null;
    }
  }
  if (!prev) {
    Object.assign(data, { assigneeIds: [], createdAt: today });
    if (data.done === undefined) data.done = false;
    if (data.doneAt === null) delete data.doneAt;
    await ref.set(data);
    return 'created';
  }
  const changed = Object.keys(data).some((k) => JSON.stringify(prev[k] ?? null) !== JSON.stringify(data[k] ?? null));
  if (!changed) return 'same';
  if (data.doneAt === null) {
    const { FieldValue } = await import('firebase-admin/firestore');
    data.doneAt = FieldValue.delete();
  }
  await ref.set(data, { merge: true });
  return 'updated';
}

/** 전부 다시 맞추기 (처음 한 번 · 관리자 버튼): 60일 전 ~ 앞으로 일정만 새로 만듦 */
export async function syncAllMktTasks(db) {
  const co = await marketingCo(db);
  if (!co) return { error: "'마케팅' 업체를 못 찾았어요" };
  const from = new Date(Date.now() + 9 * 3600000 - 60 * 86400000).toISOString().slice(0, 10);
  const [posts, tasks] = await Promise.all([db.collection('mkt').where('kind', '==', 'post').get(), db.collection(co.col).where('mktId', '>', '').get()]);
  const out = { team: co.team, created: 0, updated: 0, deleted: 0 };
  const ids = new Set();
  for (const d of posts.docs) {
    const p = d.data();
    ids.add(d.id);
    if ((p.date ?? '') < from && !tasks.docs.some((t) => t.id === `mkt_${d.id}`)) continue;
    const r = await syncMktTask(db, d.id, p, co);
    if (r in out) out[r]++;
  }
  for (const t of tasks.docs) if (!ids.has(t.get('mktId'))) (await t.ref.delete(), out.deleted++);
  return out;
}

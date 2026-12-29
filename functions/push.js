// 휴대폰 알림 (웹 푸시): pushTokens/{토큰} = { email } 로 저장된 기기에 보냄
//   보고방: 새 보고 · 답글 · 이모티콘 반응 / 전도금: 마감 전날 오전 10시
import { getMessaging } from 'firebase-admin/messaging';

const low = (s) => String(s ?? '').trim().toLowerCase();

/** 이메일들에게 알림 (켜 둔 기기 전부). 없어진 토큰은 지움 */
export async function sendPush(db, emails, msg) {
  const list = [...new Set(emails.map(low).filter(Boolean))];
  if (!list.length) return { sent: 0 };
  const tokens = [];
  for (let i = 0; i < list.length; i += 30) {
    const snap = await db.collection('pushTokens').where('email', 'in', list.slice(i, i + 30)).get();
    snap.docs.forEach((d) => tokens.push(d.id));
  }
  return sendToTokens(db, tokens, msg);
}

/** 알림 켠 모든 기기 */
export async function sendPushAll(db, msg) {
  const snap = await db.collection('pushTokens').get();
  return sendToTokens(db, snap.docs.map((d) => d.id), msg);
}

async function sendToTokens(db, tokens, { title, body = '', link = './#/home', tag = '' }) {
  let sent = 0;
  for (let i = 0; i < tokens.length; i += 500) {
    const chunk = tokens.slice(i, i + 500);
    const res = await getMessaging().sendEachForMulticast({
      tokens: chunk,
      webpush: { headers: { Urgency: 'high', TTL: '86400' }, data: { title, body: String(body).slice(0, 180), link, tag } },
    });
    sent += res.successCount;
    // 앱을 지웠거나 알림을 끈 기기 → 토큰 정리
    await Promise.all(
      res.responses.map((r, j) =>
        !r.success && /registration-token-not-registered|invalid-registration-token|invalid-argument/.test(r.error?.code ?? '') ? db.doc(`pushTokens/${chunk[j]}`).delete().catch(() => {}) : null,
      ),
    );
  }
  return { sent };
}

const needsCheck = (r, k) => !Array.isArray(r.to) || r.to.includes(k);

/** 새 보고를 받을 사람: 그 보고방 사람들 + 확인자로 지정된 팀장님 · 이사님 (쓴 사람 빼고) */
export async function reportAudience(db, r) {
  const roles = (await db.collection('roles').get()).docs.map((d) => ({ email: low(d.id), level: d.get('level'), team: d.get('team') ?? '2' }));
  const out = roles.filter((x) => {
    if (x.level === 'lead') return needsCheck(r, 'lead');
    if (x.level === 'director') return needsCheck(r, 'director');
    if (r.team === 'trade') return x.level === 'trade';
    return (x.level === 'member' || x.level === 'admin') && String(x.team) === String(r.team);
  });
  // 🔗 같이 볼 사람으로 추가된 사람 (다른 조 · 무역사무)
  const shared = (r.sharePeople ?? []).map(low);
  return [...new Set([...out.map((x) => x.email), ...shared])].filter((e) => e !== low(r.authorEmail));
}

const link = (id) => `./#/reports?r=${encodeURIComponent(id)}`;

export async function onReportCreated(db, id, r) {
  const to = await reportAudience(db, r);
  return sendPush(db, to, { title: `📑 ${r.authorName ?? ''}님이 보고방에 보고를 올렸어요`, body: '', link: link(id), tag: `rp-${id}` });
}

/** 바뀐 보고: 새 답글 · 새 반응만 골라서 알림 */
export async function onReportUpdated(db, id, before, after) {
  const was = new Map((before.replies ?? []).map((x) => [x.id, x]));
  const jobs = [];
  // 고치면서 🔗 같이 볼 사람을 새로 추가 → 그 사람에게
  const sharedBefore = new Set((before.sharePeople ?? []).map(low));
  const newly = (after.sharePeople ?? []).map(low).filter((e) => e && !sharedBefore.has(e) && e !== low(after.authorEmail));
  if (newly.length) jobs.push(sendPush(db, newly, { title: `🔗 ${after.authorName ?? ''}님이 보고를 같이 보자고 했어요`, body: after.title ?? '', link: link(id), tag: `rs-${id}` }));
  for (const rp of after.replies ?? []) {
    const old = was.get(rp.id);
    if (!old) {
      // 새 답글 → 보고 쓴 사람 + (대댓글이면) 원래 댓글 쓴 사람
      const parent = rp.parentId ? (after.replies ?? []).find((x) => x.id === rp.parentId) : null;
      const to = [after.authorEmail, parent?.email].filter((e) => e && low(e) !== low(rp.email));
      if (to.length) jobs.push(sendPush(db, to, { title: `💬 ${rp.name}님이 보고방에 댓글을 달았어요`, body: '', link: link(id), tag: `rp-${id}-${rp.id}` }));
      continue;
    }
    // 새 반응 → 그 댓글 쓴 사람
    for (const [emoji, people] of Object.entries(rp.reactions ?? {})) {
      const before = new Set((old.reactions?.[emoji] ?? []).map((p) => low(p.email) || p.name));
      for (const p of people ?? []) {
        const key = low(p.email) || p.name;
        if (before.has(key) || !rp.email || low(rp.email) === low(p.email)) continue;
        jobs.push(sendPush(db, [rp.email], { title: `${emoji || '✅'} ${p.name}님이 댓글을 확인했어요`, body: '', link: link(id), tag: `rx-${id}-${rp.id}` }));
      }
    }
  }
  await Promise.all(jobs);
}

/** 전도금 마감 전날 (14일 → 상반기 · 말일 전날 → 하반기). 오늘(한국 날짜) 해당하면 보냄 */
export async function pettyReminder(db, now = new Date()) {
  const k = new Date(now.getTime() + 9 * 3600000);
  const y = k.getUTCFullYear();
  const m = k.getUTCMonth() + 1;
  const d = k.getUTCDate();
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const half = d === 14 ? '상반기' : d === last - 1 ? '하반기' : null;
  if (!half) return { sent: 0, skipped: true };
  return sendPushAll(db, { title: `💰 ${String(m).padStart(2, '0')}월 ${half} 전도금 마감이 내일이에요!`, body: '', link: './#/petty', tag: `petty-${y}-${m}-${half}` });
}

/** 무역사무: 새 업무(요청) 등록 → 무역사무 사람들 (등록한 사람 빼고) */
export async function onRequestCreated(db, id, r, team) {
  const roles = (await db.collection('roles').get()).docs.map((d) => ({ email: low(d.id), level: d.get('level') }));
  const by = low(r.createdByEmail || r.requesterEmail);
  const to = roles.filter((x) => x.level === 'trade' && x.email !== by).map((x) => x.email);
  return sendPush(db, to, { title: '📨 새로운 업무가 등록됐어요', body: '', link: './#/twork', tag: `rq-${id}` });
}

/** 상태 메시지(말풍선)를 바꾸면 → 같은 조 사람들에게 (본인 빼고) · 무역사무는 무역사무끼리
 *  profiles/{이메일} 의 status 가 바뀌고 비어 있지 않을 때만 */
export async function onStatusChanged(db, email, before, after) {
  const now = String(after?.status ?? '').trim();
  if (!now || now === String(before?.status ?? '').trim()) return { skipped: 'same' };
  const me = low(email);
  const roles = (await db.collection('roles').get()).docs.map((d) => ({ email: low(d.id), level: d.get('level'), team: String(d.get('team') ?? '2'), name: d.get('name') }));
  const mine = roles.find((x) => x.email === me);
  if (!mine) return { skipped: 'no role' };
  let to;
  if (mine.level === 'trade') to = roles.filter((x) => x.level === 'trade');
  else if (mine.level === 'member' || mine.level === 'admin') to = roles.filter((x) => (x.level === 'member' || x.level === 'admin') && x.team === mine.team);
  else return { skipped: 'leader' }; // 팀장님 · 이사님은 조가 없음
  const name = String(after?.name || mine.name || me.split('@')[0]).trim();
  return sendPush(
    db,
    to.map((x) => x.email).filter((e) => e !== me),
    { title: `💭 ${name}님이 상태메세지를 업데이트 했어요`, body: '', link: './#/home', tag: `st-${me}` },
  );
}

/** 새 공지 (광장 게시판) → 볼 사람 (전체 / 조 / 개인) 에게 · 쓴 사람 빼고
 *  audience: { groups: ['1'·'2'·'3'·'trade'·'leaders'], people: [이메일] } · 없으면 전체 */
async function audienceEmails(db, a, authorEmail) {
  const roles = (await db.collection('roles').get()).docs.map((d) => ({ email: low(d.id), level: d.get('level'), team: String(d.get('team') ?? '2') }));
  const all = !a || (!(a.groups ?? []).length && !(a.people ?? []).length);
  const groupOf = (r) => (r.level === 'trade' ? 'trade' : r.level === 'lead' || r.level === 'director' ? 'leaders' : r.level === 'member' || r.level === 'admin' ? r.team : '');
  return roles
    .filter((r) => r.level !== 'auditor')
    .filter((r) => all || (a.groups ?? []).includes(groupOf(r)) || (a.people ?? []).map(low).includes(r.email))
    .map((r) => r.email)
    .filter((e) => e !== low(authorEmail));
}
/** 광장 게임 결과 공유 → 볼 사람에게 (누르면 같은 결과가 다시 재생됨) */
export async function onGameShared(db, id, s) {
  const to = await audienceEmails(db, s.audience, s.authorEmail);
  const g = s.game === 'wheel' ? '🎡 돌림판' : s.game === 'ladder' ? '🪜 사다리' : '🎁 당첨뽑기';
  return sendPush(db, to, { title: `🎮 ${s.authorName ?? ''}님이 ${g} 결과를 공유했어요`, body: s.topic ?? '', link: `./#/plaza?game=${id}`, tag: `gs-${id}` });
}
export async function onNoticeCreated(db, id, n) {
  const roles = (await db.collection('roles').get()).docs.map((d) => ({ email: low(d.id), level: d.get('level'), team: String(d.get('team') ?? '2') }));
  const a = n.audience;
  const all = !a || (!(a.groups ?? []).length && !(a.people ?? []).length);
  const groupOf = (r) => (r.level === 'trade' ? 'trade' : r.level === 'lead' || r.level === 'director' ? 'leaders' : r.level === 'member' || r.level === 'admin' ? r.team : '');
  const to = roles
    .filter((r) => r.level !== 'auditor')
    .filter((r) => all || (a.groups ?? []).includes(groupOf(r)) || (a.people ?? []).map(low).includes(r.email))
    .map((r) => r.email)
    .filter((e) => e !== low(n.authorEmail));
  return sendPush(db, to, { title: `📢 ${n.authorName ?? ''}님이 공지를 올렸어요`, body: n.title ?? '', link: `./#/plaza?board=notice&id=${id}`, tag: `nt-${id}` });
}

/** 광장 쪽지 → 받는 사람에게 (누르면 광장 우편함이 바로 열림) */
export async function onPlazaNote(db, id, n) {
  if (!n?.to || low(n.to) === low(n.from)) return;
  return sendPush(db, [low(n.to)], { title: `💌 ${n.fromName ?? ''}님이 쪽지를 보냈어요`, body: '광장 우편함에서 확인해 보세요', link: './#/plaza?inbox=1', tag: `pn-${id}` });
}

/** 업체 공유 요청 → 받는 조 조원에게 (승인해야 시작) */
export async function onShareRequested(db, id, s) {
  if (!s?.toTeam || s.accepted !== false) return;
  const roles = (await db.collection('roles').get()).docs.map((d) => ({ email: low(d.id), level: d.get('level'), team: String(d.get('team') ?? '2') }));
  const to = roles.filter((r) => r.level === 'member' && r.team === String(s.toTeam)).map((r) => r.email);
  return sendPush(db, to, { title: `🔗 ${s.fromTeam}조가 ${s.companyName ?? '업체'} 공유를 요청했어요`, body: '승인하면 우리 조 화면에도 같이 보여요', link: './#/settings', tag: `cs-${id}` });
}

/** ERP 에서 새 주문이 자동으로 들어오면 → 그 조 사람들 + 무역사무 (업체 · 매장코드 · 주문일 · 금액) */
export async function onNewOrder(db, team, id, o, coName, cur) {
  const roles = (await db.collection('roles').get()).docs.map((d) => ({ email: low(d.id), level: d.get('level'), team: String(d.get('team') ?? '2') }));
  const to = roles.filter((x) => x.level === 'trade' || ((x.level === 'member' || x.level === 'admin') && x.team === String(team))).map((x) => x.email);
  const c = String(cur || 'USD').toUpperCase();
  const sym = { USD: '$', EUR: '€', JPY: '¥', GBP: '£', CNY: 'CN¥' }[c] ?? `${c} `;
  const amt = [
    o.amountForeign && c !== 'KRW' ? `${sym}${Number(o.amountForeign).toLocaleString('en-US', { maximumFractionDigits: 2 })}` : '',
    o.amountKRW ? `₩${Math.round(o.amountKRW).toLocaleString('en-US')}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const md = (s) => (s ? `${Number(String(s).slice(5, 7))}/${Number(String(s).slice(8, 10))}` : '');
  return sendPush(db, to, {
    title: `📦 ${team}조 새 주문: ${coName || '업체'}`,
    body: [o.storeCode ? `매장 ${o.storeCode}` : '', o.orderDate ? `${md(o.orderDate)} 주문` : '', amt || '금액 아직 없음'].filter(Boolean).join(' · '),
    link: './#/orders',
    tag: `ord-${team}-${id}`,
  });
}

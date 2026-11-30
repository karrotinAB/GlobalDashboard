// 📢 공지사항 화면 조각: 목록 (검색 · 안 본 것 굵게 + 빨간 점) · 쓰기 · 열기 (제목 · 글쓴이 · 내용 · '확인했어요')
//   광장 게시판 창과 주간 할일 '📋 게시판' 칸이 같이 씀
import { useState } from 'react';
import { useAccess } from './AuthGate';
import { useNameOf, usePeople } from './AddressBook';
import { uid } from '../lib/date';
import { deleteNotice, isRead, markNoticeRead, saveNotice, useNotices, visibleNotices, type Notice } from '../lib/notices';
import AudiencePicker from './AudiencePicker';
import { Modal } from './ui';
import { audienceLabel, canSee, type Audience } from '../lib/audience';
import { canSeePoll, canVote, isOpen, myResponse, usePolls, type Poll } from '../lib/polls';
import { Media, PollView } from './Polls';
import { FileBox } from './RequestParts';
import { uploadBoardFile } from '../lib/polls';
import type { RequestFile } from '../types';
import { destFor, featureOf, FEATURES, goFeature, pathText, sideOf, type Side } from '../lib/features';

const SIDE_LABEL: Record<Side, string> = { team: '조원', trade: '무역사무', leader: '팀장님 · 이사님' };
/** 공지에 연결한 기능: 보는 사람 화면 기준 '어디 > 어디' + 바로 가기 */
function FeatureLink({ link, onGo }: { link?: string; onGo?: () => void }) {
  const access = useAccess();
  const f = featureOf(link);
  if (!f) return null;
  const side = sideOf(access.role);
  const d = destFor(f, side);
  if (!d)
    return (
      <div className="ft-link none small">
        📍 <b>{f.label}</b> — {SIDE_LABEL[side]} 화면에는 없는 기능이에요
      </div>
    );
  return (
    <div className="ft-link">
      <span className="ft-path">
        📍 {d.path.map((x, i) => (
          <span key={i}>
            {i > 0 && <i className="ft-sep">›</i>}
            {x}
          </span>
        ))}
      </span>
      <button className="primary small" onClick={() => (onGo?.(), goFeature(d))}>
        바로 가기 ›
      </button>
    </div>
  );
}
/** 관리자: 공지에 기능 연결하기 (역할마다 어디인지 미리 보여 줌) */
function FeaturePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const f = featureOf(value);
  const groups = [...new Set(FEATURES.map((x) => x.group))];
  return (
    <div className="ft-pick small">
      <label>
        <span className="aud-h">🔗 기능 연결</span>
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">연결 안 함</option>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {FEATURES.filter((x) => x.group === g).map((x) => (
                <option key={x.key} value={x.key}>
                  {x.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <span className="tag gray small">관리자만</span>
      </label>
      {f && (
        <div className="ft-where">
          {(['team', 'trade', 'leader'] as Side[]).map((s) => {
            const d = destFor(f, s);
            return (
              <span key={s} className={d ? '' : 'muted'}>
                <b>{SIDE_LABEL[s]}</b> {d ? pathText(d) : '— 이 화면에는 없어요'}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

const when = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const dotDate = (s?: string) => (s ? s.replace(/-/g, '.') : '');
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** 기한 표시: '~12.5까지 확인' · 지났으면 '기한 지남' */
export function DueTag({ n, read }: { n: Notice; read: boolean }) {
  if (!n.due) return null;
  const late = !read && n.due < todayIso();
  return <span className={`nt-due ${late ? 'late' : ''} ${read ? 'done' : ''}`}>{late ? `⚠ ${dotDate(n.due)}까지였어요` : `~${dotDate(n.due)}까지 확인`}</span>;
}

/** 공지 하나 열기: 제목 · 글쓴이 · 내용 · 확인했어요 */
export function NoticeView({ n, onBack, onGo }: { n: Notice; onBack?: () => void; onGo?: () => void }) {
  const access = useAccess();
  const nameOf = useNameOf();
  const read = isRead(n, access.email);
  const mine = !!access.email && n.authorEmail?.toLowerCase() === access.email.toLowerCase();
  const canDelete = mine || access.role === 'admin' || access.role === null;
  return (
    <div className="nt-view">
      {onBack && (
        <button className="link small" onClick={onBack}>
          ← 목록
        </button>
      )}
      <h3 className="nt-view-title">{n.title}</h3>
      <div className="nt-view-meta muted small">
        {nameOf(n.authorEmail, n.authorName)} · {when(n.createdAt)} · 👥 {audienceLabel(n.audience)} <DueTag n={n} read={read} />
      </div>
      <div className="nt-view-body">
        {n.body}
        <FeatureLink link={n.link} onGo={onGo} />
      </div>
      <Media files={n.files} />
      <div className="nt-view-foot">
        {read ? (
          <span className="nt-ok">✓ 확인했어요{n.readBy?.[(access.email ?? '').toLowerCase() || 'local'] ? ` · ${when(n.readBy[(access.email ?? '').toLowerCase() || 'local'])}` : ''}</span>
        ) : (
          <button className="primary" onClick={() => void markNoticeRead(n, access.email)}>
            ✓ 확인했어요
          </button>
        )}
        <ReadList n={n} />
        {canDelete && (
          <button className="link small danger-text" onClick={() => confirm(`'${n.title}' 공지를 지울까요?`) && void deleteNotice(n.id).then(() => onBack?.())}>
            지우기
          </button>
        )}
      </div>
    </div>
  );
}

/** 누가 확인했는지: '확인 N명 · 아직 M명' 누르면 이름 목록 (확인한 때) */
function ReadList({ n }: { n: Notice }) {
  const nameOf = useNameOf();
  const { roles } = usePeople();
  const [open, setOpen] = useState(false);
  const author = (n.authorEmail ?? '').toLowerCase();
  const read = Object.entries(n.readBy ?? {})
    .filter(([e]) => e !== author)
    .sort((a, b) => a[1].localeCompare(b[1]));
  // 볼 사람 중 아직 안 한 사람 (쓴 사람 빼고)
  const audience = (roles ?? []).filter((r) => r.role !== 'auditor' && r.email !== author && canSee(n.audience, { email: r.email, role: r.role === 'admin' ? 'member' : r.role, team: r.team ?? '2' }));
  const notYet = audience.filter((r) => !n.readBy?.[r.email]);
  return (
    <span className="nt-reads">
      <button className="link small" onClick={() => setOpen((v) => !v)}>
        👀 확인 {read.length}명{roles ? ` · 아직 ${notYet.length}명` : ''} {open ? '▴' : '▾'}
      </button>
      {open && (
        <div className="nt-reads-pop small">
          <div>
            <b>✓ 확인했어요</b>
            {read.length ? (
              read.map(([e, t]) => (
                <span key={e} className="nt-reads-row">
                  {nameOf(e)} <span className="muted">{when(t)}</span>
                </span>
              ))
            ) : (
              <span className="muted">아직 없어요</span>
            )}
          </div>
          {roles && (
            <div>
              <b>아직 안 봤어요</b>
              {notYet.length ? (
                notYet.map((r) => (
                  <span key={r.email} className="nt-reads-row">
                    {nameOf(r.email, r.name)}
                  </span>
                ))
              ) : (
                <span className="muted">모두 확인했어요 🎉</span>
              )}
            </div>
          )}
        </div>
      )}
    </span>
  );
}

/** 공지 쓰기 */
function NoticeForm({ onDone }: { onDone: () => void }) {
  const access = useAccess();
  const nameOf = useNameOf();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [due, setDue] = useState('');
  const [aud, setAud] = useState<Audience>({ all: true });
  const [busy, setBusy] = useState(false);
  const [id] = useState(() => uid());
  const [files, setFiles] = useState<RequestFile[]>([]);
  const [link, setLink] = useState('');
  const isAdmin = !access.auditor && (access.role === 'admin' || access.role === null);
  const linkF = featureOf(link);
  const linkD = linkF ? destFor(linkF, 'team') ?? destFor(linkF, 'trade') ?? destFor(linkF, 'leader') : null;
  const submit = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    try {
      await saveNotice({
        id,
        ...(files.length ? { files } : {}),
        ...(link ? { link } : {}),
        title: title.trim(),
        body: body.trim(),
        authorEmail: access.email || undefined,
        authorName: access.accountName || nameOf(access.email) || undefined,
        createdAt: new Date().toISOString(),
        readBy: {},
        ...(due ? { due } : {}),
        ...(aud.all !== false || !(aud.groups?.length || aud.people?.length) ? {} : { audience: { groups: aud.groups ?? [], people: aud.people ?? [] } }),
      });
      onDone();
    } catch (e) {
      alert(`올리지 못했어요: ${(e as Error).message}\n(서버 규칙을 새로 올렸는지 확인해 주세요 — deploy.bat)`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="nt-form">
      <input autoFocus placeholder="제목" value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea rows={6} placeholder="내용" value={body} onChange={(e) => setBody(e.target.value)} />
      {linkD && (
        <div className="ft-body-line small">
          본문 끝에 이렇게 붙어요 → 📍 {pathText(linkD)} <span className="muted">(보는 사람마다 자기 화면 위치로 바뀌어요)</span>
        </div>
      )}
      <div className="nt-files">
        <span className="muted small">📎 사진 · 파일 — 끌어다 놓거나 Ctrl+V 로 붙여 넣어도 돼요</span>
        <FileBox reqId={id} files={files} onChange={setFiles} uploader={(f) => uploadBoardFile('notices', id, f)} />
      </div>
      {isAdmin && <FeaturePicker value={link} onChange={setLink} />}
      <AudiencePicker value={aud} onChange={setAud} />
      <label className="nt-due-pick small">
        <span>이 날까지 꼭 확인</span>
        <input type="date" value={due} min={todayIso()} onChange={(e) => setDue(e.target.value)} />
        <span className="muted">(비우면 기한 없음 · 주간 할일 마감일로 들어가요)</span>
      </label>
      <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
        <button onClick={onDone}>취소</button>
        <button className="primary" disabled={!title.trim() || busy} onClick={() => void submit()}>
          {busy ? '올리는 중…' : '올리기'}
        </button>
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        올리면 볼 사람에게 알림이 가고, 각자 주간 할일 '📋 게시판' 칸에 '확인했어요' 를 누를 때까지 남아요.
      </p>
    </div>
  );
}

/** 공지사항 탭: 쓰기 · 검색 · 목록 (안 본 것 굵게 + 빨간 점) · 열기 */
export function NoticeBoard({ openId }: { openId?: string | null }) {
  const access = useAccess();
  const nameOf = useNameOf();
  const list = visibleNotices(useNotices(), { email: access.email, role: access.role, team: access.team });
  const [writing, setWriting] = useState(false);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(openId ?? null);
  if (writing) return <NoticeForm onDone={() => setWriting(false)} />;
  const cur = open ? list?.find((n) => n.id === open) : null;
  if (cur) return <NoticeView n={cur} onBack={() => setOpen(null)} />;
  const nq = q.trim().toLowerCase();
  const shown = (list ?? []).filter((n) => !nq || `${n.title} ${n.body} ${nameOf(n.authorEmail, n.authorName)} ${n.createdAt.slice(0, 10)}`.toLowerCase().includes(nq));
  const unread = (list ?? []).filter((n) => !isRead(n, access.email)).length;
  return (
    <div className="nt-board">
      <div className="nt-tools">
        <button className="primary" onClick={() => setWriting(true)}>
          ✏️ 공지사항 쓰기
        </button>
        <input className="search" placeholder="🔍 제목 · 내용 · 글쓴이" value={q} onChange={(e) => setQ(e.target.value)} />
        {unread > 0 && <span className="nt-unread small">안 본 공지 {unread}개</span>}
      </div>
      {list === null ? (
        <p className="muted small">불러오는 중…</p>
      ) : shown.length === 0 ? (
        <p className="muted small">{list.length ? '맞는 공지가 없어요.' : '아직 공지가 없어요. 처음으로 써 보세요!'}</p>
      ) : (
        <ul className="nt-list">
          {shown.map((n) => {
            const read = isRead(n, access.email);
            return (
              <li key={n.id}>
                <button className={`nt-row ${read ? '' : 'unread'}`} onClick={() => setOpen(n.id)}>
                  {!read && <i className="nt-dot" aria-label="안 봄" />}
                  <span className="nt-title">{n.title}</span>
                  <DueTag n={n} read={read} />
                  <span className="nt-meta muted small">
                    {nameOf(n.authorEmail, n.authorName)} · {when(n.createdAt).slice(0, 10)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** 주간 할일 '📋 게시판' 칸: 내가 아직 확인 안 한 공지 · 아직 참여 안 한 투표·설문 = 내 할일
 *  (직접 체크는 못 함 — 열어서 '확인했어요' / 참여해야 완료)
 *  이번 주(이후)에는 남은 것 전부 + 이번 주에 끝낸 것은 완료로 · 지난주에는 그 주에 끝낸 것만 */
export function NoticeTodo({ monday, thisMonday }: { monday: string; thisMonday: string }) {
  const access = useAccess();
  const nameOf = useNameOf();
  const list = visibleNotices(useNotices(), { email: access.email, role: access.role, team: access.team });
  const polls = usePolls();
  const [open, setOpen] = useState<string | null>(null);
  const [openPoll, setOpenPoll] = useState<string | null>(null);
  // 관리자 미리보기: 내가 올린 공지 · 투표도 다른 사람에게 보이는 모습 그대로 ('확인 전' · '참여 전')
  const isAdmin = !access.auditor && (access.role === 'admin' || access.role === null);
  const [pv, setPvState] = useState(() => {
    try {
      return localStorage.getItem('gd:ntPreview') === '1';
    } catch {
      return false;
    }
  });
  const setPv = (v: boolean) => {
    setPvState(v);
    try {
      localStorage.setItem('gd:ntPreview', v ? '1' : '0');
    } catch {
      /* 무시 */
    }
  };
  const preview = isAdmin && pv;
  if (!list) return null;
  const me = (access.email ?? '').toLowerCase() || 'local';
  const who = { email: access.email, role: access.role, team: access.team };
  const sunday = (() => {
    const d = new Date(`${monday}T00:00:00`);
    d.setDate(d.getDate() + 6);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  const inWeek = (iso?: string) => !!iso && iso.slice(0, 10) >= monday && iso.slice(0, 10) <= sunday;
  const authored = (n: Notice) => !!access.email && n.authorEmail?.toLowerCase() === access.email.toLowerCase();
  const mine = (n: Notice) => !preview && authored(n);
  // 미리보기: 내가 쓴 공지는 '확인 전' 으로 (쓴 사람은 원래 확인한 걸로 침)
  const readOf = (n: Notice) => (preview && authored(n) ? false : isRead(n, access.email));
  const rows = list
    .filter((n) => !mine(n))
    .filter((n) => (readOf(n) ? inWeek(n.readBy?.[me]) : monday >= thisMonday))
    .sort((a, b) => Number(readOf(a)) - Number(readOf(b)) || (a.due ?? '9').localeCompare(b.due ?? '9') || b.createdAt.localeCompare(a.createdAt));
  // 투표·설문: 참여할 사람인데 아직 안 한 것 (마감 전) · 이번 주에 참여한 것
  const pollAuthored = (p: Poll) => !!access.email && p.authorEmail?.toLowerCase() === access.email.toLowerCase();
  const pollMine = (p: Poll) => !preview && pollAuthored(p);
  const answered = (p: Poll) => (preview && pollAuthored(p) ? undefined : myResponse(p, access.email));
  const pollRows = (polls ?? [])
    .filter((p) => canSeePoll(p, who) && canVote(p, who) && !pollMine(p))
    .filter((p) => {
      const r = answered(p);
      return r ? inWeek(r.at) : isOpen(p) && monday >= thisMonday;
    })
    .sort((a, b) => Number(!!answered(a)) - Number(!!answered(b)) || (a.endsAt ?? '9').localeCompare(b.endsAt ?? '9'));
  // 관리자: 미리보기를 켤 수 있게 (내가 올린 게 있으면 칸을 보여줌)
  const hasMine = isAdmin && (list.some((n) => authored(n) && monday >= thisMonday) || (polls ?? []).some((p) => pollAuthored(p) && isOpen(p) && monday >= thisMonday));
  if (!rows.length && !pollRows.length && !hasMine) return null;
  const left = rows.filter((n) => !readOf(n)).length;
  const leftPoll = pollRows.filter((p) => !answered(p)).length;
  const cur = open ? list.find((n) => n.id === open) : null;
  const curPoll = openPoll ? (polls ?? []).find((p) => p.id === openPoll) : null;
  const endTxt = (p: Poll) => {
    if (!p.endsAt) return '';
    const d = new Date(p.endsAt);
    return `~${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}까지`;
  };
  return (
    <section className="card nt-todo">
      <div className="nt-todo-h">
        <b>📋 게시판</b>
        <span className="muted small">
          {left || leftPoll
            ? [left ? `확인 안 한 공지 ${left}개` : '', leftPoll ? `참여 안 한 투표·설문 ${leftPoll}개` : ''].filter(Boolean).join(' · ') + ' · 눌러서 확인 · 참여하면 완료돼요'
            : '이번 주 게시판 할 일을 다 했어요 ✓'}
        </span>
        {isAdmin && (
          <button className={`nt-pv ${preview ? 'on' : ''}`} onClick={() => setPv(!pv)} title="내가 올린 공지 · 투표도 다른 사람에게 보이는 모습으로 (관리자만)">
            👁 {preview ? '미리보기 중' : '미리보기'}
          </button>
        )}
        <a className="link small" href={`#/plaza?board=${!left && leftPoll ? 'vote' : 'notice'}`}>
          광장 게시판 ›
        </a>
      </div>
      {preview && <p className="nt-pv-note small">👁 다른 사람 화면 미리보기 — 내가 올린 공지 · 투표도 '확인 전 · 참여 전' 으로 보여요 (관리자에게만 보이는 버튼)</p>}
      <ul className="nt-todo-list">
        {rows.map((n) => {
          const read = readOf(n);
          return (
            <li key={n.id}>
              <button className={`nt-todo-row ${read ? 'done' : ''}`} onClick={() => setOpen(n.id)} title={read ? '확인 완료' : '눌러서 읽고 확인해요'}>
                <span className={`nt-todo-box ${read ? 'on' : ''}`} aria-hidden="true">
                  {read ? '✓' : ''}
                </span>
                <span className="nt-title">{n.title}</span>
                <DueTag n={n} read={read} />
                <span className="muted small">{nameOf(n.authorEmail, n.authorName)}</span>
                <span className={`nt-todo-state ${read ? 'ok' : ''}`}>{read ? '완료' : '확인 전'}</span>
              </button>
              <a className="nt-todo-go" href={`#/plaza?board=notice&id=${n.id}`} title="광장 게시판에서 보기">
                ↗
              </a>
            </li>
          );
        })}
        {pollRows.map((p) => {
          const done = !!answered(p);
          return (
            <li key={`p${p.id}`}>
              <button className={`nt-todo-row ${done ? 'done' : ''}`} onClick={() => setOpenPoll(p.id)} title={done ? '참여 완료' : '눌러서 참여해요'}>
                <span className={`nt-todo-box ${done ? 'on' : ''}`} aria-hidden="true">
                  {done ? '✓' : ''}
                </span>
                <span className="nt-title">
                  {p.kind === 'vote' ? '🗳' : '📝'} {p.title}
                </span>
                {p.endsAt && !done && <span className="nt-due">{endTxt(p)}</span>}
                <span className="muted small">{nameOf(p.authorEmail, p.authorName)}</span>
                <span className={`nt-todo-state ${done ? 'ok' : ''}`}>{done ? '참여 완료' : '참여 전'}</span>
              </button>
              <a className="nt-todo-go" href={`#/plaza?board=vote&id=${p.id}`} title="광장 게시판에서 보기">
                ↗
              </a>
            </li>
          );
        })}
      </ul>
      {curPoll && (
        <Modal title={curPoll.kind === 'vote' ? '🗳 투표' : '📝 설문'} onClose={() => setOpenPoll(null)} headExtra={<a className="link small" href={`#/plaza?board=vote&id=${curPoll.id}`}>광장 게시판에서 보기 ›</a>}>
          <PollView p={curPoll} />
        </Modal>
      )}
      {cur && (
        <Modal title="📢 공지사항" onClose={() => setOpen(null)} headExtra={<a className="link small" href={`#/plaza?board=notice&id=${cur.id}`}>광장 게시판에서 보기 ›</a>}>
          <NoticeView n={cur} onGo={() => setOpen(null)} />
        </Modal>
      )}
    </section>
  );
}

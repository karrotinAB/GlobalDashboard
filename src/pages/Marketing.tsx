// 📣 마케팅: 왼쪽 메뉴(콘텐츠 달력 · 프로젝트 · 크리에이터 · 인사이트 · 브랜드 가이드 · 미팅) + 이달 목표 / 오른쪽 내용
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useAccess } from '../components/AuthGate';
import { isToolAdmin } from '../components/ToolsMenu';
import { CHANNELS, channelOf, deleteMkt, MKT_OPEN, POST_STATUS, saveMkt, saveMktConfig, statusOf, useMkt, useMktConfig, type MktItem, type MktKind } from '../lib/marketing';

type Sec = 'pipeline' | 'projects' | 'creators' | 'insights' | 'brand' | 'meetings';
const NAV: { key: Sec; icon: string; label: string }[] = [
  { key: 'pipeline', icon: '📅', label: 'Content Pipeline' },
  { key: 'projects', icon: '📋', label: 'Projects' },
  { key: 'creators', icon: '👁️', label: 'Creators' },
  { key: 'insights', icon: '📊', label: 'Insights / Analytics' },
  { key: 'brand', icon: '🔖', label: 'Brand System (Guidelines)' },
  { key: 'meetings', icon: '🤝', label: 'Meetings' },
];
const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const md = (iso?: string) => (iso ? `${+iso.slice(5, 7)}.${+iso.slice(8, 10)}` : '');
const LS_SEC = 'gd:mktSec';

export default function Marketing() {
  const acc = useAccess();
  const admin = isToolAdmin(acc);
  const members = useMktConfig<{ emails?: string[] }>('members');
  const isMarketer = !!members?.emails?.includes(acc.email);
  const canSee = admin || (MKT_OPEN && isMarketer);
  const canEdit = canSee && !acc.auditor;
  const items = useMkt();
  const [sec, setSec] = useState<Sec>(() => {
    try {
      return (localStorage.getItem(LS_SEC) as Sec) || 'pipeline';
    } catch {
      return 'pipeline';
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(LS_SEC, sec);
    } catch {
      /* 기억 못 해도 괜찮음 */
    }
  }, [sec]);
  const [month, setMonth] = useState(() => isoOf(new Date()).slice(0, 7));
  const [edit, setEdit] = useState<(Partial<MktItem> & { kind: MktKind }) | null>(null);

  if (!canSee) return <div className="empty">마케팅 페이지는 아직 관리자만 볼 수 있어요.</div>;
  const list = items ?? [];
  const of = (k: MktKind) => list.filter((x) => x.kind === k);
  const save = async (it: Partial<MktItem> & { kind: MktKind }) => {
    if (!it.title?.trim()) return alert('제목을 써 주세요');
    await saveMkt({ ...it, title: it.title.trim() } as MktItem, acc.email);
    setEdit(null);
  };
  const del = async (id?: string) => {
    if (!id || !confirm('지울까요?')) return;
    await deleteMkt(id);
    setEdit(null);
  };

  return (
    <div className="mk">
      <aside className="mk-side">
        <h2 className="mk-h">Navigation</h2>
        <nav className="mk-nav">
          {NAV.map((n) => (
            <button key={n.key} className={sec === n.key ? 'on' : ''} onClick={() => setSec(n.key)}>
              <span aria-hidden="true">{n.icon}</span> <u>{n.label}</u>
            </button>
          ))}
        </nav>
        <Goals month={month} goals={of('goal').filter((g) => g.month === month)} canEdit={canEdit} by={acc.email} />
      </aside>

      <section className="mk-main">
        {sec === 'pipeline' && <Pipeline posts={of('post')} month={month} setMonth={setMonth} canEdit={canEdit} onEdit={setEdit} />}
        {sec === 'projects' && (
          <Table
            title="Projects"
            kind="project"
            rows={of('project')}
            cols={[
              ['title', '프로젝트'],
              ['status', '상태'],
              ['start', '시작'],
              ['end', '끝'],
              ['note', '메모'],
            ]}
            canEdit={canEdit}
            onEdit={setEdit}
          />
        )}
        {sec === 'creators' && (
          <Table
            title="Creators"
            kind="creator"
            rows={of('creator')}
            cols={[
              ['title', '이름'],
              ['handle', '계정'],
              ['channel', '채널'],
              ['contact', '연락처'],
              ['note', '메모'],
            ]}
            canEdit={canEdit}
            onEdit={setEdit}
          />
        )}
        {sec === 'meetings' && (
          <Table
            title="Meetings"
            kind="meeting"
            rows={of('meeting').sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))}
            cols={[
              ['date', '날짜'],
              ['title', '제목'],
              ['note', '내용'],
            ]}
            canEdit={canEdit}
            onEdit={setEdit}
          />
        )}
        {sec === 'insights' && <Insights posts={of('post')} month={month} setMonth={setMonth} />}
        {sec === 'brand' && <Brand canEdit={canEdit} />}
        {!items && <p className="muted small">불러오는 중…</p>}
      </section>

      {edit && <EditModal it={edit} posts={list} onChange={setEdit} onSave={() => save(edit)} onDelete={() => del(edit.id)} onClose={() => setEdit(null)} canEdit={canEdit} />}
    </div>
  );
}

/* ---------- 📅 콘텐츠 달력 ---------- */
function Pipeline({ posts, month, setMonth, canEdit, onEdit }: { posts: MktItem[]; month: string; setMonth: (m: string) => void; canEdit: boolean; onEdit: (it: Partial<MktItem> & { kind: MktKind }) => void }) {
  const [view, setView] = useState<'cal' | 'list'>('cal');
  const [dragId, setDragId] = useState<string | null>(null);
  const [overDay, setOverDay] = useState<string | null>(null);
  const today = isoOf(new Date());
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const start = new Date(y, m - 1, 1 - first.getDay()); // 일요일부터
  const weeks = Math.ceil((first.getDay() + new Date(y, m, 0).getDate()) / 7);
  const days = Array.from({ length: weeks * 7 }, (_, i) => isoOf(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
  const byDay = useMemo(() => {
    const mp = new Map<string, MktItem[]>();
    for (const p of posts) if (p.date) mp.set(p.date, [...(mp.get(p.date) ?? []), p]);
    return mp;
  }, [posts]);
  const move = (d: number) => {
    const t = new Date(y, m - 1 + d, 1);
    setMonth(`${t.getFullYear()}-${pad(t.getMonth() + 1)}`);
  };
  const drop = async (day: string) => {
    const p = posts.find((x) => x.id === dragId);
    setDragId(null);
    setOverDay(null);
    if (p && p.date !== day && canEdit) await saveMkt({ ...p, date: day }, '');
  };
  const monthPosts = posts.filter((p) => (p.date ?? '').startsWith(month)).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  const noDate = posts.filter((p) => !p.date);
  return (
    <>
      <h2 className="mk-h">Monthly SNS Planner</h2>
      <div className="mk-bar">
        <span className="mk-views">
          <button className={view === 'cal' ? 'on' : ''} onClick={() => setView('cal')}>
            📅 Calendar
          </button>
          <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>
            ☰ List
          </button>
        </span>
        {canEdit && (
          <button className="primary mk-new" onClick={() => onEdit({ kind: 'post', status: 'Idea', date: month === today.slice(0, 7) ? today : `${month}-01`, channels: [] })}>
            새로 만들기
          </button>
        )}
      </div>
      <div className="mk-month">
        <b>
          {y}년 {m}월
        </b>
        <span>
          <button className="link" onClick={() => move(-1)} aria-label="이전 달">
            ‹
          </button>
          <button className="link" onClick={() => setMonth(today.slice(0, 7))}>
            오늘
          </button>
          <button className="link" onClick={() => move(1)} aria-label="다음 달">
            ›
          </button>
        </span>
      </div>
      {view === 'cal' ? (
        <div className="mk-cal">
          {['일', '월', '화', '수', '목', '금', '토'].map((d) => (
            <div key={d} className="mk-dow">
              {d}
            </div>
          ))}
          {days.map((d, i) => {
            const out = !d.startsWith(month);
            const wk = i % 7 === 0 || i % 7 === 6;
            const dd = +d.slice(8, 10);
            return (
              <div
                key={d}
                className={`mk-day ${out ? 'out' : ''} ${wk ? 'wk' : ''} ${overDay === d ? 'over' : ''}`}
                onClick={() => canEdit && onEdit({ kind: 'post', status: 'Idea', date: d, channels: [] })}
                onDragOver={(e) => dragId && (e.preventDefault(), setOverDay(d))}
                onDragLeave={() => setOverDay((o) => (o === d ? null : o))}
                onDrop={() => void drop(d)}
                title={canEdit ? '빈 곳을 누르면 이 날 콘텐츠 추가 · 카드를 끌어다 놓으면 날짜 바꾸기' : undefined}
              >
                <span className={`mk-dnum ${d === today ? 'today' : ''}`}>{dd === 1 ? `${+d.slice(5, 7)}월 1일` : dd}</span>
                {(byDay.get(d) ?? []).map((p) => (
                  <PostCard key={p.id} p={p} draggable={canEdit} onDrag={setDragId} onOpen={() => onEdit(p)} />
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <table className="mk-table">
          <thead>
            <tr>
              <th>날짜</th>
              <th>제목</th>
              <th>상태</th>
              <th>채널</th>
              <th>크리에이터</th>
              <th>프로젝트</th>
            </tr>
          </thead>
          <tbody>
            {[...monthPosts, ...noDate].map((p) => (
              <tr key={p.id} onClick={() => onEdit(p)}>
                <td className="mono">{md(p.date) || '-'}</td>
                <td>
                  <b>{p.title}</b>
                </td>
                <td>
                  <StatusPill s={p.status} />
                </td>
                <td>
                  <Chans list={p.channels} />
                </td>
                <td>{p.creator}</td>
                <td>{p.project}</td>
              </tr>
            ))}
            {!monthPosts.length && !noDate.length && (
              <tr>
                <td colSpan={6} className="muted small">
                  이 달 콘텐츠가 없어요
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </>
  );
}

function StatusPill({ s }: { s?: string }) {
  const st = statusOf(s);
  return (
    <span className="mk-pill" style={{ background: st.color, color: st.ink }}>
      <i style={{ background: st.ink }} />
      {st.label}
    </span>
  );
}
function Chans({ list }: { list?: string[] }) {
  return (
    <span className="mk-chans">
      {(list ?? []).map((c) => {
        const ch = channelOf(c);
        return (
          <span key={c} className="mk-chan" style={{ background: ch.color, color: ch.ink }}>
            {c}
          </span>
        );
      })}
    </span>
  );
}
function PostCard({ p, draggable, onDrag, onOpen }: { p: MktItem; draggable: boolean; onDrag: (id: string | null) => void; onOpen: () => void }) {
  return (
    <div
      className="mk-card"
      draggable={draggable}
      onDragStart={() => onDrag(p.id)}
      onDragEnd={() => onDrag(null)}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      style={{ '--st': statusOf(p.status).ink } as CSSProperties}
    >
      <b className="mk-card-t">
        <i />
        {p.title}
      </b>
      <StatusPill s={p.status} />
      <Chans list={p.channels} />
    </div>
  );
}

/* ---------- 📋 목록형 (프로젝트 · 크리에이터 · 미팅) ---------- */
function Table({ title, kind, rows, cols, canEdit, onEdit }: { title: string; kind: MktKind; rows: MktItem[]; cols: [keyof MktItem, string][]; canEdit: boolean; onEdit: (it: Partial<MktItem> & { kind: MktKind }) => void }) {
  return (
    <>
      <h2 className="mk-h">{title}</h2>
      <div className="mk-bar">
        <span className="muted small">{rows.length}개</span>
        {canEdit && (
          <button className="primary mk-new" onClick={() => onEdit({ kind, ...(kind === 'meeting' ? { date: isoOf(new Date()) } : {}), ...(kind === 'project' ? { status: '준비' } : {}) })}>
            새로 만들기
          </button>
        )}
      </div>
      <table className="mk-table">
        <thead>
          <tr>
            {cols.map(([, l]) => (
              <th key={l}>{l}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} onClick={() => onEdit(r)}>
              {cols.map(([k]) => (
                <td key={k} className={k === 'note' ? 'mk-note' : ''}>
                  {k === 'title' ? <b>{r.title}</b> : k === 'date' || k === 'start' || k === 'end' ? md(r[k] as string) : String(r[k] ?? '')}
                </td>
              ))}
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={cols.length} className="muted small">
                아직 없어요{canEdit ? ' · 새로 만들기로 추가해 주세요' : ''}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
  );
}

/* ---------- 📊 인사이트 ---------- */
function Insights({ posts, month, setMonth }: { posts: MktItem[]; month: string; setMonth: (m: string) => void }) {
  const mine = posts.filter((p) => (p.date ?? '').startsWith(month));
  const bar = (label: string, n: number, max: number, color: string, ink: string) => (
    <div key={label} className="mk-ins-row">
      <span>{label}</span>
      <span className="mk-ins-bar">
        <i style={{ width: `${max ? (n / max) * 100 : 0}%`, background: color, borderColor: ink }} />
      </span>
      <b>{n}</b>
    </div>
  );
  const byS = POST_STATUS.map((s) => ({ s, n: mine.filter((p) => (p.status ?? 'Idea') === s.key).length }));
  const byC = CHANNELS.map((c) => ({ c, n: mine.filter((p) => p.channels?.includes(c.key)).length })).filter((x) => x.n);
  const maxS = Math.max(1, ...byS.map((x) => x.n));
  const maxC = Math.max(1, ...byC.map((x) => x.n));
  const posted = byS.find((x) => x.s.key === 'Posted')?.n ?? 0;
  return (
    <>
      <h2 className="mk-h">Insights / Analytics</h2>
      <div className="mk-bar">
        <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <span className="muted small">이 달 콘텐츠 {mine.length}개 · 올린 것 {posted}개</span>
      </div>
      <div className="mk-ins">
        <div className="mk-ins-card">
          <b>상태별</b>
          {byS.map(({ s, n }) => bar(s.label, n, maxS, s.color, s.ink))}
        </div>
        <div className="mk-ins-card">
          <b>채널별</b>
          {byC.length ? byC.map(({ c, n }) => bar(c.key, n, maxC, c.color, c.ink)) : <p className="muted small">아직 없어요</p>}
        </div>
      </div>
    </>
  );
}

/* ---------- 🔖 브랜드 가이드 ---------- */
function Brand({ canEdit }: { canEdit: boolean }) {
  const doc = useMktConfig<{ text?: string }>('brand');
  const [text, setText] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const cur = text ?? doc?.text ?? '';
  const dirty = text !== null && text !== (doc?.text ?? '');
  return (
    <>
      <h2 className="mk-h">Brand System (Guidelines)</h2>
      <div className="mk-bar">
        <span className="muted small">톤 · 색 · 글꼴 · 해시태그 · 하면 안 되는 것 등을 적어 두세요</span>
        {canEdit && (
          <button
            className="primary mk-new"
            disabled={!dirty}
            onClick={async () => {
              await saveMktConfig('brand', { text: cur });
              setText(null);
              setMsg('저장했어요');
              window.setTimeout(() => setMsg(''), 2000);
            }}
          >
            💾 저장
          </button>
        )}
      </div>
      {msg && <p className="muted small">✓ {msg}</p>}
      <textarea className="mk-brand" value={cur} readOnly={!canEdit} onChange={(e) => setText(e.target.value)} placeholder={'예)\n· 톤: 밝고 친근하게, 반말 X\n· 메인 색: #F7B6C2\n· 해시태그: #…'} />
    </>
  );
}

/* ---------- ✅ 이달 목표 ---------- */
function Goals({ month, goals, canEdit, by }: { month: string; goals: MktItem[]; canEdit: boolean; by: string }) {
  const [t, setT] = useState('');
  const add = async () => {
    if (!t.trim()) return;
    await saveMkt({ kind: 'goal', title: t.trim(), month, done: false }, by);
    setT('');
  };
  return (
    <div className="mk-goals">
      <h2 className="mk-h">Monthly Goals</h2>
      <p className="muted small">{+month.slice(5, 7)}월 목표</p>
      <ul>
        {goals.map((g) => (
          <li key={g.id} className={g.done ? 'done' : ''}>
            <label>
              <input type="checkbox" checked={!!g.done} disabled={!canEdit} onChange={() => void saveMkt({ ...g, done: !g.done }, by)} />
              {g.title}
            </label>
            {canEdit && (
              <button className="link small" onClick={() => confirm('지울까요?') && void deleteMkt(g.id)} aria-label="지우기">
                ✕
              </button>
            )}
          </li>
        ))}
        {!goals.length && <li className="muted small">아직 목표가 없어요</li>}
      </ul>
      {canEdit && (
        <div className="mk-goal-add">
          <input value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void add()} placeholder="+ 목표 추가 (Enter)" />
        </div>
      )}
    </div>
  );
}

/* ---------- ✏️ 고치기 창 ---------- */
function EditModal({ it, posts, onChange, onSave, onDelete, onClose, canEdit }: { it: Partial<MktItem> & { kind: MktKind }; posts: MktItem[]; onChange: (v: Partial<MktItem> & { kind: MktKind }) => void; onSave: () => void; onDelete: () => void; onClose: () => void; canEdit: boolean }) {
  const set = (p: Partial<MktItem>) => onChange({ ...it, ...p });
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const names = (k: MktKind) => [...new Set(posts.filter((x) => x.kind === k).map((x) => x.title))];
  const KIND: Record<MktKind, string> = { post: '콘텐츠', project: '프로젝트', creator: '크리에이터', meeting: '미팅', goal: '목표' };
  const f = (label: string, el: React.ReactNode) => (
    <label className="mk-f">
      <span>{label}</span>
      {el}
    </label>
  );
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal mk-modal" onClick={(e) => e.stopPropagation()}>
        <h3>
          {it.id ? '' : '새 '}
          {KIND[it.kind]}
        </h3>
        <fieldset disabled={!canEdit} className="mk-fs">
          {f(it.kind === 'creator' ? '이름' : '제목', <input autoFocus value={it.title ?? ''} onChange={(e) => set({ title: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && onSave()} />)}
          {it.kind === 'post' && (
            <>
              {f('날짜', <input type="date" value={it.date ?? ''} onChange={(e) => set({ date: e.target.value })} />)}
              {f(
                '상태',
                <span className="mk-opts">
                  {POST_STATUS.map((s) => (
                    <button type="button" key={s.key} className={`mk-pill ${it.status === s.key ? 'on' : ''}`} style={{ background: s.color, color: s.ink }} onClick={() => set({ status: s.key })}>
                      <i style={{ background: s.ink }} />
                      {s.label}
                    </button>
                  ))}
                </span>,
              )}
              {f(
                '채널',
                <span className="mk-opts">
                  {CHANNELS.map((c) => {
                    const on = it.channels?.includes(c.key);
                    return (
                      <button type="button" key={c.key} className={`mk-chan ${on ? 'on' : ''}`} style={{ background: c.color, color: c.ink }} onClick={() => set({ channels: on ? (it.channels ?? []).filter((x) => x !== c.key) : [...(it.channels ?? []), c.key] })}>
                        {on ? '✓ ' : ''}
                        {c.key}
                      </button>
                    );
                  })}
                </span>,
              )}
              {f(
                '크리에이터',
                <>
                  <input list="mk-creators" value={it.creator ?? ''} onChange={(e) => set({ creator: e.target.value })} />
                  <datalist id="mk-creators">
                    {names('creator').map((n) => (
                      <option key={n} value={n} />
                    ))}
                  </datalist>
                </>,
              )}
              {f(
                '프로젝트',
                <>
                  <input list="mk-projects" value={it.project ?? ''} onChange={(e) => set({ project: e.target.value })} />
                  <datalist id="mk-projects">
                    {names('project').map((n) => (
                      <option key={n} value={n} />
                    ))}
                  </datalist>
                </>,
              )}
              {f('링크', <input value={it.link ?? ''} onChange={(e) => set({ link: e.target.value })} placeholder="올린 게시물 · 참고 자료 주소" />)}
            </>
          )}
          {it.kind === 'project' && (
            <>
              {f(
                '상태',
                <select value={it.status ?? '준비'} onChange={(e) => set({ status: e.target.value })}>
                  {['준비', '진행', '끝'].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>,
              )}
              {f('시작', <input type="date" value={it.start ?? ''} onChange={(e) => set({ start: e.target.value })} />)}
              {f('끝', <input type="date" value={it.end ?? ''} onChange={(e) => set({ end: e.target.value })} />)}
            </>
          )}
          {it.kind === 'creator' && (
            <>
              {f('계정', <input value={it.handle ?? ''} onChange={(e) => set({ handle: e.target.value })} placeholder="@handle" />)}
              {f('채널', <input value={it.channel ?? ''} onChange={(e) => set({ channel: e.target.value })} placeholder="Instagram, Tiktok…" />)}
              {f('연락처', <input value={it.contact ?? ''} onChange={(e) => set({ contact: e.target.value })} />)}
            </>
          )}
          {it.kind === 'meeting' && f('날짜', <input type="date" value={it.date ?? ''} onChange={(e) => set({ date: e.target.value })} />)}
          {f(it.kind === 'meeting' ? '내용' : '메모', <textarea rows={it.kind === 'meeting' ? 8 : 3} value={it.note ?? ''} onChange={(e) => set({ note: e.target.value })} />)}
        </fieldset>
        {it.kind === 'post' && it.link && (
          <a href={it.link} target="_blank" rel="noreferrer" className="small">
            🔗 링크 열기
          </a>
        )}
        <div className="mk-actions">
          {canEdit && it.id && (
            <button className="danger" onClick={onDelete}>
              🗑 지우기
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button onClick={onClose}>{canEdit ? '취소' : '닫기'}</button>
          {canEdit && (
            <button className="primary" onClick={onSave}>
              저장
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

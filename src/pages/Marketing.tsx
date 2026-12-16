// 📣 마케팅: 왼쪽 메뉴(콘텐츠 달력 · 프로젝트 · 크리에이터 · 인사이트 · 브랜드 가이드 · 미팅) / 오른쪽 내용
//   달력 칸을 누르면 일정 추가: 업로드 · 미팅 · 촬영 · 이벤트 — 종류마다 쓰는 칸이 다름
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useAccess } from '../components/AuthGate';
import { isToolAdmin } from '../components/ToolsMenu';
import { deleteMkt, ETYPES, etypeOf, FORMATS, MKT_OPEN, PLATFORMS, saveMkt, saveMktConfig, tagOf, useMkt, useMktConfig, type MktItem, type MktKind } from '../lib/marketing';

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
        {sec === 'meetings' && <Meetings rows={of('post').filter((p) => p.etype === 'meeting')} onEdit={setEdit} />}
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
  return (
    <>
      <h2 className="mk-h">Marketing Schedule</h2>
      <div className="mk-month">
        <b>
          {y}년 {m}월
        </b>
        <span className="mk-legend">
          {ETYPES.map((t) => (
            <span key={t.key}>
              <i style={{ background: t.color }} />
              {t.label}
            </span>
          ))}
        </span>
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
              onClick={() => canEdit && onEdit({ kind: 'post', etype: 'upload', date: d })}
              onDragOver={(e) => dragId && (e.preventDefault(), setOverDay(d))}
              onDragLeave={() => setOverDay((o) => (o === d ? null : o))}
              onDrop={() => void drop(d)}
              title={canEdit ? '빈 곳을 누르면 이 날 일정 추가 · 카드를 끌어다 놓으면 날짜 바꾸기' : undefined}
            >
              <span className={`mk-dnum ${d === today ? 'today' : ''}`}>{dd === 1 ? `${+d.slice(5, 7)}월 1일` : dd}</span>
              {canEdit && <span className="mk-plus" aria-hidden="true">＋</span>}
              {(byDay.get(d) ?? []).map((p) => (
                <PostCard key={p.id} p={p} draggable={canEdit} onDrag={setDragId} onOpen={() => onEdit(p)} />
              ))}
            </div>
          );
        })}
      </div>
    </>
  );
}

function Tags({ list }: { list?: string[] }) {
  return (
    <span className="mk-chans">
      {(list ?? []).map((c) => {
        const t = tagOf(c);
        return (
          <span key={c} className="mk-chan" style={{ background: t.color, color: t.ink }}>
            {c}
          </span>
        );
      })}
    </span>
  );
}
/** 카드 아래 한 줄: 업로드 = 올림/예정 · 미팅 = 장소 · 촬영 = 장소 · 이벤트 = ~끝날 */
function Sub({ p }: { p: MktItem }) {
  const t = etypeOf(p.etype);
  const txt = p.etype === 'upload' ? (p.done ? '✓ 완료' : '예정') : p.etype === 'event' ? (p.end && p.end !== p.date ? `~${md(p.end)}` : '') : p.place || '';
  return (
    <span className={`mk-pill ${p.etype === 'upload' && p.done ? 'ok' : ''}`} style={{ '--t': t.color } as CSSProperties}>
      <i />
      {t.label}
      {txt && ` · ${txt}`}
    </span>
  );
}
function PostCard({ p, draggable, onDrag, onOpen }: { p: MktItem; draggable: boolean; onDrag: (id: string | null) => void; onOpen: () => void }) {
  return (
    <div
      className={`mk-card ${p.etype === 'upload' && p.done ? 'done' : ''}`}
      draggable={draggable}
      onDragStart={() => onDrag(p.id)}
      onDragEnd={() => onDrag(null)}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      style={{ '--t': etypeOf(p.etype).color } as CSSProperties}
    >
      <b className="mk-card-t">
        <i />
        {p.title}
      </b>
      <Sub p={p} />
      {!!p.formats?.length && <Tags list={p.formats} />}
      {!!p.platforms?.length && <Tags list={p.platforms} />}
    </div>
  );
}

/* ---------- 🤝 미팅 (달력의 미팅 일정) ---------- */
function Meetings({ rows, onEdit }: { rows: MktItem[]; onEdit: (it: MktItem) => void }) {
  const list = [...rows].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  return (
    <>
      <h2 className="mk-h">Meetings</h2>
      <p className="muted small">달력에서 '미팅'으로 넣은 일정이 모여요.</p>
      <table className="mk-table">
        <thead>
          <tr>
            <th>날짜</th>
            <th>제목</th>
            <th>참석자</th>
            <th>장소</th>
            <th>메모</th>
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.id} onClick={() => onEdit(r)}>
              <td className="mono">{md(r.date)}</td>
              <td>
                <b>{r.title}</b>
              </td>
              <td>{r.attendees}</td>
              <td>{r.place}</td>
              <td className="mk-note">{r.note}</td>
            </tr>
          ))}
          {!list.length && (
            <tr>
              <td colSpan={5} className="muted small">
                아직 미팅 일정이 없어요 · Content Pipeline 달력에서 날짜를 눌러 '미팅'으로 넣어 주세요
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </>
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
  const ups = mine.filter((p) => p.etype === 'upload');
  const bar = (label: string, n: number, max: number, color: string) => (
    <div key={label} className="mk-ins-row">
      <span>{label}</span>
      <span className="mk-ins-bar">
        <i style={{ width: `${max ? (n / max) * 100 : 0}%`, background: color }} />
      </span>
      <b>{n}</b>
    </div>
  );
  const byT = ETYPES.map((t) => ({ t, n: mine.filter((p) => (p.etype ?? 'upload') === t.key).length }));
  const byP = PLATFORMS.map((c) => ({ c, n: ups.filter((p) => p.platforms?.includes(c.key)).length }));
  const byF = FORMATS.map((c) => ({ c, n: ups.filter((p) => p.formats?.includes(c.key)).length }));
  const mx = (l: { n: number }[]) => Math.max(1, ...l.map((x) => x.n));
  const done = ups.filter((p) => p.done).length;
  return (
    <>
      <h2 className="mk-h">Insights / Analytics</h2>
      <div className="mk-bar">
        <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        <span className="muted small">
          이 달 일정 {mine.length}개 · 업로드 {done}/{ups.length} 완료
        </span>
      </div>
      <div className="mk-ins">
        <div className="mk-ins-card">
          <b>일정 종류</b>
          {byT.map(({ t, n }) => bar(t.label, n, mx(byT), t.color))}
        </div>
        <div className="mk-ins-card">
          <b>업로드 · 플랫폼</b>
          {byP.map(({ c, n }) => bar(c.key, n, mx(byP), c.ink))}
        </div>
        <div className="mk-ins-card">
          <b>업로드 · 형태</b>
          {byF.map(({ c, n }) => bar(c.key, n, mx(byF), c.ink))}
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

/* ---------- ✏️ 고치기 창 ---------- */
function Pick({ opts, value, onChange }: { opts: readonly { key: string; color: string; ink: string }[]; value?: string[]; onChange: (v: string[]) => void }) {
  return (
    <span className="mk-opts">
      {opts.map((c) => {
        const on = value?.includes(c.key);
        return (
          <button type="button" key={c.key} className={`mk-chan ${on ? 'on' : ''}`} style={{ background: c.color, color: c.ink }} onClick={() => onChange(on ? (value ?? []).filter((x) => x !== c.key) : [...(value ?? []), c.key])}>
            {on ? '✓ ' : ''}
            {c.key}
          </button>
        );
      })}
    </span>
  );
}

function EditModal({ it, posts, onChange, onSave, onDelete, onClose, canEdit }: { it: Partial<MktItem> & { kind: MktKind }; posts: MktItem[]; onChange: (v: Partial<MktItem> & { kind: MktKind }) => void; onSave: () => void; onDelete: () => void; onClose: () => void; canEdit: boolean }) {
  const set = (p: Partial<MktItem>) => onChange({ ...it, ...p });
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const names = (k: MktKind) => [...new Set(posts.filter((x) => x.kind === k).map((x) => x.title))];
  const KIND: Record<MktKind, string> = { post: '일정', project: '프로젝트', creator: '크리에이터', meeting: '미팅', goal: '목표' };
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
              {f(
                '일정',
                <span className="mk-opts">
                  {ETYPES.map((t) => (
                    <button type="button" key={t.key} className={`mk-type ${(it.etype ?? 'upload') === t.key ? 'on' : ''}`} style={{ '--t': t.color } as CSSProperties} onClick={() => set({ etype: t.key })}>
                      {t.icon} {t.label}
                    </button>
                  ))}
                </span>,
              )}
              {f(`${etypeOf(it.etype).label} 날짜`, <input type="date" value={it.date ?? ''} onChange={(e) => set({ date: e.target.value })} />)}
              {(it.etype ?? 'upload') === 'upload' && (
                <>
                  {f(
                    '업로드 여부',
                    <label className="mk-check">
                      <input type="checkbox" checked={!!it.done} onChange={(e) => set({ done: e.target.checked })} /> {it.done ? '올렸어요' : '아직 안 올림'}
                    </label>,
                  )}
                  {f('플랫폼', <Pick opts={PLATFORMS} value={it.platforms} onChange={(v) => set({ platforms: v })} />)}
                  {f('형태', <Pick opts={FORMATS} value={it.formats} onChange={(v) => set({ formats: v })} />)}
                  {f('링크', <input value={it.link ?? ''} onChange={(e) => set({ link: e.target.value })} placeholder="올린 게시물 주소" />)}
                </>
              )}
              {it.etype === 'meeting' && (
                <>
                  {f('참석자', <input value={it.attendees ?? ''} onChange={(e) => set({ attendees: e.target.value })} placeholder="예) 담당자 2명, 외부 에이전시" />)}
                  {f('장소', <input value={it.place ?? ''} onChange={(e) => set({ place: e.target.value })} placeholder="회의실 · 온라인 링크 등" />)}
                </>
              )}
              {it.etype === 'shoot' && (
                <>
                  {f(
                    '출연자',
                    <>
                      <input list="mk-creators" value={it.attendees ?? ''} onChange={(e) => set({ attendees: e.target.value })} placeholder="크리에이터 · 모델" />
                      <datalist id="mk-creators">
                        {names('creator').map((n) => (
                          <option key={n} value={n} />
                        ))}
                      </datalist>
                    </>,
                  )}
                  {f('장소', <input value={it.place ?? ''} onChange={(e) => set({ place: e.target.value })} />)}
                  {f('준비물', <input value={it.prep ?? ''} onChange={(e) => set({ prep: e.target.value })} placeholder="제품 · 소품 · 장비" />)}
                </>
              )}
              {it.etype === 'event' && (
                <>
                  {f('끝나는 날', <input type="date" value={it.end ?? ''} min={it.date} onChange={(e) => set({ end: e.target.value })} />)}
                  {f('플랫폼', <Pick opts={PLATFORMS} value={it.platforms} onChange={(v) => set({ platforms: v })} />)}
                </>
              )}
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
        {it.kind === 'post' && it.etype === 'upload' && it.link && (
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

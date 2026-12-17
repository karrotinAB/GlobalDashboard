// 📣 마케팅: 왼쪽 메뉴(콘텐츠 달력 · 프로젝트 · 크리에이터 · 인사이트 · 브랜드 가이드 · 미팅) / 오른쪽 내용
//   달력 칸을 누르면 일정 추가: 업로드 · 미팅 · 촬영 · 이벤트 — 종류마다 쓰는 칸이 다름
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useAccess } from '../components/AuthGate';
import { isToolAdmin } from '../components/ToolsMenu';
import { deleteMkt, ETYPES, etypeOf, FORMATS, MKT_OPEN, PLATFORMS, saveMkt, tagOf, useMkt, useMktConfig, type MktItem, type MktKind } from '../lib/marketing';
import { useNameOf } from '../components/AddressBook';
import MktInsights, { CREATOR_TABLES } from '../components/MktInsights';
import MktBrand from '../components/MktBrand';
import MktCalImport from '../components/MktCalImport';
import { htmlOf, RichEdit, RichView, textOfHtml } from '../components/MktRich';
import { MktTableBox } from '../components/MktTable';

type Sec = 'pipeline' | 'projects' | 'creators' | 'insights' | 'brand' | 'meetings';
const NAV: { key: Sec; icon: string; label: string }[] = [
  { key: 'pipeline', icon: '📅', label: 'Content Pipeline' },
  { key: 'projects', icon: '📋', label: 'Projects' },
  { key: 'creators', icon: '👁️', label: 'Creators' },
  { key: 'insights', icon: '📊', label: 'Insights / Analytics' },
  { key: 'brand', icon: '🔖', label: 'Brand System (Guidelines)' },
  { key: 'meetings', icon: '🤝', label: 'Meetings' },
];
// 메뉴 아이콘: 이모지 대신 한 가지 색 선 아이콘
const ICON_PATH: Record<Sec, string> = {
  pipeline: 'M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5zM4 10h16M8.5 3v4M15.5 3v4',
  projects: 'M4 5h5v14H4zM10.5 5h5v9h-5zM17 5h3v6h-3z',
  creators: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5M16 4.5a3.2 3.2 0 0 1 0 6.2M18 14.8c1.9.7 3.1 2.5 3.5 5.2',
  insights: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3',
  brand: 'M6 3.5h12v17l-6-4-6 4z',
  meetings: 'M4 5.5h16v10H9l-5 4z',
};
function NavIcon({ k }: { k: Sec }) {
  return (
    <svg className="mk-ic" viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICON_PATH[k]} />
    </svg>
  );
}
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
  const nameOf = useNameOf();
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

  if (!canSee) return <div className="empty">마케팅 페이지는 관리자와 마케팅 담당자만 볼 수 있어요.</div>;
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
              <NavIcon k={n.key} /> <u>{n.label}</u>
            </button>
          ))}
        </nav>
      </aside>

      <section className="mk-main">
        {sec === 'pipeline' && <Pipeline posts={of('post')} projects={of('project')} month={month} setMonth={setMonth} canEdit={canEdit} onEdit={setEdit} canImport={admin && !acc.auditor} me={acc.email} />}
        {sec === 'projects' && (
          <Projects rows={of('project')} posts={list} canEdit={canEdit} me={acc.email} />
        )}
        {sec === 'creators' && <Creators canEdit={canEdit} by={acc.email} />}
        {sec === 'meetings' && <Meetings rows={of('post').filter((p) => p.etype === 'meeting')} canEdit={canEdit} me={acc.email} />}
        {sec === 'insights' && <MktInsights items={of('insight')} canEdit={canEdit} me={acc.email} myName={nameOf(acc.email) || acc.accountName || ''} />}
        {sec === 'brand' && <BrandBox items={of('guide')} canEdit={canEdit} me={acc.email} myName={nameOf(acc.email) || acc.accountName || ''} />}
        {!items && <p className="muted small">불러오는 중…</p>}
      </section>

      {edit && <EditModal it={edit} posts={list} onChange={setEdit} onSave={() => save(edit)} onDelete={() => del(edit.id)} onClose={() => setEdit(null)} canEdit={canEdit} />}
    </div>
  );
}

/* ---------- 📅 콘텐츠 달력 ---------- */
function Pipeline({ posts, projects, month, setMonth, canEdit, onEdit, canImport, me }: { posts: MktItem[]; projects: MktItem[]; month: string; setMonth: (m: string) => void; canEdit: boolean; onEdit: (it: Partial<MktItem> & { kind: MktKind }) => void; canImport: boolean; me: string }) {
  const [importing, setImporting] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overDay, setOverDay] = useState<string | null>(null);
  const today = isoOf(new Date());
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const start = new Date(y, m - 1, 1 - first.getDay()); // 일요일부터
  const weeks = Math.ceil((first.getDay() + new Date(y, m, 0).getDate()) / 7);
  const days = Array.from({ length: weeks * 7 }, (_, i) => isoOf(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
  const byDay = useMemo(() => {
    // 기간 일정(이벤트 · 끝나는 날 있음)은 끝나는 날까지 날마다 띠로 — 기간 것을 위에, 먼저 시작한 순으로 (띠 줄이 맞게)
    const mp = new Map<string, { p: MktItem; cont: boolean; last: boolean }[]>();
    const push = (d: string, x: { p: MktItem; cont: boolean; last: boolean }) => mp.set(d, [...(mp.get(d) ?? []), x]);
    for (const p of posts) {
      if (!p.date) continue;
      const multi = !!p.end && p.end > p.date;
      push(p.date, { p, cont: false, last: !multi });
      if (!multi) continue;
      const [yy, mm, dd] = p.date.split('-').map(Number);
      for (let i = 1; i < 400; i++) {
        const d = isoOf(new Date(yy, mm - 1, dd + i));
        if (d > p.end!) break;
        push(d, { p, cont: true, last: d === p.end });
      }
    }
    const span = (x: { p: MktItem }) => (x.p.end && x.p.end > (x.p.date ?? '') ? 0 : 1);
    for (const l of mp.values()) l.sort((a, b) => span(a) - span(b) || (a.p.date ?? '').localeCompare(b.p.date ?? '') || (a.p.id < b.p.id ? -1 : 1));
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
      {canImport && (
        <div className="mkci-open">
          <button className="link small" onClick={() => setImporting(true)} title="관리자에게만 보여요">
            📥 예전 기록 CSV로 넣기
          </button>
        </div>
      )}
      {importing && <MktCalImport me={me} projects={projects} onClose={() => setImporting(false)} />}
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
              {(byDay.get(d) ?? []).map(({ p, cont, last }) =>
                cont ? (
                  <button
                    key={p.id}
                    className={`mk-span ${last ? 'last' : ''} ${i % 7 === 0 ? 'wk0' : ''}`}
                    style={{ '--t': etypeOf(p.etype).color } as CSSProperties}
                    onClick={(e) => (e.stopPropagation(), onEdit(p))}
                    title={`${p.title} (${md(p.date)} ~ ${md(p.end)})`}
                  >
                    {i % 7 === 0 || dd === 1 ? p.title : ''}
                    {last && <small>~{md(p.end)}</small>}
                  </button>
                ) : (
                  <PostCard key={p.id} p={p} project={projects.find((x) => x.id === p.project)?.title} draggable={canEdit} onDrag={setDragId} onOpen={() => onEdit(p)} />
                ),
              )}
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
// 업로드: 날짜가 오늘보다 앞이면 올린 걸로 봄 (체크 안 했어도)
const pastDay = (d?: string) => !!d && d < isoOf(new Date());
const uploaded = (p: Partial<MktItem>) => !!p.done || pastDay(p.date);
function Sub({ p }: { p: MktItem }) {
  const t = etypeOf(p.etype);
  const txt = p.etype === 'upload' ? (uploaded(p) ? '✓ 완료' : '예정') : p.etype === 'event' ? (p.end && p.end !== p.date ? `~${md(p.end)}` : '') : p.place || '';
  return (
    <span className={`mk-pill ${p.etype === 'upload' && uploaded(p) ? 'ok' : ''}`} style={{ '--t': t.color } as CSSProperties}>
      <i />
      {t.label}
      {txt && ` · ${txt}`}
    </span>
  );
}
function PostCard({ p, project, draggable, onDrag, onOpen }: { p: MktItem; project?: string; draggable: boolean; onDrag: (id: string | null) => void; onOpen: () => void }) {
  return (
    <div
      className={`mk-card ${p.etype === 'upload' && uploaded(p) ? 'done' : ''}`}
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
      {project && <span className="mk-proj">▦ {project}</span>}
    </div>
  );
}

/* ---------- 🤝 미팅 (달력의 미팅 일정) ---------- */
function Meetings({ rows, canEdit, me }: { rows: MktItem[]; canEdit: boolean; me: string }) {
  const nameOf = useNameOf();
  const list = [...rows].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || (b.at ?? '').localeCompare(a.at ?? ''));
  const [sel, setSel] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<MktItem> | null>(null);
  const [q, setQ] = useState('');
  const [resetN, setResetN] = useState(0); // 되돌리기 · 새 회의록이면 편집기 내용을 다시 넣음
  const [editing, setEditing] = useState(false); // 저장된 회의록은 읽기 화면 · ✏️ 수정을 눌러야 편집
  const cur = draft ?? list.find((r) => r.id === (sel ?? list[0]?.id)) ?? null;
  const ql = q.trim().toLowerCase();
  const shown = ql ? list.filter((r) => `${r.title} ${r.attendees ?? ''} ${r.place ?? ''} ${r.body ?? ''} ${textOfHtml(r.bodyHtml)} ${r.note ?? ''}`.toLowerCase().includes(ql)) : list;
  const dirty = !!draft;
  const pick = (id: string) => {
    if (dirty && !confirm('고친 내용을 저장하지 않고 넘어갈까요?')) return;
    setDraft(null);
    setSel(id);
    setEditing(false);
  };
  const set = (p: Partial<MktItem>) => setDraft({ ...(cur ?? {}), ...p });
  const save = async () => {
    if (!draft) return;
    const id = await saveMkt({ ...draft, kind: 'post', etype: 'meeting', title: (draft.title ?? '').trim() || '제목 없는 미팅' } as MktItem, me);
    setDraft(null);
    setSel(id);
    setEditing(false);
    setResetN((n) => n + 1);
  };
  const add = () => {
    if (dirty && !confirm('고친 내용을 저장하지 않고 넘어갈까요?')) return;
    setDraft({ kind: 'post', etype: 'meeting', date: new Date().toLocaleDateString('sv-SE'), title: '', bodyHtml: '' });
    setResetN((n) => n + 1);
    setEditing(true);
  };
  const cancel = () => {
    if (dirty && !confirm('고친 내용을 버릴까요?')) return;
    setDraft(null);
    setResetN((n) => n + 1);
    setEditing(false);
  };
  const isEdit = canEdit && !!cur && (editing || !cur.id);
  return (
    <>
      <h2 className="mk-h">Meetings</h2>
      <div className="mkm2">
        <aside className="mkm2-list">
          <div className="mkm2-tools">
            <input className="mkt-q" placeholder="🔍 회의록 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
            {canEdit && (
              <button className="primary mk-new" onClick={add}>
                ＋ 회의록
              </button>
            )}
          </div>
          {shown.map((r) => (
            <button key={r.id} className={`mkm2-item ${cur?.id === r.id && !(draft && !draft.id) ? 'on' : ''}`} onClick={() => pick(r.id)}>
              <span className="mkm2-d">{md(r.date)}</span>
              <b>{r.title || '제목 없음'}</b>
              <small className="muted">{[r.attendees, r.place].filter(Boolean).join(' · ') || (r.body?.trim() || textOfHtml(r.bodyHtml).trim() ? '' : '아직 내용 없음')}</small>
            </button>
          ))}
          {!shown.length && <p className="muted small">{ql ? '찾는 회의록이 없어요' : '아직 회의록이 없어요'}</p>}
        </aside>
        <article className="mkm2-doc">
          {!cur ? (
            <p className="muted">왼쪽에서 미팅을 고르거나 ＋ 회의록으로 새로 써 주세요. 달력에 '미팅'으로 넣은 일정도 여기 모여요.</p>
          ) : isEdit ? (
            <>
              <input className="mkm2-title" value={cur.title ?? ''} onChange={(e) => set({ title: e.target.value })} placeholder="미팅 제목" />
              <div className="mkm2-meta">
                <label>
                  <span>날짜</span>
                  <input type="date" value={cur.date ?? ''} onChange={(e) => set({ date: e.target.value })} />
                </label>
                <label>
                  <span>참석자</span>
                  <input value={cur.attendees ?? ''} onChange={(e) => set({ attendees: e.target.value })} placeholder="누가 왔나요" />
                </label>
                <label>
                  <span>장소</span>
                  <input value={cur.place ?? ''} onChange={(e) => set({ place: e.target.value })} placeholder="회의실 · 온라인" />
                </label>
              </div>
              <RichEdit docKey={`${cur.id ?? 'new'}-${resetN}`} value={htmlOf(cur)} onChange={(bodyHtml) => set({ bodyHtml })} placeholder="회의 내용을 적거나 노션에서 복사해 붙여 주세요" />
              <div className="mkm2-foot">
                <span className="muted small">{cur.id ? `${nameOf(cur.createdBy) || ''} · 달력에도 보여요` : '저장하면 달력에도 미팅으로 들어가요'}</span>
                <span style={{ flex: 1 }} />
                <button onClick={cancel}>{cur.id ? '취소' : '안 쓰기'}</button>
                <button className="primary mk-new" disabled={!dirty} onClick={() => void save()}>
                  💾 저장
                </button>
              </div>
            </>
          ) : (
            <div className="mkp">
              <div className="mkp-top">
                <span className="mkp-kicker">Meeting Notes</span>
                {canEdit && (
                  <button className="mkp-edit" onClick={() => (setEditing(true), setResetN((n) => n + 1))}>
                    ✏️ 수정
                  </button>
                )}
              </div>
              <h1 className="mkp-title">{cur.title || '제목 없는 미팅'}</h1>
              <dl className="mkp-meta">
                <div>
                  <dt>날짜</dt>
                  <dd>{cur.date ? `${cur.date.replace(/-/g, '. ')} (${'일월화수목금토'[new Date(cur.date + 'T00:00').getDay()]})` : '—'}</dd>
                </div>
                {cur.attendees && (
                  <div>
                    <dt>참석자</dt>
                    <dd>{cur.attendees}</dd>
                  </div>
                )}
                {cur.place && (
                  <div>
                    <dt>장소</dt>
                    <dd>{cur.place}</dd>
                  </div>
                )}
                {cur.createdBy && (
                  <div>
                    <dt>쓴 사람</dt>
                    <dd>{nameOf(cur.createdBy)}</dd>
                  </div>
                )}
              </dl>
              {textOfHtml(htmlOf(cur)).trim() ? <RichView html={htmlOf(cur)} /> : <p className="muted">아직 내용이 없어요{canEdit ? ' — ✏️ 수정을 눌러 적어 주세요' : ''}</p>}
            </div>
          )}
        </article>
      </div>
    </>
  );
}

/* ---------- ▦ Projects: 왼쪽 목록 · 오른쪽 문서 (Meetings 와 같은 모양) ---------- */
const PJ_ST = ['준비', '진행', '끝'] as const;
function Projects({ rows, posts, canEdit, me }: { rows: MktItem[]; posts: MktItem[]; canEdit: boolean; me: string }) {
  const nameOf = useNameOf();
  const stRank = (x: MktItem) => (x.status === '진행' ? 0 : x.status === '끝' ? 2 : 1);
  const list = [...rows].sort((a, b) => stRank(a) - stRank(b) || (b.start ?? '').localeCompare(a.start ?? '') || (a.title ?? '').localeCompare(b.title ?? ''));
  const [sel, setSel] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<MktItem> | null>(null);
  const [q, setQ] = useState('');
  const [resetN, setResetN] = useState(0);
  const [editing, setEditing] = useState(false);
  const cur = draft ?? list.find((r) => r.id === (sel ?? list[0]?.id)) ?? null;
  const ql = q.trim().toLowerCase();
  const shown = ql ? list.filter((r) => `${r.title} ${r.status ?? ''} ${r.note ?? ''} ${textOfHtml(r.bodyHtml)}`.toLowerCase().includes(ql)) : list;
  const dirty = !!draft;
  const pick = (id: string) => {
    if (dirty && !confirm('고친 내용을 저장하지 않고 넘어갈까요?')) return;
    setDraft(null);
    setSel(id);
    setEditing(false);
  };
  const set = (p: Partial<MktItem>) => setDraft({ ...(cur ?? {}), ...p });
  const save = async () => {
    if (!draft) return;
    const id = await saveMkt({ ...draft, kind: 'project', status: draft.status || '준비', title: (draft.title ?? '').trim() || '이름 없는 프로젝트' } as MktItem, me);
    setDraft(null);
    setSel(id);
    setEditing(false);
    setResetN((n) => n + 1);
  };
  const add = () => {
    if (dirty && !confirm('고친 내용을 저장하지 않고 넘어갈까요?')) return;
    setDraft({ kind: 'project', status: '준비', start: isoOf(new Date()), title: '', bodyHtml: '' });
    setResetN((n) => n + 1);
    setEditing(true);
  };
  const cancel = () => {
    if (dirty && !confirm('고친 내용을 버릴까요?')) return;
    setDraft(null);
    setResetN((n) => n + 1);
    setEditing(false);
  };
  const remove = async () => {
    if (!cur?.id || !confirm(`'${cur.title}' 프로젝트를 지울까요? (연결된 일정은 남아요)`)) return;
    await deleteMkt(cur.id);
    setDraft(null);
    setSel(null);
    setEditing(false);
  };
  const isEdit = canEdit && !!cur && (editing || !cur.id);
  const period = (x: Partial<MktItem>) => [x.start, x.end].filter(Boolean).map((d) => d!.replace(/-/g, '.')).join(' ~ ');
  const linked = cur?.id ? posts.filter((x) => x.kind === 'post' && x.project === cur.id).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '')) : [];
  const body = (x: Partial<MktItem>) => (x.bodyHtml != null ? x.bodyHtml : htmlOf({ ...x, body: x.body ?? x.note } as MktItem));
  return (
    <>
      <h2 className="mk-h">Projects</h2>
      <div className="mkm2">
        <aside className="mkm2-list">
          <div className="mkm2-tools">
            <input className="mkt-q" placeholder="🔍 프로젝트 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
            {canEdit && (
              <button className="primary mk-new" onClick={add}>
                ＋ 프로젝트
              </button>
            )}
          </div>
          {shown.map((r) => (
            <button key={r.id} className={`mkm2-item ${cur?.id === r.id && !(draft && !draft.id) ? 'on' : ''}`} onClick={() => pick(r.id)}>
              <span className={`mkpj-st st-${PJ_ST.indexOf((r.status ?? '준비') as (typeof PJ_ST)[number])}`}>{r.status || '준비'}</span>
              <b>{r.title || '이름 없음'}</b>
              <small className="muted">{period(r)}</small>
            </button>
          ))}
          {!shown.length && <p className="muted small">{ql ? '찾는 프로젝트가 없어요' : '아직 프로젝트가 없어요'}</p>}
        </aside>
        <article className="mkm2-doc">
          {!cur ? (
            <p className="muted">왼쪽에서 프로젝트를 고르거나 ＋ 프로젝트로 새로 만들어 주세요.</p>
          ) : isEdit ? (
            <>
              <input className="mkm2-title" value={cur.title ?? ''} onChange={(e) => set({ title: e.target.value })} placeholder="프로젝트 이름" />
              <div className="mkm2-meta">
                <label>
                  <span>상태</span>
                  <select value={cur.status ?? '준비'} onChange={(e) => set({ status: e.target.value })}>
                    {PJ_ST.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>시작</span>
                  <input type="date" value={cur.start ?? ''} onChange={(e) => set({ start: e.target.value })} />
                </label>
                <label>
                  <span>끝</span>
                  <input type="date" value={cur.end ?? ''} min={cur.start} onChange={(e) => set({ end: e.target.value })} />
                </label>
              </div>
              <RichEdit docKey={`pj-${cur.id ?? 'new'}-${resetN}`} value={body(cur)} onChange={(bodyHtml) => set({ bodyHtml })} placeholder="목표 · 진행 상황 · 할 일을 적거나 노션에서 복사해 붙여 주세요" />
              <div className="mkm2-foot">
                {cur.id && (
                  <button className="link danger small" onClick={() => void remove()}>
                    🗑 지우기
                  </button>
                )}
                <span style={{ flex: 1 }} />
                <button onClick={cancel}>{cur.id ? '취소' : '안 만들기'}</button>
                <button className="primary mk-new" disabled={!dirty} onClick={() => void save()}>
                  💾 저장
                </button>
              </div>
            </>
          ) : (
            <div className="mkp">
              <div className="mkp-top">
                <span className="mkp-kicker">Project</span>
                {canEdit && (
                  <button className="mkp-edit" onClick={() => (setEditing(true), setResetN((n) => n + 1))}>
                    ✏️ 수정
                  </button>
                )}
              </div>
              <h1 className="mkp-title">{cur.title || '이름 없는 프로젝트'}</h1>
              <dl className="mkp-meta">
                <div>
                  <dt>상태</dt>
                  <dd>
                    <span className={`mkpj-st st-${PJ_ST.indexOf((cur.status ?? '준비') as (typeof PJ_ST)[number])}`}>{cur.status || '준비'}</span>
                  </dd>
                </div>
                <div>
                  <dt>기간</dt>
                  <dd>{period(cur) || '—'}</dd>
                </div>
                {cur.createdBy && (
                  <div>
                    <dt>만든 사람</dt>
                    <dd>{nameOf(cur.createdBy)}</dd>
                  </div>
                )}
              </dl>
              {textOfHtml(body(cur)).trim() ? <RichView html={body(cur)} /> : <p className="muted">아직 내용이 없어요{canEdit ? ' — ✏️ 수정을 눌러 적어 주세요' : ''}</p>}
              <h3 className="mkpj-h">연결된 일정 {linked.length > 0 && <small>{linked.length}</small>}</h3>
              {linked.length ? (
                <ul className="mk-linked">
                  {linked.map((x) => (
                    <li key={x.id} style={{ '--t': etypeOf(x.etype).color } as CSSProperties}>
                      <i />
                      <span className="mono">{md(x.date)}</span> {x.title}
                      {x.etype === 'upload' && uploaded(x) ? ' ✓' : ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">아직 없어요 — 달력 일정에서 이 프로젝트를 고르면 여기 모여요</p>
              )}
            </div>
          )}
        </article>
      </div>
    </>
  );
}

function Creators({ canEdit, by }: { canEdit: boolean; by: string }) {
  const [tab, setTab] = useState(CREATOR_TABLES[0].id);
  const cur = CREATOR_TABLES.find((c) => c.id === tab)!;
  return (
    <>
      <h2 className="mk-h">Creators</h2>
      <div className="mkc-tabs">
        {CREATOR_TABLES.map((c, i) => (
          <button key={c.id} className={tab === c.id ? 'on' : ''} onClick={() => setTab(c.id)}>
            <span>{i === 0 ? '🌐' : '🚀'}</span>
            <b>{c.label}</b>
            <small>{c.file}.csv</small>
          </button>
        ))}
      </div>
      <MktTableBox key={cur.id} id={cur.id} name={cur.file} canEdit={canEdit} by={by} />
    </>
  );
}

/* ---------- 🔖 브랜드 가이드 ---------- */
function BrandBox(p: { items: MktItem[]; canEdit: boolean; me: string; myName: string }) {
  const doc = useMktConfig<{ text?: string }>('brand');
  return <MktBrand {...p} oldText={doc?.text} />;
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
  // 저장된 일정은 읽기 좋은 보기부터 — ✏️ 수정을 눌러야 고침
  const [viewOnly, setViewOnly] = useState(() => it.kind === 'post' && !!it.id);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const names = (k: MktKind) => [...new Set(posts.filter((x) => x.kind === k).map((x) => x.title))];
  const KIND: Record<MktKind, string> = { guide: '가이드', insight: '자료', post: '일정', project: '프로젝트', creator: '크리에이터', meeting: '미팅', goal: '목표' };
  const f = (label: string, el: React.ReactNode) => (
    <label className="mk-f">
      <span>{label}</span>
      {el}
    </label>
  );
  if (viewOnly) {
    const pj = posts.find((x) => x.id === it.project);
    return (
      <div className="modal-backdrop" onClick={onClose}>
        <div className="modal mk-modal mk-view" onClick={(e) => e.stopPropagation()}>
          <div className="mk-view-top">
            <Sub p={it as MktItem} />
            <span className="mk-view-date">
              {it.date?.replace(/-/g, '.')}
              {it.end && it.end !== it.date ? ` ~ ${it.end.replace(/-/g, '.')}` : ''}
            </span>
          </div>
          <h3 className="mk-view-t">{it.title}</h3>
          <div className="mk-view-tags">
            {!!it.platforms?.length && <Tags list={it.platforms} />}
            {!!it.formats?.length && <Tags list={it.formats} />}
            {pj && <span className="mk-proj">▦ {pj.title}</span>}
            {(it.etype ?? 'upload') === 'upload' && <span className={`mk-view-st ${uploaded(it as MktItem) ? 'on' : ''}`}>{uploaded(it as MktItem) ? '✓ 업로드 완료' : '아직 안 올림'}</span>}
          </div>
          {(it.attendees || it.place || it.prep) && (
            <dl className="mk-view-meta">
              {it.attendees && (
                <div>
                  <dt>참석자</dt>
                  <dd>{it.attendees}</dd>
                </div>
              )}
              {it.place && (
                <div>
                  <dt>장소</dt>
                  <dd>{it.place}</dd>
                </div>
              )}
              {it.prep && (
                <div>
                  <dt>준비물</dt>
                  <dd>{it.prep}</dd>
                </div>
              )}
            </dl>
          )}
          {it.link && (
            <a className="mk-view-link" href={it.link} target="_blank" rel="noreferrer">
              🔗 {it.link.replace(/^https?:\/\/(www\.)?/, '')}
            </a>
          )}
          {it.note ? (
            <div className="mk-view-note">
              <button className="link small mk-view-copy" onClick={() => void navigator.clipboard?.writeText(it.note ?? '')} title="메모 글 복사">
                📋 복사
              </button>
              {it.note}
            </div>
          ) : (
            <p className="muted small">메모 없음</p>
          )}
          <div className="mk-actions">
            <span style={{ flex: 1 }} />
            <button onClick={onClose}>닫기</button>
            {canEdit && (
              <button className="primary mk-new" onClick={() => setViewOnly(false)}>
                ✏️ 수정
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal mk-modal ${it.kind === 'post' ? 'mk-modal-wide' : ''}`} onClick={(e) => e.stopPropagation()}>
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
              {f(
                '프로젝트',
                <select value={it.project ?? ''} onChange={(e) => set({ project: e.target.value || undefined })}>
                  <option value="">— 연결 안 함 —</option>
                  {posts
                    .filter((x) => x.kind === 'project')
                    .sort((a, b) => (a.status === '끝' ? 1 : 0) - (b.status === '끝' ? 1 : 0) || (b.start ?? '').localeCompare(a.start ?? ''))
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.title}
                        {x.status ? ` · ${x.status}` : ''}
                      </option>
                    ))}
                </select>,
              )}
              {(it.etype ?? 'upload') === 'upload' && (
                <>
                  {f(
                    '업로드 여부',
                    <label className="mk-check">
                      <input type="checkbox" checked={uploaded(it)} disabled={pastDay(it.date)} onChange={(e) => set({ done: e.target.checked })} /> {pastDay(it.date) ? '올렸어요 (지난 날짜라 자동 완료)' : it.done ? '올렸어요' : '아직 안 올림'}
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
              {it.id &&
                f(
                  '연결된 일정',
                  (() => {
                    const linked = posts.filter((x) => x.kind === 'post' && x.project === it.id).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
                    return linked.length ? (
                      <ul className="mk-linked">
                        {linked.map((x) => (
                          <li key={x.id} style={{ '--t': etypeOf(x.etype).color } as CSSProperties}>
                            <i />
                            <span className="mono">{md(x.date)}</span> {x.title}
                            {x.etype === 'upload' && uploaded(x) ? ' ✓' : ''}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="muted small">아직 없어요 — 달력 일정에서 이 프로젝트를 고르면 여기 모여요</span>
                    );
                  })(),
                )}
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
          {f(it.kind === 'meeting' ? '내용' : '메모', <textarea rows={it.kind === 'meeting' || it.kind === 'post' ? 9 : 3} value={it.note ?? ''} onChange={(e) => set({ note: e.target.value })} />)}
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

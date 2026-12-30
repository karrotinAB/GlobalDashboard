// Compliance (#/compliance) — 대시보드와 같은 사이트지만 따로 된 사이트처럼 (상단 메뉴 · 커버 없음)
//  미승인 작업지시서(최근 1달)의 제품코드마다: 수정 필요 없음 / 수정 필요함(+항목 · 내용) · 매대별로 예시가 쌓임 · 넘기기
import { useMemo, useState } from 'react';
import { DATA_MODE } from '../data/store';
import { logout, useAccess } from '../components/AuthGate';
import { usePeople } from '../components/AddressBook';
import { today } from '../lib/date';
import {
  FIX_TAGS,
  memoKey,
  saveAssign,
  saveReview,
  saveShelf,
  shelfKey,
  useCmpAssign,
  useCmpItems,
  useCmpReviews,
  useCmpShelves,
  type Assign,
  type CmpItem,
  type CmpReview,
  type CmpShelf,
  type ShelfMemo,
  type Verdict,
} from '../lib/compliance';

const DEFAULT_DEPTS = ['생활잡화', '홈&라이프', '문구', '디자인지제'];
const dot = (iso?: string) => (iso ? iso.slice(0, 10).replace(/-/g, '.') : '');
type Tab = 'todo' | 'done' | 'handed' | 'shelf' | 'set';
type Person = { email: string; name: string };
type Memo = { verdict: Verdict; tags?: string[]; note?: string };

const memoText = (m: { verdict: Verdict; tags?: string[]; note?: string }) =>
  m.verdict === 'ok' ? '수정 필요 없음' : ['수정 필요', ...(m.tags ?? []), m.note?.trim()].filter(Boolean).join(' · ');

export default function Compliance() {
  const access = useAccess();
  const me = (access.email || (DATA_MODE === 'local' ? 'local@test' : '')).toLowerCase();
  const isAdmin = DATA_MODE === 'local' || access.role === 'admin' || access.realRole === 'admin';
  const items = useCmpItems();
  const reviews = useCmpReviews();
  const shelves = useCmpShelves();
  const assign = useCmpAssign();
  const ppl = usePeople();
  const people: Person[] = useMemo(() => {
    if (DATA_MODE === 'local')
      return [
        { email: 'local@test', name: '나 (로컬)' },
        { email: 'b@test', name: '테스트B' },
        { email: 'c@test', name: '테스트C' },
      ];
    return (ppl.roles ?? [])
      .filter((r) => r.role && r.role !== 'office' && r.role !== 'auditor')
      .map((r) => ({ email: r.email.toLowerCase(), name: r.name || r.email.split('@')[0] }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  }, [ppl.roles]);
  const nameOf = (e?: string) => (e ? (people.find((p) => p.email === e)?.name ?? e.split('@')[0]) : '');

  const [tab, setTab] = useState<Tab>('todo');
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false); // 관리자: 모든 기획실

  const rev = useMemo(() => new Map((reviews ?? []).map((r) => [r.id, r])), [reviews]);
  const shelfOf = useMemo(() => new Map((shelves ?? []).map((s) => [s.id, s])), [shelves]);
  const myDepts = assign?.[me] ?? [];
  const mine = (it: CmpItem) => {
    const r = rev.get(it.id);
    return r?.owner ? r.owner === me : all || myDepts.includes(it.dept);
  };
  const ql = q.trim().toLowerCase();
  const hit = (it: CmpItem) => !ql || [it.code, it.name, it.reqNo, it.shelfNo, it.shelfName, it.dept].some((x) => String(x ?? '').toLowerCase().includes(ql));
  const list = (items ?? []).filter(hit);
  const todo = list.filter((it) => mine(it) && !rev.get(it.id)?.verdict);
  const done = list.filter((it) => mine(it) && !!rev.get(it.id)?.verdict);
  const handed = list.filter((it) => {
    const r = rev.get(it.id);
    return r?.handedBy === me && !!r.owner && r.owner !== me;
  });
  const shown = tab === 'todo' ? todo : tab === 'done' ? done : tab === 'handed' ? handed : [];

  // 작업지시서(요청NO)별로 묶음 · 의뢰일 오래된 것부터
  const groups = useMemo(() => {
    const m = new Map<string, CmpItem[]>();
    for (const it of shown) m.set(it.reqNo, [...(m.get(it.reqNo) ?? []), it]);
    return [...m.values()].sort((a, b) => a[0].reqDate.localeCompare(b[0].reqDate) || a[0].reqNo.localeCompare(b[0].reqNo));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown.map((x) => x.id).join(',')]);

  const decide = async (it: CmpItem, m: Memo, rule?: boolean) => {
    const at = new Date().toISOString();
    await saveReview(it.id, { verdict: m.verdict, tags: m.verdict === 'fix' ? (m.tags ?? []) : [], note: m.verdict === 'fix' ? (m.note ?? '').trim() : '', by: me, at });
    if (it.shelfNo) await saveShelf(it.shelfNo, it.shelfName, { ...m, by: me, at: today(), code: it.code }, rule, shelfOf.get(shelfKey(it.shelfNo)));
  };
  const hand = (it: CmpItem, to: string, note: string) => saveReview(it.id, { owner: to, handedBy: me, handNote: note.trim(), handAt: new Date().toISOString() });

  const loading = !items || !reviews || !shelves || !assign;
  const depts = useMemo(() => {
    const s = new Set<string>(DEFAULT_DEPTS);
    (items ?? []).forEach((it) => it.dept && s.add(it.dept));
    Object.values(assign ?? {}).forEach((d) => d.forEach((x) => s.add(x)));
    return [...s];
  }, [items, assign]);

  return (
    <div className="cmp">
      <header className="cmp-top">
        <div className="cmp-brand">
          <span className="cmp-logo" aria-hidden="true">✓</span>
          <b>Compliance</b>
          <span className="cmp-sub">작업지시서 검토</span>
        </div>
        <div className="cmp-top-r">
          <span className="cmp-me">{access.accountName || nameOf(me)}</span>
          <a href="#/home" className="cmp-link">
            Global Dashboard ↗
          </a>
          {DATA_MODE === 'firestore' && (
            <button className="cmp-link" onClick={() => confirm('로그아웃할까요?') && logout()}>
              로그아웃
            </button>
          )}
        </div>
      </header>

      <main className="cmp-main">
        <nav className="cmp-tabs">
          <button className={tab === 'todo' ? 'on' : ''} onClick={() => setTab('todo')}>
            확인할 것 <i>{todo.length}</i>
          </button>
          <button className={tab === 'done' ? 'on' : ''} onClick={() => setTab('done')}>
            끝낸 것 <i>{done.length}</i>
          </button>
          <button className={tab === 'handed' ? 'on' : ''} onClick={() => setTab('handed')}>
            내가 넘긴 것 <i>{handed.length}</i>
          </button>
          <button className={tab === 'shelf' ? 'on' : ''} onClick={() => setTab('shelf')}>
            매대 기록
          </button>
          {isAdmin && (
            <button className={tab === 'set' ? 'on' : ''} onClick={() => setTab('set')}>
              ⚙ 담당 설정
            </button>
          )}
          <span className="cmp-grow" />
          {tab !== 'set' && <input className="cmp-search" placeholder="🔍 제품코드 · 제품명 · 요청NO · 매대" value={q} onChange={(e) => setQ(e.target.value)} />}
        </nav>

        {DATA_MODE === 'local' && <p className="cmp-note">로컬 모드 · 예시 데이터예요. 회사 API 가 연결되면 실제 작업지시서(최근 1달 · 미승인)가 들어와요.</p>}
        {DATA_MODE === 'firestore' && !loading && !(items ?? []).length && <p className="cmp-note">아직 작업지시서가 없어요. 회사 API 를 연결하면 최근 1달 미승인 작업지시서가 여기에 들어와요.</p>}

        {(tab === 'todo' || tab === 'done' || tab === 'handed') && (
          <>
            <div className="cmp-scope">
              {myDepts.length ? (
                <>
                  내 담당 기획실: {myDepts.map((d) => <span key={d} className="cmp-chip">{d}</span>)} + 넘겨받은 것
                </>
              ) : (
                <span className="cmp-warn">아직 담당 기획실이 없어요{isAdmin ? ' · ⚙ 담당 설정에서 정해 주세요' : ' · 관리자에게 정해 달라고 해 주세요'}. 넘겨받은 것만 보여요.</span>
              )}
              {isAdmin && (
                <label className="cmp-all">
                  <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> 모든 기획실 보기
                </label>
              )}
            </div>
            {loading ? (
              <p className="cmp-empty">불러오는 중…</p>
            ) : !groups.length ? (
              <p className="cmp-empty">{tab === 'todo' ? '확인할 제품이 없어요 👍' : tab === 'done' ? '아직 끝낸 게 없어요.' : '넘긴 게 없어요.'}</p>
            ) : (
              groups.map((g) => (
                <ReqCard
                  key={g[0].reqNo}
                  rows={g}
                  rev={rev}
                  shelfOf={shelfOf}
                  people={people.filter((p) => p.email !== me)}
                  nameOf={nameOf}
                  readOnly={tab === 'handed'}
                  onDecide={decide}
                  onHand={hand}
                />
              ))
            )}
          </>
        )}

        {tab === 'shelf' && <ShelfList shelves={shelves ?? []} items={items ?? []} nameOf={nameOf} q={ql} />}
        {tab === 'set' && isAdmin && assign && <AssignTable people={people} depts={depts} assign={assign} />}
      </main>
    </div>
  );
}

/** 작업지시서 하나 (요청NO) — 안의 제품코드들 */
function ReqCard({
  rows,
  rev,
  shelfOf,
  people,
  nameOf,
  readOnly,
  onDecide,
  onHand,
}: {
  rows: CmpItem[];
  rev: Map<string, CmpReview>;
  shelfOf: Map<string, CmpShelf>;
  people: Person[];
  nameOf: (e?: string) => string;
  readOnly: boolean;
  onDecide: (it: CmpItem, m: Memo, rule?: boolean) => Promise<void>;
  onHand: (it: CmpItem, to: string, note: string) => Promise<void>;
}) {
  const h = rows[0];
  const files = [...new Map(rows.flatMap((r) => r.files ?? []).map((f) => [f.name, f])).values()];
  const open = rows.filter((r) => !rev.get(r.id)?.verdict);
  const [busy, setBusy] = useState(false);
  return (
    <section className="cmp-card">
      <div className="cmp-card-h">
        <div>
          <span className="cmp-req">요청 {h.reqNo}</span>
          <span className="cmp-chip">{h.dept}</span>
          <span className="cmp-muted">의뢰 {dot(h.reqDate)}</span>
          {h.by && <span className="cmp-muted"> · 등록 {h.by}</span>}
        </div>
        {!readOnly && open.length > 1 && (
          <button
            className="cmp-btn ok"
            disabled={busy}
            onClick={async () => {
              if (!confirm(`이 작업지시서의 남은 ${open.length}개를 모두 '수정 필요 없음'으로 할까요?`)) return;
              setBusy(true);
              try {
                for (const r of open) await onDecide(r, { verdict: 'ok' });
              } finally {
                setBusy(false);
              }
            }}
          >
            ✓ 남은 {open.length}개 모두 수정 필요 없음
          </button>
        )}
      </div>
      {!!files.length && (
        <div className="cmp-files">
          📎{' '}
          {files.map((f) =>
            f.url ? (
              <a key={f.name} href={f.url} target="_blank" rel="noreferrer">
                {f.name}
              </a>
            ) : (
              <span key={f.name} title="미리보기는 파일 API 연결 후에 열려요">
                {f.name}
              </span>
            ),
          )}
          {files.some((f) => f.at) && <span className="cmp-muted"> · 마지막 {files.map((f) => f.at ?? '').sort().at(-1)}</span>}
        </div>
      )}
      {rows.map((it) => (
        <ItemRow key={it.id} it={it} r={rev.get(it.id)} shelf={it.shelfNo ? shelfOf.get(shelfKey(it.shelfNo)) : undefined} people={people} nameOf={nameOf} readOnly={readOnly} onDecide={onDecide} onHand={onHand} />
      ))}
    </section>
  );
}

function ItemRow({
  it,
  r,
  shelf,
  people,
  nameOf,
  readOnly,
  onDecide,
  onHand,
}: {
  it: CmpItem;
  r?: CmpReview;
  shelf?: CmpShelf;
  people: Person[];
  nameOf: (e?: string) => string;
  readOnly: boolean;
  onDecide: (it: CmpItem, m: Memo, rule?: boolean) => Promise<void>;
  onHand: (it: CmpItem, to: string, note: string) => Promise<void>;
}) {
  const auto = !r?.verdict && shelf?.rule ? shelf.rule : null; // 🤖 매대 규칙 (사람이 한 번 확인해야 끝남)
  const [edit, setEdit] = useState<Memo | null>(null);
  const [rule, setRule] = useState(false);
  const [handOpen, setHandOpen] = useState(false);
  const [to, setTo] = useState('');
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<void>) => {
    setBusy(true);
    try {
      await f();
    } catch (e) {
      alert(`저장하지 못했어요: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  const examples = (shelf?.examples ?? []).slice(0, 6);
  const start = (m: Memo) => {
    setEdit({ verdict: m.verdict, tags: [...(m.tags ?? [])], note: m.note ?? '' });
    setRule(!!shelf?.rule && memoKey(shelf.rule) === memoKey(m));
  };
  const save = (m: Memo) =>
    run(async () => {
      await onDecide(it, m, it.shelfNo ? rule : undefined);
      setEdit(null);
    });

  return (
    <div className={`cmp-row ${r?.verdict ? `is-${r.verdict}` : ''}`}>
      <div className="cmp-row-main">
        <div className="cmp-prod">
          <b className="cmp-code">{it.code}</b> {it.name}
          {it.mid && <span className="cmp-muted"> · {it.mid}</span>}
          {it.approvedAt && <span className="cmp-appr" title="회사에서는 승인됐지만 우리가 아직 확인 안 했으면 계속 남아 있어요">{r?.verdict ? '승인됨' : '⚠ 이미 승인됨'} {dot(it.approvedAt)}</span>}
          <div className="cmp-shelf">
            {it.shelfNo ? (
              <>
                매대 <b>{it.shelfNo}</b> {it.shelfName}
              </>
            ) : (
              <span className="cmp-muted">매대 정보 없음</span>
            )}
            {r?.owner && r.handedBy && (
              <span className="cmp-hand">
                ↪ {nameOf(r.handedBy)} → {nameOf(r.owner)}
                {r.handNote && ` · "${r.handNote}"`}
              </span>
            )}
          </div>
        </div>
        <div className="cmp-act">
          {r?.verdict ? (
            <>
              <span className={`cmp-verdict ${r.verdict}`}>{memoText({ verdict: r.verdict, tags: r.tags, note: r.note })}</span>
              <span className="cmp-muted small">
                {nameOf(r.by)} {dot(r.at)}
              </span>
              {!readOnly && !edit && (
                <button className="cmp-btn ghost" onClick={() => start({ verdict: r.verdict!, tags: r.tags, note: r.note })}>
                  고치기
                </button>
              )}
            </>
          ) : auto && !edit ? (
            <>
              <span className="cmp-auto">🤖 매대 규칙으로 자동 · {memoText(auto)}</span>
              {!readOnly && (
                <>
                  <button className="cmp-btn ok" disabled={busy} onClick={() => save({ verdict: auto.verdict, tags: auto.tags, note: auto.note })}>
                    확인
                  </button>
                  <button className="cmp-btn ghost" onClick={() => start(auto)}>
                    고치기
                  </button>
                </>
              )}
            </>
          ) : (
            !readOnly &&
            !edit && (
              <>
                <button className="cmp-btn ok" disabled={busy} onClick={() => save({ verdict: 'ok' })}>
                  수정 필요 없음
                </button>
                <button className="cmp-btn fix" onClick={() => start({ verdict: 'fix', tags: [], note: '' })}>
                  수정 필요함
                </button>
              </>
            )
          )}
          {!readOnly && !edit && (
            <button className="cmp-btn ghost" onClick={() => setHandOpen((v) => !v)} title="내 담당이 아니면 다른 사람에게">
              넘기기
            </button>
          )}
        </div>
      </div>

      {edit && (
        <div className="cmp-edit">
          <div className="cmp-seg">
            <button className={edit.verdict === 'ok' ? 'on ok' : ''} onClick={() => setEdit({ ...edit, verdict: 'ok' })}>
              수정 필요 없음
            </button>
            <button className={edit.verdict === 'fix' ? 'on fix' : ''} onClick={() => setEdit({ ...edit, verdict: 'fix' })}>
              수정 필요함
            </button>
          </div>
          {edit.verdict === 'fix' && (
            <>
              <div className="cmp-tags">
                {FIX_TAGS.map((t) => {
                  const on = edit.tags?.includes(t);
                  return (
                    <button key={t} className={on ? 'on' : ''} onClick={() => setEdit({ ...edit, tags: on ? edit.tags!.filter((x) => x !== t) : [...(edit.tags ?? []), t] })}>
                      {on ? '✓ ' : ''}
                      {t}
                    </button>
                  );
                })}
              </div>
              <textarea rows={2} placeholder="무엇을 추가 · 고쳐야 하는지 (위 항목 말고 더 있으면)" value={edit.note ?? ''} onChange={(e) => setEdit({ ...edit, note: e.target.value })} />
            </>
          )}
          {!!examples.length && (
            <div className="cmp-ex">
              <span className="cmp-muted small">이 매대에서 예전에 쓴 것 (눌러서 쓰기):</span>
              {examples.map((m: ShelfMemo) => (
                <button key={memoKey(m) + m.at} className={`cmp-ex-chip ${m.verdict}`} onClick={() => start(m)} title={`${m.code ?? ''} · ${m.at}`}>
                  {memoText(m)}
                </button>
              ))}
            </div>
          )}
          <div className="cmp-edit-f">
            {it.shelfNo && (
              <label className="cmp-rule">
                <input type="checkbox" checked={rule} onChange={(e) => setRule(e.target.checked)} /> 이 매대({it.shelfNo})는 이후에도 그대로 적용
              </label>
            )}
            <span className="cmp-grow" />
            <button className="cmp-btn ghost" onClick={() => setEdit(null)}>
              취소
            </button>
            <button className="cmp-btn primary" disabled={busy || (edit.verdict === 'fix' && !edit.tags?.length && !edit.note?.trim())} onClick={() => save(edit)}>
              저장
            </button>
          </div>
        </div>
      )}

      {handOpen && (
        <div className="cmp-handbox">
          <select value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">누구에게 넘길까요?</option>
            {people.map((p) => (
              <option key={p.email} value={p.email}>
                {p.name}
              </option>
            ))}
          </select>
          <input placeholder="한 줄 사유 (예: 홈&라이프 담당 제품 같아요)" value={why} onChange={(e) => setWhy(e.target.value)} />
          <button
            className="cmp-btn primary"
            disabled={!to || busy}
            onClick={() =>
              run(async () => {
                await onHand(it, to, why);
                setHandOpen(false);
                setWhy('');
                setTo('');
              })
            }
          >
            넘기기
          </button>
          <button className="cmp-btn ghost" onClick={() => setHandOpen(false)}>
            취소
          </button>
        </div>
      )}
    </div>
  );
}

/** 매대별로 쌓인 기록 · 자동 적용 끄기/켜기 */
function ShelfList({ shelves, items, nameOf, q }: { shelves: CmpShelf[]; items: CmpItem[]; nameOf: (e?: string) => string; q: string }) {
  const list = shelves
    .filter((s) => !q || [s.no, s.name].some((x) => String(x ?? '').toLowerCase().includes(q)))
    .sort((a, b) => (b.examples?.[0]?.at ?? '').localeCompare(a.examples?.[0]?.at ?? ''));
  if (!list.length) return <p className="cmp-empty">아직 매대 기록이 없어요. 제품을 판단하면 그 매대에 쌓여요.</p>;
  return (
    <div className="cmp-shelves">
      {list.map((s) => {
        const n = items.filter((it) => shelfKey(it.shelfNo) === s.id).length;
        return (
          <section key={s.id} className="cmp-card">
            <div className="cmp-card-h">
              <div>
                <span className="cmp-req">매대 {s.no}</span> {s.name}
                <span className="cmp-muted"> · 지금 목록에 {n}개</span>
              </div>
              {s.rule ? (
                <span className="cmp-auto">
                  🤖 이후에도 그대로 적용: {memoText(s.rule)}{' '}
                  <button className="cmp-btn ghost" onClick={() => confirm('자동 적용을 끌까요?') && void saveShelf(s.no, s.name, null, false, s)}>
                    끄기
                  </button>
                </span>
              ) : (
                <span className="cmp-muted small">자동 적용 안 함</span>
              )}
            </div>
            <ul className="cmp-ex-list">
              {(s.examples ?? []).map((m) => (
                <li key={memoKey(m) + m.at}>
                  <span className={`cmp-verdict ${m.verdict}`}>{memoText(m)}</span>
                  <span className="cmp-muted small">
                    {m.code} · {nameOf(m.by)} {dot(m.at)}
                  </span>
                  {(!s.rule || memoKey(s.rule) !== memoKey(m)) && (
                    <button className="cmp-btn ghost" onClick={() => confirm(`이 매대 제품에 앞으로 '${memoText(m)}'을 자동으로 채울까요?`) && void saveShelf(s.no, s.name, m, true, s)}>
                      이걸로 자동 적용
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** 관리자: 사람마다 담당 기획실구분 */
function AssignTable({ people, depts, assign }: { people: Person[]; depts: string[]; assign: Assign }) {
  const [draft, setDraft] = useState<Assign>(assign);
  const [extra, setExtra] = useState('');
  const [allDepts, setAllDepts] = useState(depts);
  const dirty = JSON.stringify(draft) !== JSON.stringify(assign);
  const toggle = (e: string, d: string) => {
    const cur = draft[e] ?? [];
    setDraft({ ...draft, [e]: cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d] });
  };
  return (
    <section className="cmp-card">
      <p className="cmp-muted">사람마다 볼 기획실구분을 골라 주세요. 그 기획실이 올린 작업지시서만 그 사람 &lsquo;확인할 것&rsquo;에 떠요. 같은 기획실을 여러 명이 맡으면 한 명이 판단하면 모두에게 끝난 걸로 보여요.</p>
      <div className="cmp-set-wrap">
        <table className="cmp-set">
          <thead>
            <tr>
              <th>사람</th>
              {allDepts.map((d) => (
                <th key={d}>{d}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.email}>
                <td>{p.name}</td>
                {allDepts.map((d) => (
                  <td key={d}>
                    <input type="checkbox" checked={(draft[p.email] ?? []).includes(d)} onChange={() => toggle(p.email, d)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="cmp-edit-f">
        <input placeholder="기획실구분 추가" value={extra} onChange={(e) => setExtra(e.target.value)} />
        <button className="cmp-btn ghost" disabled={!extra.trim() || allDepts.includes(extra.trim())} onClick={() => (setAllDepts([...allDepts, extra.trim()]), setExtra(''))}>
          + 추가
        </button>
        <span className="cmp-grow" />
        <button
          className="cmp-btn primary"
          disabled={!dirty}
          onClick={() =>
            void saveAssign(Object.fromEntries(Object.entries(draft).filter(([, v]) => v.length)))
              .then(() => alert('저장했어요.'))
              .catch((e) => alert(`저장하지 못했어요: ${(e as Error).message}`))
          }
        >
          저장
        </button>
      </div>
    </section>
  );
}

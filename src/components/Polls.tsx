// 🗳 투표 · 📝 설문 화면: 목록 (검색 · 아직 참여 안 한 것 굵게 + 빨간 점) · 만들기 · 참여하기 · 결과
//   광장 게시판 창의 '투표' 탭
import { useState } from 'react';
import { useAccess } from './AuthGate';
import { useNameOf } from './AddressBook';
import AudiencePicker from './AudiencePicker';
import { FileBox, ImageZoom, isImageFile } from './RequestParts';
import { uid } from '../lib/date';
import { audienceLabel, type Audience } from '../lib/audience';
import { addOption, answerPoll, canSeePoll, canVote, closePoll, deletePoll, isOpen, myResponse, savePoll, uploadPollFile, usePolls, type Poll, type PollQuestion, type QType } from '../lib/polls';
import type { RequestFile } from '../types';

const nid = () => Math.random().toString(36).slice(2, 10);
const when = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const TYPE_LABEL: Record<QType, string> = { single: '객관식 (하나)', multi: '객관식 (여러 개)', text: '주관식' };
const audOf = (a: Audience) => (a.all !== false || !(a.groups?.length || a.people?.length) ? undefined : { groups: a.groups ?? [], people: a.people ?? [] });

/** 마감 태그 */
function EndTag({ p }: { p: Poll }) {
  if (!isOpen(p)) return <span className="pl-end closed">마감</span>;
  if (!p.endsAt) return null;
  return <span className="pl-end">~{when(p.endsAt)}</span>;
}

/** 사진 · 링크 */
export function Media({ files, links }: { files?: RequestFile[]; links?: string[] }) {
  const [zoom, setZoom] = useState<RequestFile | null>(null);
  if (!files?.length && !links?.length) return null;
  return (
    <div className="pl-media">
      {(files ?? []).map((f, i) =>
        isImageFile(f) ? (
          <button key={i} className="pl-img" onClick={() => setZoom(f)} title="크게 보기">
            <img src={f.url} alt="" />
          </button>
        ) : (
          <a key={i} href={f.url} target="_blank" rel="noreferrer" className="pl-link">
            📄 {f.name}
          </a>
        ),
      )}
      {(links ?? []).map((l, i) => (
        <a key={`l${i}`} href={/^https?:\/\//i.test(l) ? l : `https://${l}`} target="_blank" rel="noreferrer" className="pl-link">
          🔗 {l.replace(/^https?:\/\//i, '')}
        </a>
      ))}
      {zoom && <ImageZoom f={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}

/** 만들기: 투표 (질문 하나) · 설문 (질문 여러 개) */
function PollForm({ kind, onDone }: { kind: 'vote' | 'survey'; onDone: () => void }) {
  const access = useAccess();
  const nameOf = useNameOf();
  const [id] = useState(uid());
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [qs, setQs] = useState<PollQuestion[]>(() => [{ id: nid(), text: '', type: 'single', options: [{ id: nid(), text: '' }, { id: nid(), text: '' }] }]);
  const [anonymous, setAnonymous] = useState(false);
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('18:00');
  const [aud, setAud] = useState<Audience>({ all: true });
  const [sameVoters, setSameVoters] = useState(true);
  const [voters, setVoters] = useState<Audience>({ all: true });
  const [files, setFiles] = useState<RequestFile[]>([]);
  const [links, setLinks] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const setQ = (i: number, p: Partial<PollQuestion>) => setQs(qs.map((q, j) => (j === i ? { ...q, ...p } : q)));
  const ok = title.trim() && qs.every((q) => (kind === 'survey' ? q.text.trim() : true) && (q.type === 'text' || q.options.filter((o) => o.text.trim()).length >= (q.allowAdd ? 1 : 2)));
  const submit = async () => {
    if (!ok || busy) return;
    setBusy(true);
    try {
      const questions = qs.map((q) => ({ ...q, text: kind === 'vote' ? q.text.trim() || title.trim() : q.text.trim(), options: q.type === 'text' ? [] : q.options.filter((o) => o.text.trim()).map((o) => ({ ...o, text: o.text.trim() })) }));
      const p: Poll = {
        id,
        kind,
        title: title.trim(),
        desc: desc.trim() || undefined,
        questions,
        anonymous,
        endsAt: endDate ? new Date(`${endDate}T${endTime || '23:59'}:00`).toISOString() : undefined,
        audience: audOf(aud),
        voters: sameVoters ? undefined : audOf(voters),
        files: files.length ? files : undefined,
        links: links.map((l) => l.trim()).filter(Boolean),
        authorEmail: access.email || undefined,
        authorName: access.accountName || nameOf(access.email) || undefined,
        createdAt: new Date().toISOString(),
        responses: {},
      };
      await savePoll(p);
      onDone();
    } catch (e) {
      alert(`올리지 못했어요: ${(e as Error).message}\n(서버 규칙을 새로 올렸는지 확인해 주세요 — deploy.bat)`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pl-form">
      <h3>{kind === 'vote' ? '🗳 투표 만들기' : '📝 설문 만들기'}</h3>
      <input autoFocus placeholder={kind === 'vote' ? '투표 주제 (예: 금요일 점심 뭐 먹을까요?)' : '설문 주제'} value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea rows={2} placeholder="설명 (있으면)" value={desc} onChange={(e) => setDesc(e.target.value)} />

      {qs.map((q, i) => (
        <div key={q.id} className="pl-q-edit">
          <div className="pl-q-head">
            {kind === 'survey' && <b>{i + 1}.</b>}
            {kind === 'survey' ? <input placeholder="질문" value={q.text} onChange={(e) => setQ(i, { text: e.target.value })} /> : <b>보기</b>}
            <select value={q.type} onChange={(e) => setQ(i, { type: e.target.value as QType })}>
              {(kind === 'vote' ? (['single', 'multi'] as QType[]) : (['single', 'multi', 'text'] as QType[])).map((t) => (
                <option key={t} value={t}>
                  {kind === 'vote' ? (t === 'single' ? '하나만 고르기' : '여러 개 고르기 (복수 선택)') : TYPE_LABEL[t]}
                </option>
              ))}
            </select>
            {kind === 'survey' && qs.length > 1 && (
              <button className="link small" onClick={() => setQs(qs.filter((_, j) => j !== i))}>
                질문 빼기
              </button>
            )}
          </div>
          {q.type !== 'text' && (
            <>
              {q.options.map((o, oi) => (
                <div key={o.id} className="pl-opt-edit">
                  <span className="pl-opt-mark">{q.type === 'multi' ? '☐' : '○'}</span>
                  <input placeholder={`보기 ${oi + 1}`} value={o.text} onChange={(e) => setQ(i, { options: q.options.map((x) => (x.id === o.id ? { ...x, text: e.target.value } : x)) })} />
                  {q.options.length > 1 && (
                    <button className="link small" onClick={() => setQ(i, { options: q.options.filter((x) => x.id !== o.id) })}>
                      ✕
                    </button>
                  )}
                </div>
              ))}
              <div className="pl-opt-tools small">
                <button className="link small" onClick={() => setQ(i, { options: [...q.options, { id: nid(), text: '' }] })}>
                  + 보기 추가
                </button>
                <label>
                  <input type="checkbox" checked={!!q.allowAdd} onChange={(e) => setQ(i, { allowAdd: e.target.checked })} /> 참여하는 사람도 보기를 더할 수 있게
                </label>
              </div>
            </>
          )}
        </div>
      ))}
      {kind === 'survey' && (
        <button className="link small" onClick={() => setQs([...qs, { id: nid(), text: '', type: 'single', options: [{ id: nid(), text: '' }, { id: nid(), text: '' }] }])}>
          + 질문 추가
        </button>
      )}

      <div className="pl-set small">
        <label>
          <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} /> 익명 (누가 골랐는지 안 보여요)
        </label>
        <span className="pl-end-pick">
          마감
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          <input type="time" value={endTime} disabled={!endDate} onChange={(e) => setEndTime(e.target.value)} />
          <span className="muted">{endDate ? '' : '(비우면 마감 없음)'}</span>
        </span>
      </div>
      <AudiencePicker value={aud} onChange={setAud} />
      <label className="small pl-same">
        <input type="checkbox" checked={sameVoters} onChange={(e) => setSameVoters(e.target.checked)} /> 참여할 수 있는 사람 = 볼 사람
      </label>
      {!sameVoters && (
        <div className="pl-voters">
          <span className="muted small">참여할 수 있는 사람 (나머지는 결과만 봐요)</span>
          <AudiencePicker value={voters} onChange={setVoters} />
        </div>
      )}

      <div className="pl-attach">
        <span className="muted small">사진 (끌어다 놓기 · Ctrl+V)</span>
        <FileBox reqId={id} files={files} onChange={setFiles} uploader={(f) => uploadPollFile(id, f)} />
        {links.map((l, i) => (
          <div key={i} className="pl-opt-edit">
            <span>🔗</span>
            <input placeholder="https://…" value={l} onChange={(e) => setLinks(links.map((x, j) => (j === i ? e.target.value : x)))} />
            <button className="link small" onClick={() => setLinks(links.filter((_, j) => j !== i))}>
              ✕
            </button>
          </div>
        ))}
        <button className="link small" onClick={() => setLinks([...links, ''])}>
          + 링크 추가
        </button>
      </div>

      <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
        <button onClick={onDone}>취소</button>
        <button className="primary" disabled={!ok || busy} onClick={() => void submit()}>
          {busy ? '올리는 중…' : '올리기'}
        </button>
      </div>
      {!ok && <p className="muted small">주제{kind === 'survey' ? ' · 질문' : ''}을 쓰고, 객관식은 보기를 두 개 이상 넣어 주세요.</p>}
    </div>
  );
}

/** 하나 열기: 참여하기 · 결과 */
export function PollView({ p, onBack }: { p: Poll; onBack?: () => void }) {
  const access = useAccess();
  const nameOf = useNameOf();
  const me = { email: access.email, role: access.role, team: access.team };
  const mine = myResponse(p, access.email);
  const open = isOpen(p);
  const can = canVote(p, me) && open;
  const [editing, setEditing] = useState(!mine);
  const [ans, setAns] = useState<Record<string, string[] | string>>(() => mine?.answers ?? {});
  const [newOpt, setNewOpt] = useState<Record<string, string>>({});
  const isAuthor = !!access.email && p.authorEmail?.toLowerCase() === access.email.toLowerCase();
  const isAdmin = access.role === 'admin' || access.role === null;
  const responses = Object.entries(p.responses ?? {});
  const pick = (q: PollQuestion, oid: string) => {
    const cur = (ans[q.id] as string[] | undefined) ?? [];
    setAns({ ...ans, [q.id]: q.type === 'multi' ? (cur.includes(oid) ? cur.filter((x) => x !== oid) : [...cur, oid]) : [oid] });
  };
  const filled = p.questions.every((q) => (q.type === 'text' ? true : ((ans[q.id] as string[] | undefined) ?? []).length > 0));
  const submit = async () => {
    await answerPoll(p, access.email, ans);
    setEditing(false);
  };
  const showForm = can && editing;
  return (
    <div className="pl-view">
      {onBack && (
        <button className="link small" onClick={onBack}>
          ← 목록
        </button>
      )}
      <h3 className="pl-view-title">
        {p.kind === 'vote' ? '🗳' : '📝'} {p.title} <EndTag p={p} />
      </h3>
      <div className="muted small">
        {nameOf(p.authorEmail, p.authorName)} · {when(p.createdAt)} · 👥 {audienceLabel(p.audience)}
        {p.voters ? ` · 참여: ${audienceLabel(p.voters)}` : ''}
        {p.anonymous ? ' · 🙈 익명' : ''} · 참여 {responses.length}명
      </div>
      {p.desc && <div className="pl-desc">{p.desc}</div>}
      <Media files={p.files} links={p.links} />

      {p.questions.map((q, qi) => {
        const counts = new Map<string, string[]>();
        for (const [who, r] of responses) {
          const a = r.answers[q.id];
          if (Array.isArray(a)) for (const oid of a) counts.set(oid, [...(counts.get(oid) ?? []), who]);
        }
        const max = Math.max(1, ...[...counts.values()].map((v) => v.length));
        const mineA = (ans[q.id] as string[] | undefined) ?? [];
        return (
          <div key={q.id} className="pl-q">
            {(p.kind === 'survey' || p.questions.length > 1) && (
              <div className="pl-q-title">
                {qi + 1}. {q.text} <span className="muted small">{TYPE_LABEL[q.type]}</span>
              </div>
            )}
            {p.kind === 'vote' && q.type === 'multi' && <div className="muted small">여러 개 고를 수 있어요</div>}
            {q.type === 'text' ? (
              showForm ? (
                <textarea rows={2} value={(ans[q.id] as string) ?? ''} onChange={(e) => setAns({ ...ans, [q.id]: e.target.value })} placeholder="답을 적어 주세요" />
              ) : (
                <ul className="pl-texts">
                  {responses
                    .filter(([, r]) => typeof r.answers[q.id] === 'string' && (r.answers[q.id] as string).trim())
                    .map(([who, r]) => (
                      <li key={who}>
                        {!p.anonymous && <b>{nameOf(who === 'local' ? undefined : who, who === 'local' ? '나' : undefined)}</b>} {r.answers[q.id] as string}
                      </li>
                    ))}
                  {!responses.some(([, r]) => typeof r.answers[q.id] === 'string' && (r.answers[q.id] as string).trim()) && <li className="muted">아직 답이 없어요</li>}
                </ul>
              )
            ) : (
              <div className="pl-opts">
                {q.options.map((o) => {
                  const who = counts.get(o.id) ?? [];
                  const on = mineA.includes(o.id);
                  return (
                    <button key={o.id} className={`pl-opt ${on ? 'on' : ''} ${showForm ? 'pick' : ''}`} disabled={!showForm} onClick={() => pick(q, o.id)}>
                      {!showForm && <span className="pl-bar" style={{ width: `${(who.length / max) * 100}%` }} />}
                      <span className="pl-opt-mark">{q.type === 'multi' ? (on ? '☑' : '☐') : on ? '◉' : '○'}</span>
                      <span className="pl-opt-text">{o.text}</span>
                      {!showForm && (
                        <span className="pl-opt-n" title={p.anonymous ? '' : who.map((w) => nameOf(w === 'local' ? undefined : w, w === 'local' ? '나' : undefined)).join(', ')}>
                          {who.length}표{!p.anonymous && who.length ? ` · ${who.map((w) => nameOf(w === 'local' ? undefined : w, w === 'local' ? '나' : undefined)).join(', ')}` : ''}
                        </span>
                      )}
                    </button>
                  );
                })}
                {q.allowAdd && can && (
                  <div className="pl-opt-edit">
                    <input placeholder="+ 보기 더하기" value={newOpt[q.id] ?? ''} onChange={(e) => setNewOpt({ ...newOpt, [q.id]: e.target.value })} />
                    <button className="small" disabled={!(newOpt[q.id] ?? '').trim()} onClick={() => void addOption(p, q.id, newOpt[q.id], access.email).then(() => setNewOpt({ ...newOpt, [q.id]: '' }))}>
                      더하기
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}

      <div className="pl-foot">
        {showForm ? (
          <button className="primary" disabled={!filled} onClick={() => void submit()}>
            {mine ? '다시 내기' : p.kind === 'vote' ? '투표하기' : '제출하기'}
          </button>
        ) : can ? (
          <>
            <span className="nt-ok">✓ 참여했어요{mine ? ` · ${when(mine.at)}` : ''}</span>
            <button className="link small" onClick={() => setEditing(true)}>
              고치기
            </button>
          </>
        ) : !open ? (
          <span className="muted small">마감됐어요</span>
        ) : (
          <span className="muted small">결과만 볼 수 있어요 (참여할 수 있는 사람이 아니에요)</span>
        )}
        {(isAuthor || isAdmin) && open && (
          <button className="link small" onClick={() => confirm('지금 마감할까요?') && void closePoll(p)}>
            지금 마감
          </button>
        )}
        {(isAuthor || isAdmin) && (
          <button className="link small danger-text" onClick={() => confirm(`'${p.title}' 을(를) 지울까요?`) && void deletePoll(p.id).then(() => onBack?.())}>
            지우기
          </button>
        )}
      </div>
    </div>
  );
}

/** 투표 탭: 만들기 · 검색 · 목록 */
export function PollBoard({ openId }: { openId?: string | null } = {}) {
  const access = useAccess();
  const nameOf = useNameOf();
  const me = { email: access.email, role: access.role, team: access.team };
  const all = usePolls();
  const list = all?.filter((p) => canSeePoll(p, me)) ?? null;
  const [making, setMaking] = useState<'vote' | 'survey' | null>(null);
  const [open, setOpen] = useState<string | null>(openId ?? null);
  const [q, setQ] = useState('');
  if (making) return <PollForm kind={making} onDone={() => setMaking(null)} />;
  const cur = open ? list?.find((p) => p.id === open) : null;
  if (cur) return <PollView key={cur.id} p={cur} onBack={() => setOpen(null)} />;
  const nq = q.trim().toLowerCase();
  const shown = (list ?? []).filter((p) => !nq || `${p.title} ${p.desc ?? ''} ${nameOf(p.authorEmail, p.authorName)}`.toLowerCase().includes(nq));
  const todo = (p: Poll) => isOpen(p) && canVote(p, me) && !myResponse(p, access.email);
  return (
    <div className="nt-board">
      <div className="nt-tools">
        <button className="primary" onClick={() => setMaking('vote')}>
          🗳 투표 만들기
        </button>
        <button onClick={() => setMaking('survey')}>📝 설문 만들기</button>
        <input className="search" placeholder="🔍 주제 · 설명 · 만든 사람" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {list === null ? (
        <p className="muted small">불러오는 중…</p>
      ) : shown.length === 0 ? (
        <p className="muted small">{list.length ? '맞는 투표가 없어요.' : '아직 투표 · 설문이 없어요. 처음으로 만들어 보세요!'}</p>
      ) : (
        <ul className="nt-list">
          {shown.map((p) => (
            <li key={p.id}>
              <button className={`nt-row ${todo(p) ? 'unread' : ''} ${isOpen(p) ? '' : 'pl-closed'}`} onClick={() => setOpen(p.id)}>
                {todo(p) && <i className="nt-dot" aria-label="아직 참여 안 함" />}
                <span className={`pl-kind ${p.kind}`}>{p.kind === 'vote' ? '투표' : '설문'}</span>
                <span className="nt-title">{p.title}</span>
                <EndTag p={p} />
                <span className="nt-meta muted small">
                  {nameOf(p.authorEmail, p.authorName)} · 참여 {Object.keys(p.responses ?? {}).length}명
                  {myResponse(p, access.email) ? ' · ✓' : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}


// 🔖 마케팅 › Brand System (Guidelines)
//   큰 구분(예: 기본 가이드라인) › 소제목(예: 로고 가이드라인) › 게시물(노션 페이지 · 링크 · 직접 쓴 글)
//   구분 · 소제목은 mktConfig/brandOutline, 게시물은 mkt (kind 'guide', group = 소제목 id 또는 구분 id)
import { useMemo, useState } from 'react';
import { useNameOf } from './AddressBook';
import { useManuals } from '../lib/manuals';
import { saveMktConfig, useMktConfig, type MktItem } from '../lib/marketing';
import { AddModal, Reader, type GroupOpt } from './MktInsights';

type Group = { id: string; title: string };
type Sec = { id: string; title: string; groups: Group[] };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

export default function MktBrand({ items, canEdit, me, myName, oldText }: { items: MktItem[]; canEdit: boolean; me: string; myName: string; oldText?: string }) {
  const outline = useMktConfig<{ sections?: Sec[] }>('brandOutline');
  const secs = outline?.sections ?? [];
  const pages = useManuals('mkt');
  const nameOf = useNameOf();
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<Partial<MktItem> | null>(null);
  const [editMode, setEditMode] = useState(false);
  const pageTitle = useMemo(() => new Map((pages ?? []).map((p) => [p.id, p.title])), [pages]);
  const titleOf = (it: MktItem) => it.title || (it.pageId ? pageTitle.get(it.pageId) : '') || '제목 없음';

  const save = (next: Sec[]) => saveMktConfig('brandOutline', { sections: next });
  const groups: GroupOpt[] = secs.flatMap((s) => [{ id: s.id, label: s.title }, ...s.groups.map((g) => ({ id: g.id, label: `${s.title} › ${g.title}` }))]);
  const whereOf = (gid?: string) => groups.find((g) => g.id === gid)?.label ?? '🔖 Brand System';
  const postsOf = (gid: string) => items.filter((x) => x.group === gid).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.at ?? '').localeCompare(b.at ?? ''));
  const orphans = items.filter((x) => !groups.some((g) => g.id === x.group));

  const addSec = () => {
    const t = prompt('새 구분 이름 (예: 기본 마케팅 가이드라인)');
    if (t?.trim()) void save([...secs, { id: 's' + uid(), title: t.trim(), groups: [] }]);
  };
  const addGroup = (si: number) => {
    const t = prompt('소제목 이름 (예: 로고 가이드라인)');
    if (!t?.trim()) return;
    const next = secs.map((s, i) => (i === si ? { ...s, groups: [...s.groups, { id: 'g' + uid(), title: t.trim() }] } : s));
    void save(next);
  };
  const rename = (si: number, gi?: number) => {
    const cur = gi === undefined ? secs[si].title : secs[si].groups[gi].title;
    const t = prompt('이름 바꾸기', cur);
    if (!t?.trim() || t === cur) return;
    void save(secs.map((s, i) => (i !== si ? s : gi === undefined ? { ...s, title: t.trim() } : { ...s, groups: s.groups.map((g, j) => (j === gi ? { ...g, title: t.trim() } : g)) })));
  };
  const remove = (si: number, gi?: number) => {
    const ids = gi === undefined ? [secs[si].id, ...secs[si].groups.map((g) => g.id)] : [secs[si].groups[gi].id];
    const n = items.filter((x) => ids.includes(x.group ?? '')).length;
    if (!confirm(n ? `게시물 ${n}개가 들어 있어요. 지우면 게시물은 맨 아래 '구분 없음'으로 가요. 지울까요?` : '지울까요?')) return;
    void save(gi === undefined ? secs.filter((_, i) => i !== si) : secs.map((s, i) => (i === si ? { ...s, groups: s.groups.filter((_, j) => j !== gi) } : s)));
  };
  const moveSec = (si: number, d: number) => {
    const j = si + d;
    if (j < 0 || j >= secs.length) return;
    const next = [...secs];
    [next[si], next[j]] = [next[j], next[si]];
    void save(next);
  };
  const moveGroup = (si: number, gi: number, d: number) => {
    const gs = [...secs[si].groups];
    const j = gi + d;
    if (j < 0 || j >= gs.length) return;
    [gs[gi], gs[j]] = [gs[j], gs[gi]];
    void save(secs.map((s, i) => (i === si ? { ...s, groups: gs } : s)));
  };

  const cur = open ? items.find((x) => x.id === open) : undefined;
  if (cur)
    return (
      <Reader
        it={{ ...cur, title: titleOf(cur) }}
        pages={pages ?? []}
        canEdit={canEdit}
        nameOf={nameOf}
        onBack={() => setOpen(null)}
        onEdit={() => setAdding({ ...cur })}
        adding={adding}
        setAdding={setAdding}
        me={me}
        myName={myName}
        where={`🔖 ${whereOf(cur.group)}`}
        back="← 가이드라인"
        groups={groups}
      />
    );

  const Posts = ({ gid }: { gid: string }) => (
    <ul className="mkb-posts">
      {postsOf(gid).map((it) => (
        <li key={it.id}>
          <button className="mkb-post" onClick={() => setOpen(it.id)}>
            <span aria-hidden="true">{it.icon || (it.src === 'link' ? '🔗' : it.src === 'text' ? '✍️' : '📄')}</span>
            <u>{titleOf(it)}</u>
          </button>
        </li>
      ))}
      {canEdit && (
        <li>
          <button className="mkb-add-post" onClick={() => setAdding({ group: gid, src: 'page' })}>
            ＋ 게시물
          </button>
        </li>
      )}
    </ul>
  );
  const Tools = ({ si, gi, n }: { si: number; gi?: number; n: number }) =>
    canEdit && editMode ? (
      <span className="mkb-tools">
        <button className="link" onClick={() => (gi === undefined ? moveSec(si, -1) : moveGroup(si, gi, -1))} disabled={(gi ?? si) === 0} title="위로">
          ↑
        </button>
        <button className="link" onClick={() => (gi === undefined ? moveSec(si, 1) : moveGroup(si, gi, 1))} disabled={(gi ?? si) === n - 1} title="아래로">
          ↓
        </button>
        <button className="link" onClick={() => rename(si, gi)} title="이름 바꾸기">
          ✏️
        </button>
        <button className="link" onClick={() => remove(si, gi)} title="지우기">
          🗑
        </button>
      </span>
    ) : null;

  return (
    <>
      <h2 className="mk-h">Brand System (Guidelines)</h2>
      {canEdit && (
        <div className="mkb-bar">
          <button className={editMode ? 'on' : ''} onClick={() => setEditMode(!editMode)}>
            {editMode ? '✓ 정리 끝' : '⚙️ 구분 정리'}
          </button>
          <button className="primary mk-new" onClick={addSec}>
            ＋ 구분 추가
          </button>
        </div>
      )}
      {!secs.length && <p className="muted small">{canEdit ? '＋ 구분 추가로 큰 묶음(예: 기본 마케팅 가이드라인)부터 만들어 주세요.' : '아직 가이드라인이 없어요.'}</p>}
      {secs.map((s, si) => (
        <section key={s.id} className="mkb-sec">
          <h3 className="mkb-sec-h">
            {s.title}
            <Tools si={si} n={secs.length} />
          </h3>
          {(postsOf(s.id).length > 0 || (canEdit && !s.groups.length)) && <Posts gid={s.id} />}
          {s.groups.map((g, gi) => (
            <div key={g.id} className="mkb-group">
              <h4 className="mkb-group-h">
                {g.title}
                <Tools si={si} gi={gi} n={s.groups.length} />
              </h4>
              <Posts gid={g.id} />
            </div>
          ))}
          {canEdit && (
            <button className="link small mkb-add-group" onClick={() => addGroup(si)}>
              ＋ 소제목 추가
            </button>
          )}
        </section>
      ))}
      {orphans.length > 0 && (
        <section className="mkb-sec">
          <h3 className="mkb-sec-h muted">구분 없음</h3>
          <ul className="mkb-posts">
            {orphans.map((it) => (
              <li key={it.id}>
                <button className="mkb-post" onClick={() => setOpen(it.id)}>
                  <span aria-hidden="true">📄</span>
                  <u>{titleOf(it)}</u>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {oldText?.trim() && (
        <details className="mkb-old">
          <summary className="muted small">예전에 적어 둔 메모</summary>
          <pre>{oldText}</pre>
        </details>
      )}
      {adding && <AddModal it={adding} groups={groups} onClose={() => setAdding(null)} me={me} myName={myName} onDone={(id) => (setAdding(null), id && setOpen(id))} />}
    </>
  );
}

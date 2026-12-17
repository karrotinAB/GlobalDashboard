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
  const [editMode, setEditMode] = useState(false); // ⚙️ 설정 화면 (구분 · 소제목 정리)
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

  const Card = ({ it }: { it: MktItem }) => (
    <button className="mkb-card" onClick={() => setOpen(it.id)}>
      <span className="mkb-card-ic" aria-hidden="true">
        {it.icon || (it.src === 'link' ? '🔗' : it.src === 'text' ? '✍️' : '📄')}
      </span>
      <b>{titleOf(it)}</b>
      <small>
        {nameOf(it.createdBy) || ''}
        {(it.updatedAt || it.at) && ` · ${(it.updatedAt || it.at || '').slice(2, 10).replace(/-/g, '.')}`}
      </small>
    </button>
  );
  const Posts = ({ gid }: { gid: string }) => (
    <div className="mkb-grid">
      {postsOf(gid).map((it) => (
        <Card key={it.id} it={it} />
      ))}
    </div>
  );
  const Tools = ({ si, gi, n }: { si: number; gi?: number; n: number }) =>
    canEdit ? (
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

  if (editMode && canEdit)
    return (
      <>
        <h2 className="mk-h">Brand System (Guidelines)</h2>
        <div className="mkb-bar">
          <span className="mkb-set-t">⚙️ 구분 · 소제목 설정</span>
          <span style={{ flex: 1 }} />
          <button className="primary mk-new" onClick={() => setEditMode(false)}>
            ✓ 다 했어요
          </button>
        </div>
        <div className="mkb-set">
          {!secs.length && <p className="muted small">＋ 구분 추가로 큰 묶음(예: 기본 마케팅 가이드라인)부터 만들어 주세요.</p>}
          {secs.map((s, si) => (
            <div key={s.id} className="mkb-set-sec">
              <div className="mkb-set-row big">
                <b>{s.title}</b>
                <small className="muted">게시물 {postsOf(s.id).length + s.groups.reduce((n, g) => n + postsOf(g.id).length, 0)}</small>
                <Tools si={si} n={secs.length} />
              </div>
              {s.groups.map((g, gi) => (
                <div key={g.id} className="mkb-set-row">
                  <span>└ {g.title}</span>
                  <small className="muted">게시물 {postsOf(g.id).length}</small>
                  <Tools si={si} gi={gi} n={s.groups.length} />
                </div>
              ))}
              <button className="link small mkb-add-group" onClick={() => addGroup(si)}>
                ＋ 소제목 추가
              </button>
            </div>
          ))}
          <button className="mkb-set-add" onClick={addSec}>
            ＋ 구분 추가
          </button>
        </div>
      </>
    );

  return (
    <>
      <h2 className="mk-h">Brand System (Guidelines)</h2>
      {canEdit && (
        <div className="mkb-bar">
          <span style={{ flex: 1 }} />
          <button onClick={() => setEditMode(true)}>⚙️ 설정</button>
          {groups.length > 0 && (
            <button className="primary mk-new" onClick={() => setAdding({ group: groups[0].id, src: 'page' })}>
              ＋ 게시물
            </button>
          )}
        </div>
      )}
      {!secs.length && <p className="muted small">{canEdit ? '⚙️ 설정에서 구분(예: 기본 마케팅 가이드라인)부터 만들어 주세요.' : '아직 가이드라인이 없어요.'}</p>}
      {secs.map((s) => (
        <section key={s.id} className="mkb-sec">
          <h3 className="mkb-sec-h">{s.title}</h3>
          {postsOf(s.id).length > 0 && <Posts gid={s.id} />}
          {!postsOf(s.id).length && !s.groups.some((g) => postsOf(g.id).length) && <p className="muted small">아직 게시물이 없어요</p>}
          {s.groups
            .filter((g) => postsOf(g.id).length)
            .map((g) => (
              <div key={g.id} className="mkb-group">
                <h4 className="mkb-group-h">{g.title}</h4>
                <Posts gid={g.id} />
              </div>
            ))}
        </section>
      ))}
      {orphans.length > 0 && (
        <section className="mkb-sec">
          <h3 className="mkb-sec-h muted">구분 없음</h3>
          <div className="mkb-grid">
            {orphans.map((it) => (
              <Card key={it.id} it={it} />
            ))}
          </div>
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

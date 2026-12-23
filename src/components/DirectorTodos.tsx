// 이사님 대시보드 › 주간 할일 › 보고방 칸 밑 '개인 할일' 카드 (업체로 나누지 않음, 보고방 할일은 빼고)
//   [이모티콘 (나라 국기 · 🧠 …)] 업무 · ☐ 완료 · 종류 (urgent / short term / medium / long term / personal) · 비고
//   이모티콘으로 할일을 나눠 봄 → 위쪽 이모티콘 칩을 누르면 그것만
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../data/store';
import { today, uid } from '../lib/date';
import type { Task, TaskKind } from '../types';

export const KINDS: { key: TaskKind; label: string; color: string; bg: string }[] = [
  { key: 'urgent', label: 'Urgent', color: '#b4232f', bg: '#fde3e5' },
  { key: 'short', label: 'Short term', color: '#b5652b', bg: '#fdeedd' },
  { key: 'medium', label: 'Medium', color: '#2f6fb3', bg: '#e1edfa' },
  { key: 'long', label: 'Long term', color: '#3f7d5a', bg: '#e2f2e7' },
  { key: 'personal', label: 'Personal', color: '#7a4fb0', bg: '#efe6fa' },
];
const kindOf = (k?: TaskKind) => KINDS.find((x) => x.key === k);

/** 고르기 쉬운 이모티콘: 거래 나라 국기 + 🧠 + 자주 쓰는 것 (아무 이모티콘이나 직접 넣어도 됨) */
const FLAGS = ['🇰🇷', '🇺🇸', '🇯🇵', '🇨🇳', '🇹🇼', '🇭🇰', '🇻🇳', '🇹🇭', '🇵🇭', '🇮🇩', '🇲🇾', '🇸🇬', '🇲🇳', '🇰🇿', '🇺🇿', '🇮🇳', '🇦🇪', '🇸🇦', '🇦🇺', '🇳🇿', '🇨🇦', '🇲🇽', '🇪🇨', '🇧🇷', '🇨🇱', '🇵🇪', '🇬🇧', '🇫🇷', '🇩🇪', '🇪🇸', '🇮🇹', '🇳🇱', '🇷🇺', '🇹🇷'];
const OTHERS = ['🧠', '⭐', '🔥', '📌', '💡', '📞', '✈️', '📦', '💰', '📝', '🤝', '🎯'];

/** status · q: 위 주간 할일 줄의 '완료 포함 / 미완료만 / 완료만' · 검색 */
export default function DirectorTodos({ status = 'all', q = '' }: { status?: 'all' | 'open' | 'done'; q?: string }) {
  const { data, save, remove } = useStore();
  const [emojiF, setEmojiF] = useState<string>(''); // '' 전체 · '-' 이모티콘 없음
  const [kindF, setKindF] = useState<TaskKind | ''>('');
  const [draft, setDraft] = useState<{ emoji?: string; title: string; kind?: TaskKind; note?: string }>({ title: '' });
  const titleIn = useRef<HTMLInputElement>(null);

  const all = useMemo(() => data.tasks.filter((t) => !t.reportId).sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt)), [data.tasks]);
  const open = all.filter((t) => !t.done);
  const done = all.filter((t) => t.done).sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? ''));
  const ql = q.trim().toLowerCase();
  const pass = (t: Task) =>
    (!ql || `${t.title} ${t.note ?? ''}`.toLowerCase().includes(ql)) && (!emojiF || (emojiF === '-' ? !t.emoji : t.emoji === emojiF)) && (!kindF || t.kind === kindF);
  // 쓰인 이모티콘 (거르기 칩)
  // 이모티콘 거르기 칩: 붙여 둔 이모티콘 전부 (끝난 일 포함) · 숫자는 지금 보이는 할일(완료 포함/미완료만/완료만) 기준
  const scope = status === 'open' ? open : status === 'done' ? done : all;
  const used = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of all) if (t.emoji) m.set(t.emoji, 0);
    for (const t of scope) if (t.emoji) m.set(t.emoji, (m.get(t.emoji) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [all, scope]);

  const patch = (t: Task, p: Partial<Task>) => save('tasks', { ...t, ...p });
  const add = () => {
    const title = draft.title.trim();
    if (!title) return;
    const order = (all.reduce((m, t) => Math.max(m, t.order), 0) || 0) + 1;
    save('tasks', { id: uid(), companyId: null, title, assigneeIds: [], done: false, order, createdAt: today(), ...(draft.emoji ? { emoji: draft.emoji } : {}), ...(draft.kind ? { kind: draft.kind } : {}), ...(draft.note?.trim() ? { note: draft.note.trim() } : {}) });
    setDraft((d) => ({ title: '', emoji: d.emoji, kind: d.kind })); // 이모티콘 · 종류는 이어서 쓰기 편하게 남김
    titleIn.current?.focus();
  };
  const move = (t: Task, dir: -1 | 1) => {
    const list = open.filter(pass);
    const i = list.findIndex((x) => x.id === t.id);
    const o = list[i + dir];
    if (!o) return;
    save('tasks', { ...t, order: o.order });
    save('tasks', { ...o, order: t.order });
  };

  // 완료 포함: 안 끝난 일 먼저, 끝난 일은 아래에 (최근 끝낸 순)
  const rows = (status === 'open' ? open : status === 'done' ? done : [...open, ...done]).filter(pass);
  return (
    <div className="dt">
      <section className="group dt-card">
        <header className="group-head">
          <h2>🙋 개인 할일</h2>
          <span className="muted small">
            {open.length} 남음 / {all.length}
          </span>
          <span className="muted small dt-hint">이모티콘(나라 국기 · 🧠 …)이나 종류 칩을 누르면 그것만 보여요</span>
        </header>
        <div className="dt-filters">
          <div className="dt-chips">
            <button type="button" className={`dt-chip ${!emojiF ? 'on' : ''}`} onClick={() => setEmojiF('')}>
              모두 보기
            </button>
            {used.map(([e, n]) => (
              <button key={e} type="button" title="할일 수" className={`dt-chip ${emojiF === e ? 'on' : ''}`} onClick={() => setEmojiF(emojiF === e ? '' : e)}>
                <span className="dt-em">{e}</span> <b>{n}</b>
              </button>
            ))}
            {used.length > 0 && scope.some((t) => !t.emoji) && (
              <button type="button" className={`dt-chip ${emojiF === '-' ? 'on' : ''}`} onClick={() => setEmojiF(emojiF === '-' ? '' : '-')}>
                이모티콘 없음 <b>{scope.filter((t) => !t.emoji).length}</b>
              </button>
            )}
            {!used.length && <span className="dt-chip-hint">할일 앞 + 로 이모티콘을 붙이면 여기서 이모티콘별로 골라 볼 수 있어요</span>}
            <span className="dt-chip-sep" />
            {KINDS.map((k) => (
              <button key={k.key} type="button" title="남은 할일 수" className={`dt-kchip ${kindF === k.key ? 'on' : ''}`} style={{ color: k.color, background: kindF === k.key ? k.bg : undefined, borderColor: k.bg }} onClick={() => setKindF(kindF === k.key ? '' : k.key)}>
                {k.label} <b>{open.filter((t) => t.kind === k.key).length}</b>
              </button>
            ))}
          </div>
        </div>

        <table className="dt-t">
          <thead>
            <tr>
              <th className="dt-c-em">분류</th>
              <th>업무</th>
              <th className="dt-c-done">완료</th>
              <th className="dt-c-kind">종류</th>
              <th>비고</th>
              <th className="dt-c-act" />
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id} className={t.done ? 'done' : ''}>
                <td className="dt-c-em">
                  <EmojiPick value={t.emoji} onPick={(e) => patch(t, { emoji: e || undefined })} />
                </td>
                <td>
                  <TextCell value={t.title} onSave={(v) => v && patch(t, { title: v })} />
                </td>
                <td className="dt-c-done">
                  <input type="checkbox" checked={t.done} onChange={(e) => patch(t, { done: e.target.checked, doneAt: e.target.checked ? today() : undefined })} title={t.done ? `${t.doneAt ?? ''} 완료` : '완료'} />
                </td>
                <td className="dt-c-kind">
                  <KindPick value={t.kind} onPick={(k) => patch(t, { kind: k })} />
                </td>
                <td>
                  <TextCell value={t.note ?? ''} placeholder="비고" onSave={(v) => patch(t, { note: v || undefined })} />
                </td>
                <td className="dt-c-act">
                  {!t.done && (
                    <>
                      <button type="button" title="위로" onClick={() => move(t, -1)}>
                        ▲
                      </button>
                      <button type="button" title="아래로" onClick={() => move(t, 1)}>
                        ▼
                      </button>
                    </>
                  )}
                  <button type="button" className="dt-del" title="지우기" onClick={() => confirm(`'${t.title}' 할일을 지울까요?`) && remove('tasks', t.id)}>
                    ✕
                  </button>
                </td>
              </tr>
            ))}
            {status !== 'done' && (
              <tr className="dt-new">
                <td className="dt-c-em">
                  <EmojiPick value={draft.emoji} onPick={(e) => setDraft((d) => ({ ...d, emoji: e || undefined }))} />
                </td>
                <td>
                  <input ref={titleIn} value={draft.title} placeholder="+ 새 할일 (Enter)" onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && add()} />
                </td>
                <td className="dt-c-done" />
                <td className="dt-c-kind">
                  <KindPick value={draft.kind} onPick={(k) => setDraft((d) => ({ ...d, kind: k }))} />
                </td>
                <td>
                  <input value={draft.note ?? ''} placeholder="비고" onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && add()} />
                </td>
                <td className="dt-c-act">
                  <button type="button" className="dt-add" disabled={!draft.title.trim()} onClick={add}>
                    추가
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {!rows.length && <p className="muted small dt-empty">{status === 'done' ? '완료한 할일이 없어요.' : emojiF || kindF || ql ? '조건에 맞는 할일이 없어요.' : ''}</p>}
      </section>
    </div>
  );
}

function TextCell({ value, placeholder, onSave }: { value: string; placeholder?: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => v.trim() !== value && onSave(v.trim());
  return <input className="dt-in" value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && (e.target as HTMLInputElement).blur()} />;
}

function KindPick({ value, onPick }: { value?: TaskKind; onPick: (k?: TaskKind) => void }) {
  const k = kindOf(value);
  return (
    <select className="dt-kind" value={value ?? ''} onChange={(e) => onPick((e.target.value || undefined) as TaskKind | undefined)} style={k ? { color: k.color, background: k.bg, borderColor: k.bg } : undefined}>
      <option value="">—</option>
      {KINDS.map((x) => (
        <option key={x.key} value={x.key}>
          {x.label}
        </option>
      ))}
    </select>
  );
}

function EmojiPick({ value, onPick }: { value?: string; onPick: (e: string) => void }) {
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  const pick = (e: string) => {
    onPick(e);
    setOpen(false);
    setOwn('');
  };
  return (
    <div className="dt-ep" ref={box}>
      <button type="button" className={`dt-ep-btn ${value ? '' : 'empty'}`} onClick={() => setOpen(!open)} title="이모티콘 고르기">
        {value || '+'}
      </button>
      {open && (
        <div className="dt-ep-pop">
          <div className="dt-ep-lab">나라</div>
          <div className="dt-ep-grid">
            {FLAGS.map((e) => (
              <button key={e} type="button" onClick={() => pick(e)} className={value === e ? 'on' : ''}>
                {e}
              </button>
            ))}
          </div>
          <div className="dt-ep-lab">기타</div>
          <div className="dt-ep-grid">
            {OTHERS.map((e) => (
              <button key={e} type="button" onClick={() => pick(e)} className={value === e ? 'on' : ''}>
                {e}
              </button>
            ))}
          </div>
          <div className="dt-ep-own">
            <input value={own} placeholder="직접 넣기 (Win + . )" onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && own.trim() && pick(own.trim())} />
            <button type="button" disabled={!own.trim()} onClick={() => pick(own.trim())}>
              넣기
            </button>
            {value && (
              <button type="button" className="dt-ep-clear" onClick={() => pick('')}>
                빼기
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

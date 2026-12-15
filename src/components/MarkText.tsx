// 간단 꾸미기 글: **굵게** · *기울임* · ==형광펜==
//  - MarkArea: 글 칸 + 위 버튼(B · I · 형광펜) · Ctrl+B / Ctrl+I / Ctrl+Shift+H
//  - MarkView: 보여줄 때 기호를 꾸미기로 (기호는 안 보임)
import { Fragment, useRef, type ReactNode } from 'react';

const MARKS = { b: '**', i: '*', h: '==' } as const;
type Kind = keyof typeof MARKS;

/** 기호 빼고 글자만 (엑셀 · 검색용) */
export const plainMark = (s: string) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/==(.+?)==/g, '$1').replace(/(^|[^*])\*(?!\s)([^*\n]+?)\*(?!\*)/g, '$1$2');

function inline(s: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|==(.+?)==|\*(?!\s)([^*\n]+?)\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const k = `${key}-${n++}`;
    if (m[1] !== undefined) out.push(<b key={k}>{inline(m[1], k)}</b>);
    else if (m[2] !== undefined) out.push(<mark key={k} className="mk-hl">{inline(m[2], k)}</mark>);
    else out.push(<i key={k}>{inline(m[3], k)}</i>);
    last = re.lastIndex;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

export function MarkView({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <>
      {lines.map((l, i) => (
        <Fragment key={i}>
          {inline(l, String(i))}
          {i < lines.length - 1 && '\n'}
        </Fragment>
      ))}
    </>
  );
}

export function MarkArea({ value, onChange, rows = 4, placeholder }: { value: string; onChange: (v: string) => void; rows?: number; placeholder?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const wrap = (k: Kind) => {
    const ta = ref.current;
    if (!ta) return;
    const m = MARKS[k];
    const { selectionStart: a, selectionEnd: z } = ta;
    const sel = value.slice(a, z);
    // 이미 감싸져 있으면 풀기
    if (value.slice(a - m.length, a) === m && value.slice(z, z + m.length) === m && !(k === 'i' && value.slice(a - 2, a) === '**')) {
      const next = value.slice(0, a - m.length) + sel + value.slice(z + m.length);
      onChange(next);
      requestAnimationFrame(() => (ta.focus(), ta.setSelectionRange(a - m.length, z - m.length)));
      return;
    }
    const body = sel || (k === 'b' ? '굵게' : k === 'i' ? '기울임' : '형광펜');
    onChange(value.slice(0, a) + m + body + m + value.slice(z));
    requestAnimationFrame(() => (ta.focus(), ta.setSelectionRange(a + m.length, a + m.length + body.length)));
  };
  return (
    <div className="mk-area">
      <div className="mk-tools">
        <button type="button" title="굵게 (Ctrl+B)" onMouseDown={(e) => e.preventDefault()} onClick={() => wrap('b')}>
          <b>B</b>
        </button>
        <button type="button" title="기울임 (Ctrl+I)" onMouseDown={(e) => e.preventDefault()} onClick={() => wrap('i')}>
          <i>I</i>
        </button>
        <button type="button" title="형광펜 (Ctrl+Shift+H)" onMouseDown={(e) => e.preventDefault()} onClick={() => wrap('h')}>
          <mark className="mk-hl">형광펜</mark>
        </button>
        <span className="muted small">글자를 고르고 누르면 돼요</span>
      </div>
      <textarea
        ref={ref}
        rows={rows}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (!(e.ctrlKey || e.metaKey)) return;
          const k = e.key.toLowerCase();
          if (k === 'b' && !e.shiftKey) (e.preventDefault(), wrap('b'));
          else if (k === 'i' && !e.shiftKey) (e.preventDefault(), wrap('i'));
          else if (k === 'h' && e.shiftKey) (e.preventDefault(), wrap('h'));
        }}
      />
    </div>
  );
}

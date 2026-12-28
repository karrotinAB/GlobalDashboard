// 간단 꾸미기 글: **굵게** · *기울임* · ==형광펜==
//  - MarkArea: 꾸민 모양이 바로 보이는 글 칸 + 위 버튼(B · I · 형광펜) · Ctrl+B / Ctrl+I / Ctrl+Shift+H (저장은 기호로)
//  - MarkView: 보여줄 때 기호를 꾸미기로 (기호는 안 보임)
import { Fragment, useEffect, useRef, type ReactNode } from 'react';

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

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** 저장된 글(기호) → 보이는 꾸민 글 */
function toHtml(src: string): string {
  const one = (t: string): string =>
    esc(t)
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/==(.+?)==/g, '<mark class="mk-hl">$1</mark>')
      .replace(/(^|[^*])\*(?!\s)([^*\n]+?)\*(?!\*)/g, '$1<i>$2</i>');
  return src.split('\n').map(one).join('<br>');
}
/** 꾸민 글(화면) → 저장할 글(기호)
 *  글자마다 실제로 굵게 · 기울임 · 형광펜인지 따져서 (굵은 글 안의 '보통 굵기'도 풀린 걸로) 줄 단위로 묶어요 */
type Seg = { t: string; b: boolean; i: boolean; h: boolean };
function toMark(root: HTMLElement): string {
  const lines: Seg[][] = [[]];
  const nl = () => lines.push([]);
  const cur = () => lines[lines.length - 1];
  const walk = (n: Node, f: { b: boolean; i: boolean; h: boolean }) => {
    if (n.nodeType === 3) {
      const t = (n.textContent ?? '').replace(/\u00a0/g, ' ');
      if (t) cur().push({ t, ...f });
      return;
    }
    if (!(n instanceof HTMLElement)) return;
    const tag = n.tagName;
    if (tag === 'BR') return nl();
    const block = tag === 'DIV' || tag === 'P';
    if (block && cur().length) nl();
    const st = n.style;
    const fw = st.fontWeight;
    let b = f.b;
    if (tag === 'B' || tag === 'STRONG' || fw === 'bold' || fw === 'bolder' || Number(fw) >= 600) b = true;
    else if (fw === 'normal' || fw === 'lighter' || (fw && Number(fw) < 600)) b = false;
    let i = f.i;
    if (tag === 'I' || tag === 'EM' || st.fontStyle === 'italic') i = true;
    else if (st.fontStyle === 'normal') i = false;
    let h = f.h;
    const bg = st.backgroundColor;
    if (tag === 'MARK' || (bg && bg !== 'transparent' && bg !== 'initial' && bg !== 'inherit')) h = true;
    else if (bg === 'transparent') h = false;
    n.childNodes.forEach((c) => walk(c, { b, i, h }));
    if (block && n.nextSibling && cur().length) nl();
  };
  root.childNodes.forEach((c) => walk(c, { b: false, i: false, h: false }));
  const line = (segs: Seg[]) => {
    // 같은 꾸밈끼리 이어 붙이기
    const runs: Seg[] = [];
    for (const g of segs) {
      const l = runs[runs.length - 1];
      if (l && l.b === g.b && l.i === g.i && l.h === g.h) l.t += g.t;
      else runs.push({ ...g });
    }
    return runs
      .map((r) => {
        if (!(r.b || r.i || r.h) || !r.t.trim()) return r.t;
        // 꾸민 글 앞뒤 빈칸은 기호 밖으로
        const lead = r.t.match(/^\s*/)![0];
        const tail = r.t.match(/\s*$/)![0];
        let core = r.t.trim();
        if (r.h) core = `==${core}==`;
        if (r.i) core = `*${core}*`;
        if (r.b) core = `**${core}**`;
        return lead + core + tail;
      })
      .join('');
  };
  return lines.map(line).join('\n').replace(/\n$/, '');
}

/** 꾸미기 글 칸: 고른 글자에 굵게 · 기울임 · 형광펜이 바로 보이게 (저장은 기호로) */
export function MarkArea({ value, onChange, rows = 4, placeholder }: { value: string; onChange: (v: string) => void; rows?: number; placeholder?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || value === last.current) return;
    el.innerHTML = toHtml(value);
    last.current = value;
  }, [value]);
  const emit = () => {
    const el = ref.current;
    if (!el) return;
    const v = toMark(el);
    last.current = v;
    onChange(v);
  };
  const cmd = (k: 'b' | 'i' | 'h') => {
    ref.current?.focus();
    if (k === 'b') document.execCommand('bold');
    else if (k === 'i') document.execCommand('italic');
    else {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed) return;
      const r = sel.getRangeAt(0);
      // 이미 형광펜 안이면 풀기
      const m = (r.commonAncestorContainer.nodeType === 3 ? r.commonAncestorContainer.parentElement : (r.commonAncestorContainer as HTMLElement))?.closest('mark');
      if (m && ref.current?.contains(m)) {
        m.replaceWith(...Array.from(m.childNodes));
      } else {
        const mk = document.createElement('mark');
        mk.className = 'mk-hl';
        mk.appendChild(r.extractContents());
        mk.querySelectorAll('mark').forEach((x) => x.replaceWith(...Array.from(x.childNodes)));
        r.insertNode(mk);
        sel.removeAllRanges();
        const nr = document.createRange();
        nr.selectNodeContents(mk);
        sel.addRange(nr);
      }
    }
    emit();
  };
  return (
    // <label> 안에 있어도 글 칸을 누를 때 label 이 첫 버튼(B)을 대신 눌러 굵게가 켜지지 않게
    <div className="mk-area" onClick={(e) => e.preventDefault()}>
      <div className="mk-tools">
        <button type="button" title="굵게 (Ctrl+B)" onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('b')}>
          <b>B</b>
        </button>
        <button type="button" title="기울임 (Ctrl+I)" onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('i')}>
          <i>I</i>
        </button>
        <button type="button" title="형광펜 (Ctrl+Shift+H) — 다시 누르면 풀림" onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('h')}>
          <mark className="mk-hl">형광펜</mark>
        </button>
        <span className="muted small">글자를 고르고 누르면 돼요</span>
      </div>
      <div
        ref={ref}
        className="mk-edit"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline
        data-ph={placeholder}
        style={{ minHeight: `${rows * 1.6 + 1}em` }}
        onInput={emit}
        onBlur={emit}
        onPaste={(e) => {
          // 붙여넣기는 글자만 (다른 곳의 글꼴 · 색은 안 가져옴)
          e.preventDefault();
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            document.execCommand('insertLineBreak');
            // 새 줄은 보통 글씨로 시작 (굵게 · 기울임이 다음 줄로 따라오지 않게)
            if (document.queryCommandState('bold')) document.execCommand('bold');
            if (document.queryCommandState('italic')) document.execCommand('italic');
            emit();
            return;
          }
          if (!(e.ctrlKey || e.metaKey)) return;
          const k = e.key.toLowerCase();
          if (k === 'b' && !e.shiftKey) (e.preventDefault(), cmd('b'));
          else if (k === 'i' && !e.shiftKey) (e.preventDefault(), cmd('i'));
          else if (k === 'h' && e.shiftKey) (e.preventDefault(), cmd('h'));
          else if (k === 'u') e.preventDefault(); // 밑줄은 저장 안 돼서 막음
        }}
      />
    </div>
  );
}

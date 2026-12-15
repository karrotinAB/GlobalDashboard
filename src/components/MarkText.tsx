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
/** 꾸민 글(화면) → 저장할 글(기호) */
function toMark(root: HTMLElement): string {
  let out = '';
  const walk = (n: Node, wrap: { b: boolean; i: boolean; h: boolean }) => {
    if (n.nodeType === 3) {
      out += n.textContent ?? '';
      return;
    }
    if (!(n instanceof HTMLElement)) return;
    const tag = n.tagName;
    if (tag === 'BR') {
      out += '\n';
      return;
    }
    const block = tag === 'DIV' || tag === 'P';
    if (block && out && !out.endsWith('\n')) out += '\n';
    const st = n.style;
    const b = !wrap.b && (tag === 'B' || tag === 'STRONG' || st.fontWeight === 'bold' || Number(st.fontWeight) >= 600);
    const i = !wrap.i && (tag === 'I' || tag === 'EM' || st.fontStyle === 'italic');
    const h = !wrap.h && (tag === 'MARK' || (!!st.backgroundColor && st.backgroundColor !== 'transparent'));
    const inner = { b: wrap.b || b, i: wrap.i || i, h: wrap.h || h };
    const before = out.length;
    n.childNodes.forEach((c) => walk(c, inner));
    let txt = out.slice(before);
    // 꾸민 글 앞뒤 빈칸은 기호 밖으로
    if ((b || i || h) && txt.trim()) {
      const lead = txt.match(/^\s*/)![0];
      const tail = txt.match(/\s*$/)![0];
      let core = txt.trim();
      if (h) core = `==${core}==`;
      if (i) core = `*${core}*`;
      if (b) core = `**${core}**`;
      txt = lead + core + tail;
      out = out.slice(0, before) + txt;
    }
    if (block && n.nextSibling && !out.endsWith('\n')) out += '\n';
  };
  root.childNodes.forEach((c) => walk(c, { b: false, i: false, h: false }));
  return out.replace(/\n$/, '');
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
    <div className="mk-area">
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

// ✍️ 마케팅 회의록 편집기: 노션에서 복사해 붙여도 굵게 · 기울임 · 목록(1. a. i.) · 줄 간격이 그대로
//   저장은 HTML (sanitizeHtml 로 걸러서) — 예전 글(**굵게** 표시 글)은 처음 열 때 HTML 로 바꿔 보여줌
import { useEffect, useRef } from 'react';
import { sanitizeHtml } from '../lib/manuals';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** 예전 글 (**굵게** · *기울임* · ==형광펜== · 줄바꿈) → HTML */
export const markToHtml = (t: string) =>
  esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/==(.+?)==/g, '<mark>$1</mark>')
    .replace(/(^|[^*])\*(?!\s)([^*\n]+?)\*(?!\*)/g, '$1<i>$2</i>')
    .split('\n')
    .map((l) => `<p>${l || '<br>'}</p>`)
    .join('');
export const htmlOf = (it: { bodyHtml?: string; body?: string; note?: string }) => it.bodyHtml ?? (it.body || it.note ? markToHtml(it.body || it.note || '') : '');
export const textOfHtml = (h?: string) => (h ? (new DOMParser().parseFromString(h, 'text/html').body.textContent ?? '') : '');

export function RichView({ html }: { html: string }) {
  return <div className="mk-rich mk-rich-view" dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }} />;
}

export function RichEdit({ value, onChange, placeholder, docKey }: { value: string; onChange: (html: string) => void; placeholder?: string; docKey: string }) {
  const ref = useRef<HTMLDivElement>(null);
  // 다른 회의록으로 바뀔 때만 내용을 새로 넣음 (쓰는 중에는 커서 그대로)
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = sanitizeHtml(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey]);
  const emit = () => ref.current && onChange(ref.current.innerHTML);
  const cmd = (c: string, v?: string) => {
    ref.current?.focus();
    document.execCommand(c, false, v);
    emit();
  };
  const paste = (e: React.ClipboardEvent) => {
    const html = e.clipboardData.getData('text/html');
    const text = e.clipboardData.getData('text/plain');
    e.preventDefault();
    if (html) document.execCommand('insertHTML', false, sanitizeHtml(html));
    else document.execCommand('insertHTML', false, markToHtml(text));
    emit();
  };
  return (
    <div className="mk-rich-wrap">
      <div className="mk-rich-tools">
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('bold')} title="굵게 (Ctrl+B)">
          <b>B</b>
        </button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('italic')} title="기울임 (Ctrl+I)">
          <i>I</i>
        </button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('hiliteColor', '#fff2a8')} title="형광펜">
          <mark>형광펜</mark>
        </button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('insertOrderedList')} title="번호 목록">
          1.
        </button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('insertUnorderedList')} title="글머리 목록">
          •
        </button>
        <span className="muted small">노션에서 복사해 붙여도 서식이 그대로 · Tab 으로 들여쓰기</span>
      </div>
      <div
        ref={ref}
        className="mk-rich mk-rich-edit"
        contentEditable
        suppressContentEditableWarning
        data-ph={placeholder}
        onInput={emit}
        onPaste={paste}
        onKeyDown={(e) => {
          if (e.key === 'Tab') {
            e.preventDefault();
            document.execCommand(e.shiftKey ? 'outdent' : 'indent');
            emit();
          }
        }}
      />
    </div>
  );
}

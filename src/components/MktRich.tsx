// ✍️ 마케팅 회의록 편집기: 노션에서 복사해 붙여도 굵게 · 기울임 · 목록(1. a. i.) · 줄 간격이 그대로
//   저장은 HTML (sanitizeHtml 로 걸러서) — 예전 글(**굵게** 표시 글)은 처음 열 때 HTML 로 바꿔 보여줌
import { useEffect, useRef, useState } from 'react';
import { sanitizeHtml } from '../lib/manuals';
import { applyBold, boldTexts, looksLikeMdList, mdToHtml } from './mdPaste';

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
  return <div className="mk-rich mk-rich-view" dangerouslySetInnerHTML={{ __html: todoify(sanitizeHtml(html)) }} />;
}

/** 할 일 목록: 줄 앞 '[ ]' · '[x]' (노션 체크박스 복사) → 진짜 체크박스 줄 (ul.mn-todo > li[data-checked]) */
export function todoify(html: string): string {
  if (!/\[\s?[xX ]?\s?\]/.test(html) || typeof document === 'undefined') return html;
  const box = document.createElement('div');
  box.innerHTML = html;
  box.querySelectorAll('li').forEach((li) => {
    // 맨 앞 글자 조각 찾기 (굵게 등 안쪽일 수도)
    const w = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
    let t = w.nextNode() as Text | null;
    while (t && !t.textContent?.trim()) t = w.nextNode() as Text | null;
    if (!t || t.parentElement?.closest('li') !== li) return;
    const m = /^\s*\[\s?([xX ]?)\s?\]\s*/.exec(t.textContent ?? '');
    if (!m) return;
    t.textContent = (t.textContent ?? '').slice(m[0].length);
    li.setAttribute('data-checked', m[1].trim() ? 'true' : 'false');
    const ul = li.parentElement;
    if (ul && ul.tagName === 'UL') ul.classList.add('mn-todo');
    else if (ul && ul.tagName === 'OL') {
      const nu = document.createElement('ul');
      nu.className = 'mn-todo';
      while (ul.firstChild) nu.appendChild(ul.firstChild);
      ul.replaceWith(nu);
    }
  });
  return box.innerHTML;
}

export function RichEdit({ value, onChange, placeholder, docKey }: { value: string; onChange: (html: string) => void; placeholder?: string; docKey: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [bubble, setBubble] = useState<{ x: number; y: number } | null>(null);
  // 다른 회의록으로 바뀔 때만 내용을 새로 넣음 (쓰는 중에는 커서 그대로)
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = todoify(sanitizeHtml(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docKey]);
  // 노션처럼: 글자를 고르면 바로 위에 서식 막대
  useEffect(() => {
    const on = () => {
      const s = window.getSelection();
      const el = ref.current;
      if (!s || !el || s.isCollapsed || !s.rangeCount || !el.contains(s.anchorNode)) return setBubble(null);
      const r = s.getRangeAt(0).getBoundingClientRect();
      if (!r.width) return setBubble(null);
      setBubble({ x: Math.max(8, Math.min(r.left + r.width / 2, window.innerWidth - 8)), y: r.top });
    };
    document.addEventListener('selectionchange', on);
    window.addEventListener('scroll', on, true);
    return () => {
      document.removeEventListener('selectionchange', on);
      window.removeEventListener('scroll', on, true);
    };
  }, []);
  const emit = () => ref.current && onChange(ref.current.innerHTML);
  const cmd = (c: string, v?: string) => {
    document.execCommand(c, false, v);
    emit();
  };
  const paste = (e: React.ClipboardEvent) => {
    // 노션 체크박스(<input type=checkbox>)는 걸러지기 전에 '[ ]' · '[x]' 글자로 → 아래 todoify 가 체크박스 줄로
    const html = e.clipboardData.getData('text/html').replace(/<input[^>]*type=["']?checkbox[^>]*>/gi, (m) => (/\bchecked\b/i.test(m) ? '[x] ' : '[ ] '));
    const text = e.clipboardData.getData('text/plain');
    e.preventDefault();
    let out: string;
    // 노션 목록(들여쓰기 단계)은 글 쪽이 정확 → 목록으로 만들고 굵게는 HTML 에서 가져옴
    // 표가 들어 있으면 HTML 그대로 (글 쪽에는 표 모양이 없어서)
    // 체크박스 목록도 HTML 쪽이 제목 · 굵게를 그대로 가져옴
    if (html && (/<table[\s>]/i.test(html) || /^\s*[-*]\s+\[\s?[xX ]?\s?\]/m.test(text) || /\[[ xX]?\]\s/.test(html))) out = html;
    else if (looksLikeMdList(text)) out = applyBold(mdToHtml(text), html ? boldTexts(html) : []);
    else if (html) out = html;
    else out = mdToHtml(text);
    document.execCommand('insertHTML', false, todoify(sanitizeHtml(out)));
    emit();
  };
  // 줄 맨 앞에서 '1. ' · '- ' · '* ' 를 치면 목록으로 (노션처럼)
  const shortcut = (e: React.KeyboardEvent) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      cmd(e.shiftKey ? 'outdent' : 'indent');
      return;
    }
    if (e.key !== ' ') return;
    const s = window.getSelection();
    const n = s?.anchorNode;
    if (!s || !n || n.nodeType !== Node.TEXT_NODE || n.parentElement?.closest('li')) return;
    const before = (n.textContent ?? '').slice(0, s.anchorOffset);
    const todo = /^\[\s?\]$/.test(before);
    const kind = /^\d+\.$/.test(before) ? 'insertOrderedList' : /^[-*]$/.test(before) || todo ? 'insertUnorderedList' : '';
    if (!kind) return;
    e.preventDefault();
    const r = document.createRange();
    r.setStart(n, 0);
    r.setEnd(n, s.anchorOffset);
    r.deleteContents();
    document.execCommand(kind);
    if (todo) {
      const li = window.getSelection()?.anchorNode?.parentElement?.closest('li') ?? (window.getSelection()?.anchorNode as Element | null)?.closest?.('li');
      if (li) {
        li.setAttribute('data-checked', 'false');
        li.parentElement?.classList.add('mn-todo');
      }
    }
    emit();
  };
  const B = ({ c, v, t, children }: { c: string; v?: string; t: string; children: React.ReactNode }) => (
    <button type="button" title={t} onMouseDown={(e) => (e.preventDefault(), cmd(c, v))}>
      {children}
    </button>
  );
  return (
    <div className="mk-rich-wrap">
      <div
        ref={ref}
        className="mk-rich mk-rich-edit"
        contentEditable
        suppressContentEditableWarning
        data-ph={placeholder}
        onInput={emit}
        onPaste={paste}
        onKeyDown={shortcut}
        onMouseDown={(e) => {
          // 체크박스(줄 왼쪽 네모) 누르면 체크 · 해제
          const li = (e.target as HTMLElement).closest('li');
          if (!li || !li.parentElement?.classList.contains('mn-todo')) return;
          if (e.clientX - li.getBoundingClientRect().left > 26) return;
          e.preventDefault();
          li.setAttribute('data-checked', li.getAttribute('data-checked') === 'true' ? 'false' : 'true');
          emit();
        }}
      />
      {bubble && (
        <div className="mk-bubble" style={{ left: bubble.x, top: bubble.y }} onMouseDown={(e) => e.preventDefault()}>
          <B c="bold" t="굵게 (Ctrl+B)">
            <b>B</b>
          </B>
          <B c="italic" t="기울임 (Ctrl+I)">
            <i>i</i>
          </B>
          <B c="underline" t="밑줄 (Ctrl+U)">
            <u>U</u>
          </B>
          <B c="strikeThrough" t="취소선">
            <s>S</s>
          </B>
          <span className="mk-bubble-sep" />
          <B c="hiliteColor" v="#fff2a8" t="형광펜">
            <span className="mk-hl">형광펜</span>
          </B>
          <B c="foreColor" v="#c0392b" t="빨간 글씨">
            <span style={{ color: '#c0392b', fontWeight: 700 }}>A</span>
          </B>
          <B c="removeFormat" t="서식 지우기">
            ⌫
          </B>
        </div>
      )}
      <p className="mk-rich-hint muted small">글자를 고르면 서식 막대가 떠요 · 줄 앞에 1. · - · [] 를 치면 목록 · 체크박스 · Tab 들여쓰기 · 노션에서 붙여넣어도 그대로</p>
    </div>
  );
}

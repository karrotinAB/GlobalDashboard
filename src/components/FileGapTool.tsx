// 📎 매뉴얼 쓰기: 파일 칸에 마우스를 올리면 오른쪽에 '위 · 아래 빈 줄' · '들여쓰기' 조절 버튼
//   빈 줄 = 내용 없는 <p> — 몇 줄인지 숫자로 보여주고 − / ＋ 로 바로 넣고 빼기 (편집기에 input 이벤트를 보내서 저장 표시)
import { useEffect, useRef, useState } from 'react';

const blank = (n: Element | null) => !!n && /^(P|DIV)$/.test(n.tagName) && !n.classList.contains('mn-indent') && !(n.textContent ?? '').replace(/[\s​ ]/g, '') && !n.querySelector('img, a, hr, iframe, video, table');
/** 파일 칸이 들어 있는 줄 (편집기 바로 아래 또는 들여쓰기 칸 안의 p) */
const lineOf = (a: Element, root: HTMLElement) => {
  let b: Element | null = a;
  while (b && b.parentElement && b.parentElement !== root && !b.parentElement.classList.contains('mn-indent') && b.parentElement.tagName !== 'LI') b = b.parentElement;
  return b && b !== root ? b : null;
};
/** 이 줄의 위(-1) · 아래(1) 쪽 형제를 볼 곳 — 들여쓰기 칸의 첫 · 끝 줄이면 칸 바깥으로 */
const edgeOf = (line: Element, dir: 1 | -1, root: HTMLElement) => {
  let b: Element = line;
  while ((dir === 1 ? !b.nextElementSibling : !b.previousElementSibling) && b.parentElement && b.parentElement !== root && b.parentElement.classList.contains('mn-indent')) b = b.parentElement;
  return b;
};
const countBlank = (line: Element, dir: 1 | -1, root: HTMLElement) => {
  let n = 0;
  for (let s = dir === 1 ? edgeOf(line, 1, root).nextElementSibling : edgeOf(line, -1, root).previousElementSibling; s && blank(s); s = dir === 1 ? s.nextElementSibling : s.previousElementSibling) n++;
  return n;
};

export default function FileGapTool({ ed, off }: { ed: React.RefObject<HTMLDivElement | null>; off?: boolean }) {
  const [line, setLine] = useState<Element | null>(null);
  const [, tick] = useState(0);
  const hide = useRef<number>(0);
  useEffect(() => {
    const el = ed.current;
    if (!el || off) return;
    const over = (e: MouseEvent) => {
      const a = (e.target as Element)?.closest?.('a.mn-file');
      if (a && el.contains(a)) {
        window.clearTimeout(hide.current);
        setLine(lineOf(a, el));
      } else {
        window.clearTimeout(hide.current);
        hide.current = window.setTimeout(() => setLine(null), 400);
      }
    };
    const re = () => tick((n) => n + 1);
    el.addEventListener('mouseover', over);
    window.addEventListener('scroll', re, true);
    return () => {
      el.removeEventListener('mouseover', over);
      window.removeEventListener('scroll', re, true);
    };
  }, [ed, off]);
  const root = ed.current;
  if (!line || !root || !root.contains(line) || off) return null;
  const r = line.querySelector('a.mn-file')?.getBoundingClientRect() ?? line.getBoundingClientRect();
  const up = countBlank(line, -1, root);
  const down = countBlank(line, 1, root);
  const change = (dir: 1 | -1, add: boolean) => {
    const edge = edgeOf(line, dir, root);
    if (add) {
      const p = document.createElement('p');
      p.appendChild(document.createElement('br'));
      if (dir === 1) edge.after(p);
      else edge.before(p);
    } else {
      const s = dir === 1 ? edge.nextElementSibling : edge.previousElementSibling;
      if (blank(s)) s!.remove();
    }
    root.dispatchEvent(new Event('input', { bubbles: true }));
    tick((n) => n + 1);
  };
  // 들여쓰기 (Tab · Shift+Tab 과 같은 방식: div.mn-indent 묶음) — 몇 칸 들어갔는지
  let depth = 0;
  for (let x = line.parentElement; x && x !== root; x = x.parentElement) if (x.classList.contains('mn-indent')) depth++;
  const indent = (more: boolean) => {
    const b = line as HTMLElement;
    const par = b.parentElement!;
    if (more) {
      const prev = b.previousElementSibling;
      if (prev?.classList.contains('mn-indent')) prev.appendChild(b);
      else {
        const d = document.createElement('div');
        d.className = 'mn-indent';
        par.insertBefore(d, b);
        d.appendChild(b);
      }
    } else if (par.classList.contains('mn-indent')) {
      // 묶음에서 빼기: 뒤에 남은 줄들은 새 묶음으로 따라감
      const after = [...par.children].slice([...par.children].indexOf(b) + 1);
      par.parentElement!.insertBefore(b, par.nextSibling);
      if (after.length) {
        const d = document.createElement('div');
        d.className = 'mn-indent';
        after.forEach((x) => d.appendChild(x));
        b.after(d);
      }
      if (!par.children.length) par.remove();
    } else return;
    root.dispatchEvent(new Event('input', { bubbles: true }));
    tick((n) => n + 1);
  };
  const Row = ({ dir, n, label }: { dir: 1 | -1; n: number; label: string }) => (
    <span className="fgt-row">
      <span className="fgt-l">{label}</span>
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => change(dir, false)} disabled={!n} title="빈 줄 빼기">
        −
      </button>
      <b>{n}</b>
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => change(dir, true)} title="빈 줄 넣기">
        ＋
      </button>
    </span>
  );
  return (
    <div
      className="fgt"
      style={{ left: Math.min(r.right + 10, window.innerWidth - 190), top: r.top + r.height / 2 }}
      onMouseEnter={() => window.clearTimeout(hide.current)}
      onMouseLeave={() => (hide.current = window.setTimeout(() => setLine(null), 300))}
    >
      <Row dir={-1} n={up} label="↑ 위 빈 줄" />
      <Row dir={1} n={down} label="↓ 아래 빈 줄" />
      <span className="fgt-row">
        <span className="fgt-l">↔ 들여쓰기</span>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => indent(false)} disabled={!depth} title="내어쓰기 (앞으로 · Shift+Tab)">
          ⇤
        </button>
        <b>{depth}</b>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => indent(true)} title="들여쓰기 (뒤로 · Tab)">
          ⇥
        </button>
      </span>
    </div>
  );
}

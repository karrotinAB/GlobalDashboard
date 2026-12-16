// 노션에서 복사한 글(마크다운 꼴) → HTML
//   목록: '1.' 번호 · '*' '-' 글머리, 들여쓰기(공백 2~4칸 · 탭)로 단계 → <ol>/<ul> 겹치기 (보기는 1. → a. → i.)
//   목록 사이에 낀 맨 앞 줄 글(노션의 하위 문단)은 목록이 뒤에 더 이어지면 바로 위 항목 안의 문단으로
//   글자: **굵게** · *기울임* · ~~취소~~ · `코드` · [글](주소) — 마크다운 표시가 없으면 HTML 쪽 굵게 글자를 찾아 입힘
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s: string) =>
  esc(s)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?!\*)/g, '$1<i>$2</i>');

const ITEM = /^(\s*)(\d+[.)]|[*\-•])\s+(.*)$/;
const width = (ws: string) => ws.replace(/\t/g, '    ').length;

/** 붙여넣은 글이 노션식 목록인지 (목록 줄이 2개 이상) */
export const looksLikeMdList = (t: string) => t.split('\n').filter((l) => ITEM.test(l)).length >= 2;

export function mdToHtml(text: string): string {
  const lines = text.replace(/\r/g, '').split('\n');
  const doc = document.implementation.createHTMLDocument('');
  const root = doc.createElement('div');
  type Lv = { indent: number; list: HTMLElement; li: HTMLElement | null; n: number };
  let stack: Lv[] = [];
  const html = (el: HTMLElement, s: string) => (el.innerHTML = inline(s));
  // 뒤에서 처음 나오는 목록 줄이 들여쓴 줄이면 → 지금 목록이 이어지는 것 (이 문단은 위 항목 안)
  const moreListAhead = (i: number) => {
    const next = lines.slice(i + 1).find((l) => ITEM.test(l));
    return !!next && width(ITEM.exec(next)![1]) > 0;
  };
  lines.forEach((raw, i) => {
    const m = ITEM.exec(raw);
    if (m) {
      const ind = width(m[1]);
      const ordered = /\d/.test(m[2]);
      const num = ordered ? parseInt(m[2], 10) : 0;
      while (stack.length && ind < stack[stack.length - 1].indent) stack.pop();
      let top = stack[stack.length - 1];
      const tag = ordered ? 'OL' : 'UL';
      if (top && ind === top.indent && top.list.tagName !== tag) {
        stack.pop();
        top = stack[stack.length - 1];
      }
      if (!top || ind > top.indent) {
        const list = doc.createElement(tag.toLowerCase());
        if (ordered && num > 1) list.setAttribute('start', String(num));
        (top?.li ?? root).appendChild(list);
        top = { indent: ind, list, li: null, n: ordered ? num - 1 : 0 };
        stack.push(top);
      }
      const li = doc.createElement('li');
      html(li, m[3]);
      top.list.appendChild(li);
      top.li = li;
      top.n++;
      return;
    }
    if (!raw.trim()) return; // 빈 줄은 간격만 (목록은 이어짐)
    const p = doc.createElement('p');
    html(p, raw.trim());
    const deep = stack[stack.length - 1];
    if (deep?.li && moreListAhead(i)) deep.li.appendChild(p); // 노션 하위 문단
    else {
      stack = [];
      root.appendChild(p);
    }
  });
  return root.innerHTML;
}

/** HTML 쪽에서 굵게 된 글자들 */
export function boldTexts(html: string): string[] {
  const d = new DOMParser().parseFromString(html, 'text/html');
  const out = new Set<string>();
  d.body.querySelectorAll('b, strong, [style*="font-weight"]').forEach((e) => {
    const st = (e.getAttribute('style') ?? '').match(/font-weight:\s*(\d+|bold)/);
    if (e.tagName === 'SPAN' && !(st && (st[1] === 'bold' || +st[1] >= 600))) return;
    const t = (e.textContent ?? '').trim();
    if (t.length >= 2) out.add(t);
  });
  return [...out].sort((a, b) => b.length - a.length);
}

/** 만든 HTML 에서 그 글자들을 찾아 <b> 로 (이미 굵은 곳은 그대로) */
export function applyBold(html: string, bolds: string[]): string {
  if (!bolds.length) return html;
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const b of bolds) {
    const walker = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT);
    const hits: Text[] = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if ((n.textContent ?? '').includes(b) && !n.parentElement?.closest('b, strong')) hits.push(n as Text);
    for (const t of hits) {
      const i = t.data.indexOf(b);
      if (i < 0) continue;
      const mid = t.splitText(i);
      mid.splitText(b.length);
      const w = d.createElement('b');
      mid.replaceWith(w);
      w.appendChild(mid);
    }
  }
  return d.body.innerHTML;
}

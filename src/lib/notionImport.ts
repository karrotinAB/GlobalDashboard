// 📘 매뉴얼 › 📥 노션에서 가져오기: 노션 '내보내기' 로 받은 파일을 그 모양대로 매뉴얼 페이지로
//   받는 것: .zip (HTML 또는 Markdown 내보내기 · zip 안의 zip 도) · .html · .md
//   하위 페이지(폴더) → 하위 페이지 · 사진(zip 안) → 매뉴얼 사진으로 올림 · 체크리스트 · 콜아웃 · 글자색/배경색 · 토글 · 표 · 코드
//   fflate · marked 는 가져오기를 누를 때만 불러옴
import { uid } from './date';
import { fileBlockHtml, sanitizeHtml, saveManual, uploadManualImage, type ManualPage } from './manuals';

// 노션 색 이름 → 매뉴얼 색
const NOTION: Record<string, { fg: string; bg: string }> = {
  gray: { fg: '#8a817c', bg: '#f1efed' },
  brown: { fg: '#8b5a3c', bg: '#f4ebe4' },
  orange: { fg: '#c76a12', bg: '#fdeedd' },
  yellow: { fg: '#a8840a', bg: '#fff5c2' },
  teal: { fg: '#2e7d4f', bg: '#e2f3e8' },
  green: { fg: '#2e7d4f', bg: '#e2f3e8' },
  blue: { fg: '#2f5f9e', bg: '#e3edfa' },
  purple: { fg: '#7b4aa8', bg: '#efe6f8' },
  pink: { fg: '#b8457a', bg: '#fbe4ef' },
  red: { fg: '#c4362c', bg: '#fde8e6' },
};
/** 노션 아이콘 그림 (콜아웃 · 제목 앞 아이콘) */
const NOTION_ICON = 'img.icon, img.notion-static-icon, .notion-static-icon, img[src*="notion.so/icons"], img[src*="notion-emojis"], img[src*="/icons/"][src$=".svg"]';
const ICON_EMOJI: Record<string, string> = {
  megaphone: '📢', warning: '⚠️', alert: '⚠️', exclamation: '❗', lightbulb: '💡', 'light-bulb': '💡', bulb: '💡', info: 'ℹ️', question: '❓', star: '⭐', check: '✅', checkmark: '✅', pin: '📌', bell: '🔔', book: '📖', fire: '🔥', heart: '❤️', flag: '🚩', gift: '🎁', calendar: '📅', clipboard: '📋', document: '📄', page: '📄', link: '🔗', lock: '🔒', key: '🔑', target: '🎯', rocket: '🚀', chat: '💬', comment: '💬', camera: '📷', video: '🎥', money: '💰', dollar: '💵', globe: '🌐', people: '👥', user: '👤', mail: '✉️', clock: '⏰', search: '🔍', gear: '⚙️', home: '🏠', trophy: '🏆', sparkle: '✨', thumbs: '👍', stop: '⛔', pencil: '✏️', compose: '✏️', bookmark: '🔖', folder: '📁', chart: '📊', graph: '📈',
};
/** 콜아웃 아이콘: 이모지면 글자로, 노션 아이콘 그림(https)이면 작은 그림으로 */
function calloutIcon(doc: Document, emoji: string, src: string): HTMLElement | null {
  if (emoji) {
    const sp = doc.createElement('span');
    sp.className = 'mn-co-ic';
    sp.textContent = emoji;
    return sp;
  }
  // 노션 기본 아이콘 그림(megaphone_blue.svg 등)은 비슷한 이모지로 — 노션 서버에 기대지 않게
  const name = /\/icons\/([a-z-]+)/i.exec(src)?.[1]?.toLowerCase() ?? '';
  const emo = name && Object.entries(ICON_EMOJI).find(([k]) => name.startsWith(k))?.[1];
  if (emo) return calloutIcon(doc, emo, '');
  if (/^https:\/\/[^/]+\/./i.test(src)) {
    // 주소에 파일 경로가 있을 때만 (노션이 가끔 'https://app.notion.comi' 같은 빈 주소를 내보냄)
    const im = doc.createElement('img');
    im.className = 'mn-co-ic';
    im.setAttribute('src', src);
    im.setAttribute('alt', '');
    return im;
  }
  return null;
}
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

type Entries = Map<string, Uint8Array>;
const norm = (p: string) => fixName(p).replace(/\\/g, '/').replace(/^\.\//, '').normalize('NFC');
/** zip 안 한글 파일 이름 살리기: 'UTF-8 표시' 가 없는 zip 은 이름이 깨져서 읽힘 (노션 · 윈도우 압축) → UTF-8 / EUC-KR 로 다시 읽기 */
function fixName(name: string) {
  if (![...name].some((c) => c.charCodeAt(0) > 127) || [...name].some((c) => c.charCodeAt(0) > 255)) return name;
  const bytes = Uint8Array.from([...name].map((c) => c.charCodeAt(0)));
  for (const enc of ['utf-8', 'euc-kr']) {
    try {
      return new TextDecoder(enc, { fatal: true }).decode(bytes);
    } catch {
      /* 다음 */
    }
  }
  return name;
}
const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const extOf = (p: string) => p.slice(p.lastIndexOf('.') + 1).toLowerCase();
/** 'a/b/../c.png' 같은 것 풀기 */
function join(dir: string, rel: string) {
  const out: string[] = dir ? dir.split('/') : [];
  for (const part of rel.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}
const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};
// 노션 파일 이름 끝의 id (' 1a2b3c…' 32자리) 떼기
const cleanName = (s: string) => s.replace(/\s+[0-9a-f]{32}$/i, '').trim();

async function readAll(files: File[]): Promise<Entries> {
  const { unzipSync } = await import('fflate');
  const out: Entries = new Map();
  const addZip = (data: Uint8Array, prefix: string, depth: number) => {
    const z = unzipSync(data);
    for (const [name, bytes] of Object.entries(z)) {
      if (name.endsWith('/') || name.startsWith('__MACOSX')) continue;
      const p = norm(prefix + name);
      if (p.toLowerCase().endsWith('.zip') && depth < 3) addZip(bytes, '', depth + 1); // 노션은 zip 안에 zip 을 넣어 줄 때가 있음
      else out.set(p, bytes);
    }
  };
  for (const f of files) {
    const data = new Uint8Array(await f.arrayBuffer());
    if (f.name.toLowerCase().endsWith('.zip')) addZip(data, '', 0);
    else out.set(norm(f.name), data);
  }
  return out;
}

const color = (el: HTMLElement) => {
  const cls = [...el.classList];
  for (const c of cls) {
    const m = c.match(/^(?:highlight|block-color)-([a-z]+?)(_background)?$/);
    if (!m || !NOTION[m[1]]) continue;
    if (m[2]) el.style.backgroundColor = NOTION[m[1]].bg;
    else el.style.color = NOTION[m[1]].fg;
  }
};

/** 노션 HTML 내보내기 한 장 → { 제목, 아이콘, 본문 html (사진 주소는 아직 zip 안 경로) } */
function fromNotionHtml(text: string) {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const title = doc.querySelector('.page-title')?.textContent?.trim() || doc.title || '';
  const iconText = doc.querySelector('.page-header-icon')?.textContent?.trim() ?? '';
  const icon = iconText && [...iconText].length <= 4 ? iconText : undefined;
  const body = (doc.querySelector('.page-body') as HTMLElement | null) ?? doc.body;
  body.querySelectorAll<HTMLElement>('[class*="highlight-"],[class*="block-color-"]').forEach(color);
  // <mark> 는 기본 노란 배경이 붙어서 → <span> (색만 남김)
  body.querySelectorAll('mark').forEach((m) => {
    const sp = doc.createElement('span');
    sp.setAttribute('style', m.getAttribute('style') ?? '');
    [...m.childNodes].forEach((c) => sp.appendChild(c));
    m.replaceWith(sp);
  });
  // 노션 들여쓴 하위 블록
  body.querySelectorAll('div.indented').forEach((d) => (d.className = 'mn-indent'));
  // 체크리스트
  body.querySelectorAll('ul.to-do-list').forEach((ul) => {
    ul.className = 'mn-todo';
    ul.querySelectorAll(':scope > li').forEach((li) => {
      li.setAttribute('data-checked', li.querySelector('.checkbox-on') ? 'true' : 'false');
      li.querySelectorAll('.checkbox').forEach((c) => c.remove());
    });
  });
  // 콜아웃: 아이콘 칸은 빼고 내용만 💡 상자로
  // 노션 콜아웃: 예전 내보내기는 <figure class=callout>, 요즘은 <aside class=callout data-notion-callout>
  body.querySelectorAll('figure.callout, aside.callout, [data-notion-callout]').forEach((f) => {
    const d = doc.createElement('div');
    d.className = 'mn-callout';
    // 노션 아이콘(📢 그림 · 이모지)은 상자 왼쪽 작은 아이콘으로 (그대로 두면 그림이 화면만큼 커짐)
    const icImg = f.querySelector<HTMLImageElement>(NOTION_ICON);
    const icSrc = icImg?.getAttribute('src') ?? '';
    f.querySelectorAll(NOTION_ICON).forEach((i) => i.remove());
    const parts = [...f.children].filter((c) => c.textContent?.trim() || c.querySelector('img'));
    const iconOnly = (c: Element) => !c.querySelector('img') && /^\p{Extended_Pictographic}[\uFE0F\u200D\p{Extended_Pictographic}]*$/u.test(c.textContent?.trim() ?? '');
    const emo = parts.length > 1 && iconOnly(parts[0]) ? parts[0].textContent!.trim() : '';
    const content = emo ? parts.slice(1) : parts;
    const ic = calloutIcon(doc, emo, icSrc);
    if (ic) d.appendChild(ic);
    content.forEach((c) => d.appendChild(c));
    if ((f as HTMLElement).style.backgroundColor) d.style.backgroundColor = (f as HTMLElement).style.backgroundColor;
    f.replaceWith(d);
  });
  // 남은 노션 아이콘 그림도 빼기 (상자 아이콘은 두고)
  body.querySelectorAll(NOTION_ICON).forEach((i) => !i.classList.contains('mn-co-ic') && i.remove());
  // 사진 (figure.image) · 캡션
  body.querySelectorAll('figure.image, figure').forEach((f) => {
    const img = f.querySelector('img');
    if (!img) return;
    const box = doc.createElement('div');
    const im = doc.createElement('img');
    im.setAttribute('src', img.getAttribute('src') ?? f.querySelector('a')?.getAttribute('href') ?? '');
    // 노션에서 줄여 둔 크기 → 작게 · 중간 · 크게
    const w = Number((img.getAttribute('style') ?? '').match(/width:\s*(\d+)/)?.[1] ?? 0);
    im.className = w && w <= 320 ? 'mn-img-s' : w && w <= 560 ? 'mn-img-m' : 'mn-img-l';
    box.appendChild(im);
    const cap = f.querySelector('figcaption')?.textContent?.trim();
    if (cap) {
      const p = doc.createElement('p');
      p.style.color = NOTION.gray.fg;
      p.textContent = cap;
      box.appendChild(p);
    }
    f.replaceWith(...box.childNodes);
  });
  // 하위 페이지 링크 → '📄 이름' 글자 (하위 페이지는 따로 만들어짐)
  body.querySelectorAll('figure.link-to-page').forEach((f) => {
    const p = doc.createElement('p');
    p.textContent = `📄 ${f.textContent?.trim() ?? ''}`;
    f.replaceWith(p);
  });
  // 토글 → 매뉴얼 토글 (▸ 누르면 접고 펴기) · 안쪽 토글부터
  [...body.querySelectorAll('details')].reverse().forEach((d) => {
    const s = d.querySelector(':scope > summary');
    const box = doc.createElement('div');
    box.className = 'mn-toggle';
    box.setAttribute('data-open', 'false');
    // 제목 토글: 노션은 <summary style="font-size:1.5em"> 처럼 크기로 표시
    const fs = Number((s?.getAttribute('style') ?? '').match(/font-size:\s*([\d.]+)em/)?.[1] ?? 0);
    const hTag = s?.querySelector('h1,h2,h3')?.tagName.toLowerCase() ?? (fs >= 1.8 ? 'h1' : fs >= 1.4 ? 'h2' : fs >= 1.15 ? 'h3' : undefined);
    const h = doc.createElement(hTag ?? 'p');
    h.className = 'mn-toggle-h';
    h.innerHTML = (s?.querySelector('h1,h2,h3') ?? s)?.innerHTML ?? '';
    if (!h.innerHTML.trim()) h.innerHTML = '<br>';
    s?.remove();
    const b = doc.createElement('div');
    b.className = 'mn-toggle-b';
    [...d.childNodes].forEach((c) => b.appendChild(c));
    if (!b.childNodes.length || !b.textContent?.trim() && !b.querySelector('img')) b.innerHTML = '<p><br></p>';
    box.append(h, b);
    // 노션은 토글을 <ul class="toggle"><li> 로 감쌈 → 벗기기
    const li = d.parentElement?.tagName === 'LI' ? d.parentElement : null;
    const ul = li?.parentElement;
    if (li && ul && ul.classList.contains('toggle') && ul.children.length === 1) ul.replaceWith(box);
    else if (li && ul && ul.classList.contains('toggle')) {
      li.remove();
      ul.before(box);
    } else d.replaceWith(box);
  });
  // 노션 목록은 줄마다 <ul> 하나씩 → 이어진 것끼리 합치기
  body.querySelectorAll('ul + ul, ol + ol').forEach((l) => {
    const prev = l.previousElementSibling;
    if (prev && prev.tagName === l.tagName && prev.className === l.className) {
      [...l.children].forEach((c) => prev.appendChild(c));
      l.remove();
    }
  });
  return { title, icon, html: body.innerHTML };
}

/** 노션 Markdown 내보내기 한 장 */
async function fromNotionMd(text: string) {
  const { marked } = await import('marked');
  let md = text.replace(/^﻿/, '');
  let title = '';
  const m = md.match(/^#\s+(.+)\n?/);
  if (m) {
    title = m[1].trim();
    md = md.slice(m[0].length);
  }
  // <aside> 콜아웃: 안쪽 줄 · 빈 줄까지 통째로 따로 읽어서 상자 하나로 (아이콘 그림 · 이모지는 빼기)
  const callouts: { md: string; emoji: string; src: string }[] = [];
  md = md.replace(/<aside>([\s\S]*?)<\/aside>/gi, (_, inner: string) => {
    const src = /^\s*<img[^>]*src="([^"]+)"/i.exec(inner)?.[1] ?? '';
    let clean = inner.replace(/^\s*<img[^>]*>\s*/i, '');
    const emoji = /^\s*(\p{Extended_Pictographic}[\uFE0F\u200D\p{Extended_Pictographic}]*)/u.exec(clean)?.[1] ?? '';
    if (emoji) clean = clean.replace(/^\s*\p{Extended_Pictographic}[\uFE0F\u200D\p{Extended_Pictographic}]*\s*/u, '');
    callouts.push({ md: clean, emoji, src });
    return `\n\n<div class="mn-callout" data-cid="${callouts.length - 1}"></div>\n\n`;
  });
  const html = await marked.parse(md, { gfm: true, breaks: false });
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const d of [...doc.querySelectorAll<HTMLElement>('div.mn-callout[data-cid]')]) {
    const c = callouts[Number(d.dataset.cid)];
    d.innerHTML = c ? await marked.parse(c.md, { gfm: true, breaks: false }) : '';
    const ic = c ? calloutIcon(doc, c.emoji, c.src) : null;
    if (ic) d.prepend(ic);
    d.removeAttribute('data-cid');
  }
  // - [ ] 체크리스트
  doc.querySelectorAll('li > input[type=checkbox]').forEach((cb) => {
    const li = cb.parentElement!;
    li.setAttribute('data-checked', (cb as HTMLInputElement).checked || cb.hasAttribute('checked') ? 'true' : 'false');
    li.parentElement?.classList.add('mn-todo');
    cb.remove();
  });
  // <aside> = 노션 콜아웃
  doc.querySelectorAll('aside').forEach((a) => {
    const d = doc.createElement('div');
    d.className = 'mn-callout';
    d.innerHTML = a.innerHTML.replace(/^(\s*(?:<p>)?\s*)\p{Extended_Pictographic}\uFE0F?\s*/u, '$1'); // 맨 앞 아이콘 빼기
    a.replaceWith(d);
  });
  doc.querySelectorAll(NOTION_ICON).forEach((i) => !i.classList.contains('mn-co-ic') && i.remove());
  doc.querySelectorAll('img:not(.mn-co-ic)').forEach((i) => i.classList.add('mn-img-l'));
  return { title, icon: undefined as string | undefined, html: doc.body.innerHTML };
}

/** 본문 안 사진: zip 안 경로면 올리고 주소 바꿈 · 인터넷 주소면 그대로 · 못 찾으면 뺌 */
type Stat = { images: number; files: number; missing: string[]; failed: string };
async function fixImages(html: string, pageId: string, pagePath: string, entries: Entries, st: Stat) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const dir = dirOf(pagePath);
  for (const img of [...doc.querySelectorAll('img')]) {
    const src = img.getAttribute('src') ?? '';
    if (/^https:\/\//i.test(src)) continue;
    const href = img.closest('a')?.getAttribute('href') ?? '';
    const cands = [src, href].filter((x) => x && !/^https?:/i.test(x)).map((x) => join(dir, safeDecode(x.split('#')[0].split('?')[0]).normalize('NFC')));
    const base = (x: string) => x.split('/').pop()!.toLowerCase();
    let path = cands.find((c) => entries.has(c));
    if (!path) path = [...entries.keys()].find((k) => cands.some((c) => base(k) === base(c)) && MIME[extOf(k)]);
    const bytes = path ? entries.get(path) : undefined;
    const mime = path ? MIME[extOf(path)] : undefined;
    if (!path || !bytes || !mime) {
      st.missing.push(safeDecode(src).split('/').pop() || src);
      img.remove();
      continue;
    }
    const file = new File([new Uint8Array(bytes)], path.split('/').pop() || 'image', { type: mime });
    try {
      img.setAttribute('src', await uploadManualImage(pageId, file));
      st.images++;
    } catch (e) {
      st.failed = e instanceof Error ? e.message : String(e);
      img.remove();
    }
  }
  // 첨부 파일 (zip 안 PDF · 엑셀 등 링크) → 올리고 📎 받기 칸으로
  for (const a of [...doc.querySelectorAll('a[href]')]) {
    const href = a.getAttribute('href') ?? '';
    if (/^(https?:|mailto:|#)/i.test(href) || /\.(html?|md)$/i.test(href.split('#')[0])) continue;
    const path = join(dir, safeDecode(href.split('#')[0].split('?')[0]).normalize('NFC'));
    const name = path.split('/').pop() || 'file';
    const key = entries.has(path) ? path : [...entries.keys()].find((k) => k.split('/').pop()!.toLowerCase() === name.toLowerCase());
    const bytes = key ? entries.get(key) : undefined;
    if (!bytes) continue;
    try {
      const url = await uploadManualImage(pageId, new File([new Uint8Array(bytes)], name, { type: 'application/octet-stream' }));
      const tmp = doc.createElement('div');
      tmp.innerHTML = fileBlockHtml(url, name, bytes.length);
      const fig = a.closest('figure');
      (fig ?? a).replaceWith(...tmp.childNodes);
      st.files++;
    } catch (e) {
      st.failed = e instanceof Error ? e.message : String(e);
    }
  }
  return doc.body.innerHTML;
}

export type ImportResult = { pages: number; images: number; files: number; missing: string[]; failed: string; rootIds: string[] };

/** 노션 내보내기 파일들 → 매뉴얼 페이지 (parentId 아래로) */
export async function importNotion(files: File[], o: { me: string; myName: string; parentId: string | null; startOrder: number; onProgress?: (msg: string) => void; scope?: string }): Promise<ImportResult> {
  o.onProgress?.('파일 여는 중…');
  const entries = await readAll(files);
  const dec = new TextDecoder();
  const pagePaths = [...entries.keys()].filter((p) => /\.(html?|md)$/i.test(p) && !/(^|\/)index\.html?$/i.test(p)).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
  if (!pagePaths.length) throw new Error('노션 페이지(.html · .md)가 없어요 — 노션에서 내보내기 한 zip 을 그대로 올려 주세요');
  // 페이지 id 먼저 (하위 페이지 = '부모 페이지 이름' 폴더 안)
  const idOf = new Map(pagePaths.map((p) => [p.replace(/\.(html?|md)$/i, ''), uid()]));
  const roots: string[] = [];
  const st: Stat = { images: 0, files: 0, missing: [], failed: '' };
  let order = o.startOrder;
  const childOrder = new Map<string, number>();
  for (const [i, path] of pagePaths.entries()) {
    o.onProgress?.(`페이지 ${i + 1}/${pagePaths.length} 가져오는 중…`);
    const key = path.replace(/\.(html?|md)$/i, '');
    const id = idOf.get(key)!;
    const parentKey = dirOf(path);
    const parentId = idOf.get(parentKey) ?? (parentKey ? [...idOf.entries()].find(([k]) => dirOf(k) === dirOf(parentKey) && cleanName(k.split('/').pop()!) === cleanName(parentKey.split('/').pop()!))?.[1] : undefined) ?? null;
    const text = dec.decode(entries.get(path)!);
    const conv = /\.md$/i.test(path) ? await fromNotionMd(text) : fromNotionHtml(text);
    const html = sanitizeHtml(await fixImages(conv.html, id, path, entries, st));
    const fileTitle = cleanName(safeDecode(key.split('/').pop() ?? ''));
    const now = new Date().toISOString();
    const n = parentId ? (childOrder.get(parentId) ?? 0) + 1 : ++order;
    if (parentId) childOrder.set(parentId, n);
    const page: ManualPage = { id, title: conv.title || fileTitle || '가져온 페이지', icon: conv.icon || '📄', parentId: parentId ?? o.parentId, order: n, html, createdAt: now, createdBy: o.me, updatedAt: now, updatedBy: o.me, updatedName: o.myName, ...(o.scope ? { scope: o.scope } : {}) };
    await saveManual(page);
    if (!parentId) roots.push(id);
  }
  return { pages: pagePaths.length, ...st, rootIds: roots };
}

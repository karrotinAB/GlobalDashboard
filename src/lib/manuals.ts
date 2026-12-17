// 도구함 › 📘 매뉴얼 (노션처럼): 페이지 · 하위 페이지 · 글 꾸미기 · 사진
//   manuals/{id} = { title, icon, parentId, order, html, createdAt, createdBy, updatedAt, updatedBy, updatedName }
//   사진: Storage manuals/{id}/{파일} · 로컬 모드는 이 브라우저(localStorage)에 글자로
//   html 은 저장할 때 · 보여줄 때 둘 다 sanitizeHtml 로 걸러냄 (허락한 태그 · 속성만)
import { nameMeta } from './fileMeta';
import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { auth, db, storage } from '../firebase';
import { DATA_MODE } from '../data/store';

export interface ManualPage {
  id: string;
  title: string;
  icon?: string;
  parentId?: string | null;
  order: number;
  html: string;
  createdAt: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
  updatedName?: string;
  tags?: string[]; // 컬렉션 (책 표지에 붙는 태그)
  starredBy?: string[]; // ★ 별표 한 사람 (이메일)
  // 📝 임시 저장본: 쓰는 사람만 이어서 씀 · 라이브러리에는 '저장'한 것(title · html)만 보임 · 저장하면 null
  scope?: string; // 'mkt' = 마케팅 자료실에서 가져온 페이지 (매뉴얼 라이브러리에는 안 보임)
  draft?: { title: string; icon: string; html: string; at: string; by: string; byName?: string } | null;
}

const LS = 'gd:manuals';
const readLocal = (): ManualPage[] => {
  try {
    return JSON.parse(localStorage.getItem(LS) ?? '[]') as ManualPage[];
  } catch {
    return [];
  }
};
const writeLocal = (l: ManualPage[]) => {
  localStorage.setItem(LS, JSON.stringify(l));
  window.dispatchEvent(new Event('gd-manuals'));
};

/** 매뉴얼 페이지 전부 (이 화면을 열었을 때만 읽음) */
export function useManuals(scope = ''): ManualPage[] | null {
  const [list, setList] = useState<ManualPage[] | null>(null);
  useEffect(() => {
    if (DATA_MODE === 'local') {
      const load = () => setList(readLocal().filter((p) => (p.scope ?? '') === scope));
      load();
      window.addEventListener('gd-manuals', load);
      return () => window.removeEventListener('gd-manuals', load);
    }
    return onSnapshot(
      collection(db, 'manuals'),
      (snap) => setList(snap.docs.filter((d) => !d.id.startsWith('_') && ((d.data().scope as string | undefined) ?? '') === scope).map((d) => ({ ...(d.data() as Omit<ManualPage, 'id'>), id: d.id }))), // _ 로 시작하는 건 설정 (책 아님)
      () => setList([]),
    );
  }, [scope]);
  return list;
}

/** 컬렉션(태그)별 책 색: manuals/_tagColors = { colors: { 태그: '#hex' }, createdBy } (매뉴얼과 같은 권한이라 규칙을 따로 안 올려도 됨) · 정하지 않은 태그는 차례대로 기본 색 */
const TAG_DOC = '_tagColors';
export function useTagColors(): Record<string, string> {
  const [c, setC] = useState<Record<string, string>>({});
  useEffect(() => {
    if (DATA_MODE === 'local') {
      const load = () => {
        try {
          setC(JSON.parse(localStorage.getItem('gd:manualTagColors') || '{}'));
        } catch {
          setC({});
        }
      };
      load();
      window.addEventListener('gd-manual-tags', load);
      return () => window.removeEventListener('gd-manual-tags', load);
    }
    return onSnapshot(
      doc(db, 'manuals', TAG_DOC),
      (d) => setC(((d.data() as { colors?: Record<string, string> } | undefined)?.colors) ?? {}),
      () => setC({}),
    );
  }, []);
  return c;
}
export async function saveTagColors(colors: Record<string, string>) {
  if (DATA_MODE === 'local') {
    localStorage.setItem('gd:manualTagColors', JSON.stringify(colors));
    window.dispatchEvent(new Event('gd-manual-tags'));
    return;
  }
  const ref = doc(db, 'manuals', TAG_DOC);
  try {
    await updateDoc(ref, { colors }); // 있으면 색만 바꿈 (만든 사람 그대로)
  } catch {
    await setDoc(ref, { colors, createdBy: auth.currentUser?.email ?? '' }); // 처음이면 만들기
  }
}

export async function saveManual(p: ManualPage) {
  const clean = JSON.parse(JSON.stringify({ ...p, html: sanitizeHtml(p.html) })) as ManualPage;
  if (DATA_MODE === 'local') return writeLocal([...readLocal().filter((x) => x.id !== p.id), clean]);
  const { id, ...rest } = clean;
  await setDoc(doc(db, 'manuals', id), rest);
}

/** 몇 칸만 고치기 (다른 사람이 같이 고친 칸은 그대로 둠) */
export async function patchManual(id: string, data: Partial<Omit<ManualPage, 'id'>>) {
  const d = data.draft ? { ...data, draft: { ...data.draft, html: sanitizeHtml(data.draft.html) } } : data;
  const clean = JSON.parse(JSON.stringify(d.html !== undefined ? { ...d, html: sanitizeHtml(d.html) } : d)) as Partial<ManualPage>;
  if (DATA_MODE === 'local') return writeLocal(readLocal().map((x) => (x.id === id ? { ...x, ...clean } : x)));
  await updateDoc(doc(db, 'manuals', id), clean);
}

export async function deleteManual(id: string) {
  if (DATA_MODE === 'local') return writeLocal(readLocal().filter((x) => x.id !== id));
  await deleteDoc(doc(db, 'manuals', id));
}

/** 너무 오래 걸리면 멈추지 말고 오류로 */
function withTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  return new Promise((res, rej) => {
    const t = window.setTimeout(() => rej(new Error(msg)), ms);
    p.then((v) => (window.clearTimeout(t), res(v)), (e) => (window.clearTimeout(t), rej(e)));
  });
}

const MIMES: Record<string, string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', txt: 'text/plain; charset=utf-8', csv: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', json: 'text/plain; charset=utf-8', log: 'text/plain; charset=utf-8', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', hwp: 'application/x-hwp', zip: 'application/zip' };
/** 파일 이름 → 종류 (미리보기가 브라우저에서 바로 열리게: PDF · 글자 파일은 inline 으로) */
export const mimeOf = (name: string, given?: string) => {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  return MIMES[ext] ?? (given || 'application/octet-stream');
};

/** 첨부 파일 한 칸 (📎 이름 · 크기 → 누르면 받기) */
export function fileBlockHtml(url: string, name: string, size: number) {
  const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const kb = size >= 1024 * 1024 ? `${(size / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(size / 1024))}KB`;
  return `<p><a class="mn-file" href="${esc(url)}" target="_blank" rel="noreferrer noopener">📎 ${esc(name)} · ${kb}</a></p>`;
}

/** 구글 드라이브 · 문서 · 슬라이드 · 시트 링크 → 미리보기 주소 (아니면 '')
 *  큰 파일은 드라이브에 두고 링크만 넣음 → 우리 저장소 · 내려받기 요금이 안 나감 */
export function drivePreview(url: string): string {
  try {
    const u = new URL(url);
    if (u.hostname === 'drive.google.com') {
      const id = /\/file\/d\/([\w-]+)/.exec(u.pathname)?.[1] ?? (u.pathname === '/open' ? u.searchParams.get('id') : null);
      return id ? `https://drive.google.com/file/d/${id}/preview` : '';
    }
    if (u.hostname === 'docs.google.com') {
      const m = /^\/(presentation|document|spreadsheets)\/d\/([\w-]+)/.exec(u.pathname);
      return m ? `https://docs.google.com/${m[1]}/d/${m[2]}/preview` : '';
    }
  } catch {
    /* 주소 아님 */
  }
  return '';
}
export function driveBlockHtml(url: string, name: string) {
  const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return `<p><a class="mn-file" href="${esc(url)}" target="_blank" rel="noreferrer noopener">📎 ${esc(name)} · 드라이브</a></p>`;
}

/** 사진 올리기 → 주소 (로컬 모드는 data: 주소) */
export async function uploadManualImage(pageId: string, file: File): Promise<string> {
  if (DATA_MODE === 'local') {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.onerror = () => rej(fr.error);
      fr.readAsDataURL(file);
    });
  }
  const name = (file.name || 'image.png').replace(/[^\w.\-가-힣]/g, '_');
  const r = storageRef(storage, `manuals/${pageId}/${Date.now()}-${name}`);
  await withTimeout(uploadBytes(r, file, nameMeta(file.name || name, mimeOf(file.name, file.type))), 60000, '사진 올리기가 1분 넘게 안 끝나요 (deploy.bat 로 사진 저장 규칙이 올라갔는지 · 인터넷 확인)');
  return getDownloadURL(r);
}

// ---------- HTML 거르기 (허락한 것만 남김) ----------
const TAGS = new Set(['P', 'DIV', 'BR', 'H1', 'H2', 'H3', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'STRIKE', 'DEL', 'SPAN', 'A', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE', 'HR', 'IMG', 'MARK', 'FIGURE', 'FIGCAPTION', 'SUB', 'SUP', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH']);
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'TITLE', 'HEAD', 'SVG', 'MATH', 'FORM', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'TEMPLATE', 'NOSCRIPT']);
const CLASSES = new Set(['mn-callout', 'mn-todo', 'mn-done', 'mn-img-s', 'mn-img-m', 'mn-img-l', 'mn-c-gray', 'mn-c-blue', 'mn-c-green', 'mn-c-yellow', 'mn-c-red', 'mn-c-purple', 'mn-toggle', 'mn-toggle-h', 'mn-toggle-b', 'mn-indent', 'mn-file', 'mn-co-ic']);
const okColor = (v: string) => /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i.test(v.trim());
const okUrl = (v: string) => /^(https?:|mailto:|#)/i.test(v.trim()) || (DATA_MODE === 'local' && /^data:/i.test(v.trim())); // 로컬 모드 첨부는 data: 주소
const okImg = (v: string) => /^https:\/\//i.test(v.trim()) || /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(v.trim());

function cleanNode(n: Node, out: Document): Node | null {
  if (n.nodeType === Node.TEXT_NODE) return out.createTextNode(n.textContent ?? '');
  if (n.nodeType !== Node.ELEMENT_NODE) return null;
  const el = n as Element;
  const tag = el.tagName.toUpperCase();
  if (DROP.has(tag)) return null;
  const kids = () => [...el.childNodes].map((c) => cleanNode(c, out)).filter((x): x is Node => !!x);
  if (!TAGS.has(tag) && tag !== 'FONT') {
    // 모르는 태그: 안의 글자만 남김
    const f = out.createDocumentFragment();
    kids().forEach((k) => f.appendChild(k));
    return f;
  }
  const e = out.createElement(tag === 'FONT' ? 'span' : tag.toLowerCase());
  if (tag === 'FONT' && el.getAttribute('color') && okColor(el.getAttribute('color')!)) e.setAttribute('style', `color: ${el.getAttribute('color')}`);
  const cls = (el.getAttribute('class') ?? '').split(/\s+/).filter((c) => CLASSES.has(c));
  if (cls.length) e.setAttribute('class', cls.join(' '));
  const style = el.getAttribute('style');
  if (style) {
    const keep = style
      .split(';')
      .map((x) => x.split(':').map((y) => y.trim()))
      .filter(([k, v]) => v && ((k === 'color' || k === 'background-color') ? okColor(v) : k === 'text-align' ? /^(left|right|center|justify)$/.test(v) : k === 'font-weight' ? /^(bold|[1-9]00)$/.test(v) : k === 'font-style' ? v === 'italic' : k === 'text-decoration' || k === 'text-decoration-line' ? /^(underline|line-through|none)(\s+(underline|line-through))?$/.test(v) : false))
      .map(([k, v]) => `${k}: ${v}`)
      .join('; ');
    if (keep) e.setAttribute('style', keep);
  }
  if (tag === 'OL' && /^\d{1,4}$/.test(el.getAttribute('start') ?? '')) e.setAttribute('start', el.getAttribute('start')!);
  if (tag === 'OL' && /^[1aAiI]$/.test(el.getAttribute('type') ?? '')) e.setAttribute('type', el.getAttribute('type')!); // 노션 a. b. · i. ii.
  if (tag === 'A') {
    const h = el.getAttribute('href') ?? '';
    if (okUrl(h)) {
      e.setAttribute('href', h);
      e.setAttribute('target', '_blank');
      e.setAttribute('rel', 'noreferrer noopener');
    }
  }
  if (tag === 'IMG') {
    const s = el.getAttribute('src') ?? '';
    if (!okImg(s)) return null;
    e.setAttribute('src', s);
    const alt = el.getAttribute('alt');
    if (alt) e.setAttribute('alt', alt.slice(0, 200));
    return e;
  }
  if (tag === 'DIV' && el.hasAttribute('data-open')) e.setAttribute('data-open', el.getAttribute('data-open') === 'true' ? 'true' : 'false');
  if (tag === 'LI' && el.hasAttribute('data-checked')) e.setAttribute('data-checked', el.getAttribute('data-checked') === 'true' ? 'true' : 'false');
  if ((tag === 'TD' || tag === 'TH') && el.getAttribute('colspan')) e.setAttribute('colspan', String(Math.min(20, Number(el.getAttribute('colspan')) || 1)));
  kids().forEach((k) => e.appendChild(k));
  return e;
}

/** 허락한 태그 · 속성만 남긴 HTML */
export function sanitizeHtml(html: string): string {
  if (typeof DOMParser === 'undefined') return '';
  const src = new DOMParser().parseFromString(`<body>${html ?? ''}</body>`, 'text/html');
  const out = document.implementation.createHTMLDocument('');
  const box = out.createElement('div');
  [...src.body.childNodes].forEach((c) => {
    const k = cleanNode(c, out);
    if (k) box.appendChild(k);
  });
  return box.innerHTML;
}

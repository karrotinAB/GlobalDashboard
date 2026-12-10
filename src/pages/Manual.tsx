// 도구함 › 📘 매뉴얼 — 노션처럼: 왼쪽 페이지 목록(하위 페이지) · 오른쪽 문서 (바로 고치고 저절로 저장)
//   글 꾸미기: 제목 1·2·3 · 굵게 · 기울임 · 밑줄 · 취소선 · 글자색 · 형광펜 · 목록 · 체크리스트 · 인용 · 💡 콜아웃 · 코드 · 구분선 · 링크 · 사진
//   '/' 를 치면 블록 메뉴 · '# ' '## ' '- ' '1. ' '[] ' '> ' 로 바로 바꾸기 · 사진은 붙여넣기 · 끌어다 놓기도
//   모두 보고 고침 (IT 검토용 계정은 보기만) · 지우기는 만든 사람 · 관리자
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent, type ReactNode } from 'react';
import { useAccess } from '../components/AuthGate';
import { uid } from '../lib/date';
import { deleteManual, sanitizeHtml, saveManual, uploadManualImage, useManuals, type ManualPage } from '../lib/manuals';

const ICONS = ['📄', '📘', '📗', '📕', '📙', '📝', '📌', '📎', '💡', '✅', '⚠️', '🚚', '📦', '🧾', '💰', '🌏', '🏪', '🧰', '⚙️', '🔑', '📊', '📅', '🤝', '🎯', '⭐', '❓'];
const COLORS: { name: string; fg: string; bg: string }[] = [
  { name: '기본', fg: 'inherit', bg: 'transparent' },
  { name: '회색', fg: '#8a817c', bg: '#f1efed' },
  { name: '빨강', fg: '#c4362c', bg: '#fde8e6' },
  { name: '주황', fg: '#c76a12', bg: '#fdeedd' },
  { name: '노랑', fg: '#a8840a', bg: '#fff5c2' },
  { name: '초록', fg: '#2e7d4f', bg: '#e2f3e8' },
  { name: '파랑', fg: '#2f5f9e', bg: '#e3edfa' },
  { name: '보라', fg: '#7b4aa8', bg: '#efe6f8' },
];
type BlockKey = 'p' | 'h1' | 'h2' | 'h3' | 'ul' | 'ol' | 'todo' | 'quote' | 'callout' | 'toggle' | 'code' | 'hr' | 'image';
const BLOCKS: { key: BlockKey; label: string; icon: string; hint: string; words: string }[] = [
  { key: 'p', label: '본문', icon: '¶', hint: '보통 글', words: 'text p 본문 글' },
  { key: 'h1', label: '제목 1', icon: 'H1', hint: '큰 제목', words: 'h1 heading 제목 큰' },
  { key: 'h2', label: '제목 2', icon: 'H2', hint: '중간 제목', words: 'h2 heading 제목 중간' },
  { key: 'h3', label: '제목 3', icon: 'H3', hint: '작은 제목', words: 'h3 heading 제목 작은' },
  { key: 'ul', label: '글머리 목록', icon: '•', hint: '- 띄어쓰기', words: 'ul bullet list 목록 글머리' },
  { key: 'ol', label: '번호 목록', icon: '1.', hint: '1. 띄어쓰기', words: 'ol number list 번호 목록' },
  { key: 'todo', label: '체크리스트', icon: '☑', hint: '[] 띄어쓰기', words: 'todo check 체크 할일' },
  { key: 'quote', label: '인용', icon: '❝', hint: '" 띄어쓰기', words: 'quote 인용' },
  { key: 'callout', label: '콜아웃', icon: '💡', hint: '눈에 띄는 상자', words: 'callout 콜아웃 강조 상자 박스' },
  { key: 'toggle', label: '토글', icon: '▸', hint: '> 띄어쓰기', words: 'toggle 토글 접기 펼치기' },
  { key: 'code', label: '코드', icon: '</>', hint: '``` 치기', words: 'code 코드' },
  { key: 'hr', label: '구분선', icon: '—', hint: '--- 치기', words: 'hr divider 구분선 줄' },
  { key: 'image', label: '사진', icon: '🖼', hint: '사진 올리기', words: 'image img 사진 이미지 그림' },
];

const fmtTime = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const pageFromHash = () => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('p');

export default function Manual() {
  const acc = useAccess();
  const me = acc.email || 'local';
  const myName = acc.accountName || acc.email.split('@')[0] || '나';
  const readOnly = !!acc.auditor;
  const canDelete = (p: ManualPage) => !readOnly && (acc.role === 'admin' || acc.role === null || !p.createdBy || p.createdBy === me);
  const list = useManuals();
  const [sel, setSel] = useState<string | null>(pageFromHash);
  const [q, setQ] = useState('');
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [navOpen, setNavOpen] = useState(false); // 휴대폰: 목록 펼치기

  const kids = useMemo(() => {
    const m = new Map<string, ManualPage[]>();
    for (const p of list ?? []) {
      const k = p.parentId && (list ?? []).some((x) => x.id === p.parentId) ? p.parentId : '';
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    for (const v of m.values()) v.sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
    return m;
  }, [list]);
  const byId = useMemo(() => new Map((list ?? []).map((p) => [p.id, p])), [list]);
  const page = sel ? byId.get(sel) : undefined;
  // 처음: 주소의 페이지 → 없으면 맨 위 페이지
  useEffect(() => {
    if (!list) return;
    if (!sel || !byId.has(sel)) setSel(kids.get('')?.[0]?.id ?? null);
  }, [list, sel, byId, kids]);
  useEffect(() => {
    if (!sel) return;
    const h = `#/manual?p=${sel}`;
    if (window.location.hash !== h) window.history.replaceState(null, '', h);
  }, [sel]);

  const [importing, setImporting] = useState('');
  const importFiles = async (files: File[]) => {
    if (!files.length) return;
    setImporting('준비 중…');
    try {
      const { importNotion } = await import('../lib/notionImport');
      const r = await importNotion(files, { me, myName, parentId: null, startOrder: kids.get('')?.at(-1)?.order ?? 0, onProgress: setImporting });
      if (r.rootIds[0]) setSel(r.rootIds[0]);
      setNavOpen(false);
      const lines = [`노션에서 페이지 ${r.pages}개${r.images ? ` · 사진 ${r.images}장` : ''}을 가져왔어요.`];
      if (r.missing.length) lines.push(`zip 안에서 못 찾은 사진 ${r.missing.length}장: ${r.missing.slice(0, 5).join(', ')}${r.missing.length > 5 ? ' …' : ''}`);
      if (r.failed) lines.push(`사진 올리기 실패: ${r.failed}${/permission|unauthorized/i.test(r.failed) ? ' — deploy.bat 를 돌려야 사진을 올릴 수 있어요' : ''}`);
      window.alert(lines.join('\n'));
    } catch (e) {
      window.alert(`가져오지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setImporting('');
    }
  };
  const create = async (parentId: string | null) => {
    const sib = kids.get(parentId ?? '') ?? [];
    const p: ManualPage = { id: uid(), title: '', icon: '📄', parentId, order: (sib.at(-1)?.order ?? 0) + 1, html: '', createdAt: new Date().toISOString(), createdBy: me, updatedAt: new Date().toISOString(), updatedBy: me, updatedName: myName };
    await saveManual(p);
    if (parentId) setClosed((s) => new Set([...s].filter((x) => x !== parentId)));
    setSel(p.id);
    setNavOpen(false);
  };
  const remove = async (p: ManualPage) => {
    const all: string[] = [];
    const walk = (id: string) => {
      all.push(id);
      (kids.get(id) ?? []).forEach((c) => walk(c.id));
    };
    walk(p.id);
    if (!window.confirm(`'${p.title || '제목 없음'}' ${all.length > 1 ? `와 하위 페이지 ${all.length - 1}개를` : '를'} 지울까요? 되돌릴 수 없어요.`)) return;
    for (const id of all) await deleteManual(id);
    if (all.includes(sel ?? '')) setSel(p.parentId ?? null);
  };
  const move = (p: ManualPage, dir: -1 | 1) => {
    const sib = kids.get(p.parentId && byId.has(p.parentId) ? p.parentId : '') ?? [];
    const i = sib.findIndex((x) => x.id === p.id);
    const o = sib[i + dir];
    if (!o) return;
    void saveManual({ ...p, order: o.order });
    void saveManual({ ...o, order: p.order === o.order ? o.order - dir : p.order });
  };

  const query = q.trim().toLowerCase();
  const hits = query ? (list ?? []).filter((p) => `${p.title} ${p.html.replace(/<[^>]+>/g, ' ')}`.toLowerCase().includes(query)) : null;
  const trail: ManualPage[] = [];
  for (let p = page; p; p = p.parentId ? byId.get(p.parentId) : undefined) trail.unshift(p);

  const tree = (parent: string, depth: number): ReactNode =>
    (kids.get(parent) ?? []).map((p) => {
      const has = (kids.get(p.id) ?? []).length > 0;
      const open = !closed.has(p.id);
      return (
        <div key={p.id}>
          <div className={`mn-row ${sel === p.id ? 'on' : ''}`} style={{ paddingLeft: 6 + depth * 14 }}>
            <button className="mn-caret" onClick={() => setClosed((s) => (s.has(p.id) ? new Set([...s].filter((x) => x !== p.id)) : new Set([...s, p.id])))} style={{ visibility: has ? 'visible' : 'hidden' }} aria-label={open ? '접기' : '펼치기'}>
              {open ? '▾' : '▸'}
            </button>
            <button
              className="mn-row-name"
              onClick={() => {
                setSel(p.id);
                setNavOpen(false);
              }}
            >
              <span className="mn-row-ic">{p.icon || '📄'}</span>
              <span className="mn-row-t">{p.title || '제목 없음'}</span>
            </button>
            {!readOnly && (
              <span className="mn-row-act">
                <button title="위로" onClick={() => move(p, -1)}>
                  ↑
                </button>
                <button title="아래로" onClick={() => move(p, 1)}>
                  ↓
                </button>
                <button title="하위 페이지 추가" onClick={() => void create(p.id)}>
                  ＋
                </button>
                {canDelete(p) && (
                  <button title="지우기" onClick={() => void remove(p)}>
                    🗑
                  </button>
                )}
              </span>
            )}
          </div>
          {has && open && tree(p.id, depth + 1)}
        </div>
      );
    });

  return (
    <div className="page mn-page">
      <div className="page-head">
        <h1>📘 매뉴얼</h1>
        <p className="muted">업무 매뉴얼을 노션처럼 페이지로 정리해요. 왼쪽에서 페이지 · 하위 페이지를 만들고, 오른쪽에 바로 쓰면 저절로 저장돼요. 글 안에서 <b>/</b> 를 치면 메뉴가 뜨고, 노션 단축키(<b>#</b> 제목 · <b>&gt;</b> 토글 · <b>-</b> 목록 · <b>[]</b> 체크 · <b>**굵게**</b> · <b>---</b> 등)도 그대로 돼요.</p>
      </div>
      <div className="mn-wrap">
        <aside className={`mn-side ${navOpen ? 'open' : ''}`}>
          <button className="mn-side-toggle" onClick={() => setNavOpen((v) => !v)}>
            📚 페이지 목록 {navOpen ? '▴' : '▾'}
          </button>
          <div className="mn-side-body">
            <input className="mn-search" placeholder="🔍 매뉴얼 검색" value={q} onChange={(e) => setQ(e.target.value)} />
            {list === null ? (
              <p className="muted small">불러오는 중…</p>
            ) : hits ? (
              hits.length ? (
                hits.map((p) => (
                  <div key={p.id} className={`mn-row ${sel === p.id ? 'on' : ''}`}>
                    <button className="mn-row-name" onClick={() => setSel(p.id)}>
                      <span className="mn-row-ic">{p.icon || '📄'}</span>
                      <span className="mn-row-t">{p.title || '제목 없음'}</span>
                    </button>
                  </div>
                ))
              ) : (
                <p className="muted small">찾는 페이지가 없어요.</p>
              )
            ) : (
              <div className="mn-tree">{tree('', 0)}</div>
            )}
            {!readOnly && (
              <button className="mn-new" onClick={() => void create(null)}>
                ＋ 새 페이지
              </button>
            )}
            {!readOnly && (
              <label className={`mn-import${importing ? ' busy' : ''}`} title="노션 페이지 ··· › 내보내기 (HTML 또는 Markdown, 하위 페이지 포함) 로 받은 zip 을 그대로 올리면 모양 그대로 들어와요">
                {importing || '📥 노션에서 가져오기'}
                <input
                  type="file"
                  accept=".zip,.html,.htm,.md"
                  multiple
                  hidden
                  disabled={!!importing}
                  onChange={(e) => {
                    const fs = [...(e.target.files ?? [])];
                    e.target.value = '';
                    void importFiles(fs);
                  }}
                />
              </label>
            )}
          </div>
        </aside>
        <section className="mn-main">
          {list === null ? null : !page ? (
            <div className="mn-empty">
              <p>아직 매뉴얼이 없어요.</p>
              {!readOnly && (
                <button className="primary" onClick={() => void create(null)}>
                  ＋ 첫 페이지 만들기
                </button>
              )}
            </div>
          ) : (
            <PageEditor key={page.id} page={page} trail={trail} readOnly={readOnly} me={me} myName={myName} subPages={kids.get(page.id) ?? []} onOpen={setSel} onAddSub={() => void create(page.id)} />
          )}
        </section>
      </div>
    </div>
  );
}

/** 문서 하나: 아이콘 · 제목 · 꾸미기 줄 · 본문 (바로 고치고 저절로 저장) */
function PageEditor({ page, trail, readOnly, me, myName, subPages, onOpen, onAddSub }: { page: ManualPage; trail: ManualPage[]; readOnly: boolean; me: string; myName: string; subPages: ManualPage[]; onOpen: (id: string) => void; onAddSub: () => void }) {
  const ed = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState(page.title);
  const [icon, setIcon] = useState(page.icon || '📄');
  const [iconPick, setIconPick] = useState(false);
  const [status, setStatus] = useState<'' | 'saving' | 'saved' | 'error'>('');
  const [pal, setPal] = useState<'' | 'fg' | 'bg'>('');
  const [slash, setSlash] = useState<{ x: number; y: number; q: string; i: number } | null>(null);
  const [img, setImg] = useState<{ el: HTMLImageElement; x: number; y: number } | null>(null);
  const [uploading, setUploading] = useState(0);
  const lastHtml = useRef(page.html);
  // 비었으면 안내 글자 (placeholder)
  const markEmpty = () => {
    const el = ed.current;
    if (el) el.classList.toggle('is-empty', !el.textContent?.trim() && !el.querySelector('img,hr,li,table'));
  };
  const timer = useRef(0);
  const latest = useRef({ page, title, icon });
  latest.current = { page, title, icon };
  const fileIn = useRef<HTMLInputElement>(null);
  const savedRange = useRef<Range | null>(null);

  // 처음 · 다른 사람이 고쳐서 바뀌었을 때 (내가 쓰는 중이 아니면) 본문을 다시 그림
  useEffect(() => {
    const el = ed.current;
    if (!el) return;
    if (page.html === lastHtml.current && el.innerHTML) return;
    if (document.activeElement === el && el.innerHTML) return;
    el.innerHTML = sanitizeHtml(page.html) || '<p><br></p>';
    lastHtml.current = page.html;
    markEmpty();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.html]);
  useEffect(() => {
    if (document.activeElement?.classList.contains('mn-title')) return;
    setTitle(page.title);
  }, [page.title]);

  const doSave = useCallback(async () => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    const el = ed.current;
    if (!el || readOnly) return;
    const html = sanitizeHtml(el.innerHTML.replace(/\u200B/g, ''));
    const { page: p, title: t, icon: ic } = latest.current;
    if (html === lastHtml.current && t === p.title && ic === (p.icon || '📄')) return;
    lastHtml.current = html;
    setStatus('saving');
    try {
      await saveManual({ ...p, title: t, icon: ic, html, updatedAt: new Date().toISOString(), updatedBy: me, updatedName: myName });
      setStatus('saved');
    } catch {
      setStatus('error');
    }
  }, [me, myName, readOnly]);
  const later = useCallback(() => {
    window.clearTimeout(timer.current);
    setStatus('saving');
    timer.current = window.setTimeout(() => void doSave(), 700);
  }, [doSave]);
  // 다른 페이지로 갈 때 · 화면을 닫을 때 남은 것 저장
  useEffect(() => {
    const flush = () => timer.current && void doSave();
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, [doSave]);
  useEffect(() => {
    if (icon !== (page.icon || '📄')) later();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [icon]);

  // ---------- 꾸미기 ----------
  const focusEd = () => {
    const el = ed.current;
    if (!el) return;
    if (document.activeElement !== el) {
      el.focus();
      if (savedRange.current) {
        const s = window.getSelection();
        s?.removeAllRanges();
        s?.addRange(savedRange.current);
      }
    }
  };
  const cmd = (c: string, v?: string) => {
    focusEd();
    document.execCommand('styleWithCSS', false, c === 'foreColor' || c === 'hiliteColor' ? 'true' : 'false');
    document.execCommand(c, false, v);
    later();
  };
  /** 캐럿이 있는 블록 (본문 바로 아래 칸) */
  const curBlock = (): HTMLElement | null => {
    const el = ed.current;
    const s = window.getSelection();
    if (!el || !s || !s.rangeCount) return null;
    let n: Node | null = s.anchorNode;
    while (n && n.parentNode !== el && !(n.parentNode as HTMLElement | null)?.classList?.contains('mn-toggle-b') && !(n as HTMLElement).classList?.contains('mn-toggle-h')) n = n.parentNode;
    if (n && n.nodeType === Node.TEXT_NODE) {
      // 본문에 글자가 블록 없이 바로 있으면 <p> 로 감쌈
      const p = document.createElement('p');
      n.parentNode!.insertBefore(p, n);
      p.appendChild(n);
      caretTo(p, true);
      return p;
    }
    return n && n.nodeType === Node.ELEMENT_NODE ? (n as HTMLElement) : null;
  };
  const caretTo = (n: Node, atEnd = false) => {
    const r = document.createRange();
    r.selectNodeContents(n);
    r.collapse(!atEnd);
    const s = window.getSelection();
    s?.removeAllRanges();
    s?.addRange(r);
  };
  const block = (k: BlockKey) => {
    focusEd();
    const el = ed.current!;
    document.execCommand('styleWithCSS', false, 'false');
    if (k === 'image') {
      const s = window.getSelection();
      savedRange.current = s && s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
      fileIn.current?.click();
      return;
    }
    if (k === 'hr') {
      document.execCommand('insertHTML', false, '<hr><p><br></p>');
      return later();
    }
    let b = curBlock();
    if (k === 'toggle') {
      const t = document.createElement('div');
      t.className = 'mn-toggle';
      t.setAttribute('data-open', 'true');
      const h = document.createElement('p');
      h.className = 'mn-toggle-h';
      const plain = b && !b.classList.contains('mn-toggle-h') && ['P', 'H1', 'H2', 'H3'].includes(b.tagName);
      h.innerHTML = plain ? b!.innerHTML || '<br>' : '<br>';
      const body = document.createElement('div');
      body.className = 'mn-toggle-b';
      body.innerHTML = '<p><br></p>';
      t.append(h, body);
      if (plain) b!.replaceWith(t);
      else if (b && b.parentNode) b.after(t);
      else el.appendChild(t);
      caretTo(h, true);
      return later();
    }
    // 콜아웃 안이면 먼저 풀기
    if (b?.classList.contains('mn-callout') && k !== 'callout') {
      const p = document.createElement('p');
      p.innerHTML = b.innerHTML || '<br>';
      b.replaceWith(p);
      caretTo(p, true);
      b = p;
    }
    if (k === 'callout') {
      if (b?.classList.contains('mn-callout')) {
        const p = document.createElement('p');
        p.innerHTML = b.innerHTML || '<br>';
        b.replaceWith(p);
        caretTo(p, true);
      } else {
        const d = document.createElement('div');
        d.className = 'mn-callout';
        d.innerHTML = b && b.tagName !== 'UL' && b.tagName !== 'OL' ? b.innerHTML || '<br>' : '<br>';
        if (b && b.tagName !== 'UL' && b.tagName !== 'OL') b.replaceWith(d);
        else el.appendChild(d);
        caretTo(d, true);
      }
      return later();
    }
    if ((k === 'ul' || k === 'ol' || k === 'todo') && b && b.tagName !== 'UL' && b.tagName !== 'OL') {
      // 글 줄 → 목록: 직접 바꿈 (브라우저 명령은 <p> 안에 목록을 넣어 버려서)
      const list = document.createElement(k === 'ol' ? 'ol' : 'ul');
      if (k === 'todo') list.className = 'mn-todo';
      const li = document.createElement('li');
      if (k === 'todo') li.setAttribute('data-checked', 'false');
      li.innerHTML = b.innerHTML || '<br>';
      list.appendChild(li);
      b.replaceWith(list);
      caretTo(li, true);
      return later();
    }
    if (k === 'ul' || k === 'ol' || k === 'todo') {
      const inTodo = b?.tagName === 'UL' && b.classList.contains('mn-todo');
      if (k === 'todo') {
        if (inTodo) {
          document.execCommand('insertUnorderedList');
        } else {
          if (b?.tagName !== 'UL') document.execCommand('insertUnorderedList');
          const ul = curBlock();
          if (ul?.tagName === 'UL') {
            ul.classList.add('mn-todo');
            ul.querySelectorAll('li').forEach((li) => !li.hasAttribute('data-checked') && li.setAttribute('data-checked', 'false'));
          }
        }
      } else {
        if (inTodo && k === 'ul') {
          b!.classList.remove('mn-todo');
          b!.querySelectorAll('li').forEach((li) => li.removeAttribute('data-checked'));
        } else document.execCommand(k === 'ul' ? 'insertUnorderedList' : 'insertOrderedList');
      }
      return later();
    }
    const tag = { p: 'p', h1: 'h1', h2: 'h2', h3: 'h3', quote: 'blockquote', code: 'pre' }[k];
    document.execCommand('formatBlock', false, `<${tag}>`);
    later();
  };
  const link = () => {
    const s = window.getSelection();
    const r = s && s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
    const url = window.prompt('링크 주소 (https://…)');
    if (!url) return;
    const u = /^(https?:|mailto:)/i.test(url) ? url : `https://${url}`;
    focusEd();
    if (r) {
      s?.removeAllRanges();
      s?.addRange(r);
    }
    if (r && r.collapsed) document.execCommand('insertHTML', false, `<a href="${u.replace(/"/g, '%22')}" target="_blank" rel="noreferrer noopener">${u.replace(/</g, '&lt;')}</a>`);
    else document.execCommand('createLink', false, u);
    later();
  };
  const insertImages = async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) return;
    setUploading((n) => n + imgs.length);
    for (const f of imgs) {
      try {
        if (f.size > 20 * 1024 * 1024) throw new Error('20MB 넘는 사진은 못 올려요');
        const url = await uploadManualImage(page.id, f);
        focusEd();
        document.execCommand('insertHTML', false, `<p><img src="${url.replace(/"/g, '%22')}" alt="${f.name.replace(/["<>]/g, '')}" class="mn-img-l"></p><p><br></p>`);
        later();
      } catch (e) {
        window.alert(`사진을 못 올렸어요: ${(e as Error).message}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  // ---------- '/' 메뉴 · 마크다운처럼 바로 바꾸기 ----------
  const slashItems = slash ? BLOCKS.filter((b) => !slash.q || b.words.includes(slash.q.toLowerCase()) || b.label.includes(slash.q)) : [];
  const checkSlash = () => {
    const b = curBlock();
    const s = window.getSelection();
    const t = b?.textContent ?? '';
    if (!b || !s?.isCollapsed || !/^\/[^\s/]{0,12}$/.test(t)) return setSlash(null);
    const r = s.getRangeAt(0).getBoundingClientRect();
    const box = b.getBoundingClientRect();
    setSlash((o) => ({ x: (r.left || box.left) + window.scrollX, y: (r.bottom || box.bottom) + window.scrollY + 4, q: t.slice(1), i: o && o.q === t.slice(1) ? o.i : 0 }));
  };
  const pickSlash = (k: BlockKey) => {
    const b = curBlock();
    if (b) {
      if (b.tagName === 'UL' || b.tagName === 'OL') {
        const li = window.getSelection()?.anchorNode?.parentElement?.closest('li');
        if (li) li.innerHTML = '<br>';
      } else b.innerHTML = '<br>';
      caretTo(b.tagName === 'UL' || b.tagName === 'OL' ? (b.querySelector('li') ?? b) : b);
    }
    setSlash(null);
    block(k);
  };
  /** 고른 글자를 <code> 등으로 감싸기 (이미 감싸져 있으면 풀기) */
  const wrapInline = (tag: 'code') => {
    focusEd();
    const s = window.getSelection();
    if (!s || !s.rangeCount) return;
    const r = s.getRangeAt(0);
    const n = r.commonAncestorContainer;
    const inside = (n.nodeType === Node.ELEMENT_NODE ? (n as HTMLElement) : n.parentElement)?.closest(tag);
    if (inside && ed.current?.contains(inside)) {
      inside.replaceWith(...inside.childNodes);
      return later();
    }
    if (r.collapsed) return;
    const w = document.createElement(tag);
    w.appendChild(r.extractContents());
    r.insertNode(w);
    const after = document.createTextNode('\u200B');
    w.after(after);
    const rr = document.createRange();
    rr.setStart(after, 1);
    rr.collapse(true);
    s.removeAllRanges();
    s.addRange(rr);
    later();
  };
  /** 방금 친 글자로 **…** 같은 게 닫히면 꾸미기로 바꿈 → 바꿨으면 true */
  const inlineMd = (ch: string): boolean => {
    const s = window.getSelection();
    if (!s || !s.isCollapsed || !s.anchorNode || s.anchorNode.nodeType !== Node.TEXT_NODE) return false;
    const node = s.anchorNode as Text;
    if (node.parentElement?.closest('code, pre')) return false;
    const before = node.data.slice(0, s.anchorOffset) + ch;
    // [규칙, 태그, 앞뒤 기호 길이]
    const rules: [RegExp, string, number][] =
      ch === '*' ? [[/\*\*([^*]+)\*\*$/, 'b', 2], [/(?:^|[^*])\*([^*\s][^*]*)\*$/, 'i', 1]]
      : ch === '_' ? [[/__([^_]+)__$/, 'b', 2], [/(?:^|[^_\w])_([^_\s][^_]*)_$/, 'i', 1]]
      : ch === '`' ? [[/`([^`]+)`$/, 'code', 1]]
      : [[/~~([^~]+)~~$/, 's', 2], [/(?:^|[^~])~([^~\s][^~]*)~$/, 's', 1]];
    for (const [re, tag, d] of rules) {
      const m = before.match(re);
      if (!m) continue;
      const inner = m[1];
      const start = s.anchorOffset - (inner.length + 2 * d - 1);
      if (start < 0) continue;
      const r = document.createRange();
      r.setStart(node, start);
      r.setEnd(node, s.anchorOffset);
      r.deleteContents();
      const el = document.createElement(tag);
      el.textContent = inner;
      r.insertNode(el);
      const after = document.createTextNode('\u200B');
      el.after(after);
      const rr = document.createRange();
      rr.setStart(after, 1);
      rr.collapse(true);
      s.removeAllRanges();
      s.addRange(rr);
      later();
      return true;
    }
    return false;
  };
  const onKeyDown = (e: RKeyboardEvent<HTMLDivElement>) => {
    if (slash && slashItems.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setSlash({ ...slash, i: (slash.i + (e.key === 'ArrowDown' ? 1 : -1) + slashItems.length) % slashItems.length });
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        pickSlash(slashItems[Math.min(slash.i, slashItems.length - 1)].key);
        return;
      }
      if (e.key === 'Escape') return setSlash(null);
    }
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    // 노션 단축키: Ctrl+B 굵게 · I 기울임 · U 밑줄 · Shift+S 취소선 · E 코드 · K 링크 · Shift+H 형광펜
    if (mod && !e.shiftKey && !e.altKey && ['b', 'i', 'u'].includes(key)) {
      e.preventDefault();
      cmd(key === 'b' ? 'bold' : key === 'i' ? 'italic' : 'underline');
      return;
    }
    if (mod && e.shiftKey && !e.altKey && (key === 's' || e.code === 'KeyS')) {
      e.preventDefault();
      cmd('strikeThrough');
      return;
    }
    if (mod && e.shiftKey && !e.altKey && (key === 'h' || e.code === 'KeyH')) {
      e.preventDefault();
      cmd('hiliteColor', '#fff5c2');
      return;
    }
    if (mod && !e.shiftKey && !e.altKey && key === 'e') {
      e.preventDefault();
      wrapInline('code');
      return;
    }
    if (mod && !e.shiftKey && !e.altKey && key === 'k') {
      e.preventDefault();
      link();
      return;
    }
    // Ctrl+Alt+0~8: 본문 · 제목1~3 · 체크리스트 · 글머리 · 번호 · 토글 · 코드
    if (mod && e.altKey && /^Digit[0-8]$/.test(e.code)) {
      e.preventDefault();
      const k = (['p', 'h1', 'h2', 'h3', 'todo', 'ul', 'ol', 'toggle', 'code'] as BlockKey[])[Number(e.code.slice(5))];
      block(k);
      return;
    }
    // 목록에서 Tab = 들여쓰기 · Shift+Tab = 내어쓰기
    if (e.key === 'Tab') {
      const n = window.getSelection()?.anchorNode;
      const inLi = (n?.nodeType === Node.ELEMENT_NODE ? (n as HTMLElement) : n?.parentElement)?.closest('li');
      e.preventDefault();
      if (inLi) {
        document.execCommand(e.shiftKey ? 'outdent' : 'indent');
        later();
      }
      return;
    }
    // 노션처럼 줄 맨 앞에 치고 띄어쓰기 (> 는 Enter 도)
    if (e.key === ' ' || (e.key === 'Enter' && !e.shiftKey && !slash)) {
      const b = curBlock();
      const t = (b?.textContent ?? '').replace(/\u200B/g, '');
      const map: Record<string, BlockKey> = { '#': 'h1', '##': 'h2', '###': 'h3', '-': 'ul', '*': 'ul', '+': 'ul', '1.': 'ol', 'a.': 'ol', 'i.': 'ol', '[]': 'todo', '[ ]': 'todo', '>': 'toggle', '"': 'quote', '“': 'quote', '|': 'quote', '!': 'callout' };
      const k = e.key === 'Enter' ? (t === '>' ? 'toggle' : undefined) : map[t];
      if (b && k && b.tagName === 'P' && !b.classList.contains('mn-toggle-h')) {
        e.preventDefault();
        b.innerHTML = '<br>';
        caretTo(b);
        block(k);
        return;
      }
    }
    // --- → 구분선 · ``` → 코드 블록 (세 번째 글자를 치는 순간)
    if ((e.key === '-' || e.key === '`') && !mod) {
      const b = curBlock();
      const t = (b?.textContent ?? '').replace(/\u200B/g, '');
      if (b && b.tagName === 'P' && !b.classList.contains('mn-toggle-h') && t === e.key.repeat(2)) {
        e.preventDefault();
        if (e.key === '-') {
          const p = document.createElement('p');
          p.innerHTML = '<br>';
          b.replaceWith(document.createElement('hr'), p);
          caretTo(p);
          later();
        } else {
          b.innerHTML = '<br>';
          caretTo(b);
          block('code');
        }
        return;
      }
    }
    // 글 안 마크다운: **굵게** *기울임* `코드` ~취소선~ (닫는 글자를 치는 순간)
    if ((e.key === '*' || e.key === '`' || e.key === '~' || e.key === '_') && !mod && inlineMd(e.key)) {
      e.preventDefault();
      return;
    }
    // 토글 제목에서 Enter → 펼쳐서 안쪽 첫 줄로
    if (e.key === 'Enter' && !e.shiftKey && !slash) {
      const b = curBlock();
      if (b?.classList.contains('mn-toggle-h')) {
        e.preventDefault();
        const t = b.parentElement!;
        t.setAttribute('data-open', 'true');
        let body = t.querySelector(':scope > .mn-toggle-b');
        if (!body) {
          body = document.createElement('div');
          body.className = 'mn-toggle-b';
          t.appendChild(body);
        }
        const first = body.firstElementChild as HTMLElement | null;
        const p = first && first.tagName === 'P' && !first.textContent?.trim() && !first.querySelector('img') ? first : document.createElement('p');
        if (p !== first) {
          p.innerHTML = '<br>';
          body.prepend(p);
        }
        caretTo(p);
        later();
        return;
      }
    }
    // 콜아웃 · 인용에서 Enter → 다음 줄은 보통 글 (상자 안에서 줄 바꿈은 Shift+Enter)
    if (e.key === 'Enter' && !e.shiftKey && !slash) {
      const b = curBlock();
      if (b && (b.classList.contains('mn-callout') || b.tagName === 'BLOCKQUOTE')) {
        e.preventDefault();
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        b.after(p);
        caretTo(p);
        later();
        return;
      }
    }
    // 빈 체크리스트 줄에서 Enter 두 번 → 목록 끝
    if (e.key === 'Enter' && !e.shiftKey) {
      const li = window.getSelection()?.anchorNode?.parentElement?.closest('li') ?? (window.getSelection()?.anchorNode as HTMLElement | null)?.closest?.('li');
      if (li && li.parentElement?.classList.contains('mn-todo')) window.setTimeout(() => {
        const n = window.getSelection()?.anchorNode;
        const nl = (n?.nodeType === Node.ELEMENT_NODE ? (n as HTMLElement) : n?.parentElement)?.closest('li');
        if (nl && nl !== li) nl.setAttribute('data-checked', 'false');
      });
    }
  };

  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    // 체크리스트: 왼쪽 네모를 누르면 체크
    if (t.tagName === 'LI' && t.parentElement?.classList.contains('mn-todo')) {
      const x = e.clientX - t.getBoundingClientRect().left;
      if (x < 26) {
        t.setAttribute('data-checked', t.getAttribute('data-checked') === 'true' ? 'false' : 'true');
        if (readOnly) return;
        later();
        return;
      }
    }
    // 토글: 제목 왼쪽 ▸ 를 누르면 접고 펴기
    const th = t.closest('.mn-toggle-h') as HTMLElement | null;
    if (th && th.parentElement?.classList.contains('mn-toggle') && e.clientX - th.getBoundingClientRect().left < 24) {
      const tg = th.parentElement;
      tg.setAttribute('data-open', tg.getAttribute('data-open') === 'true' ? 'false' : 'true');
      if (!readOnly) later();
      return;
    }
    if (t.tagName === 'IMG' && !readOnly) {
      const r = t.getBoundingClientRect();
      setImg({ el: t as HTMLImageElement, x: r.left + window.scrollX, y: r.top + window.scrollY });
    } else setImg(null);
  };
  const imgSize = (c: 'mn-img-s' | 'mn-img-m' | 'mn-img-l') => {
    if (!img) return;
    img.el.classList.remove('mn-img-s', 'mn-img-m', 'mn-img-l');
    img.el.classList.add(c);
    const r = img.el.getBoundingClientRect();
    setImg({ ...img, x: r.left + window.scrollX, y: r.top + window.scrollY });
    later();
  };

  const Btn = ({ on, title: t, children, wide }: { on: () => void; title: string; children: ReactNode; wide?: boolean }) => (
    <button
      className={`mn-tb ${wide ? 'wide' : ''}`}
      title={t}
      onMouseDown={(e) => {
        e.preventDefault();
        on();
      }}
    >
      {children}
    </button>
  );

  return (
    <article className="mn-doc">
      <div className="mn-crumbs">
        {trail.map((p, i) => (
          <span key={p.id}>
            {i > 0 && <span className="mn-sep">/</span>}
            <button onClick={() => onOpen(p.id)}>
              {p.icon || '📄'} {p.title || '제목 없음'}
            </button>
          </span>
        ))}
        <span className="mn-status">
          {uploading > 0 ? `🖼 사진 올리는 중 (${uploading})…` : status === 'saving' ? '저장 중…' : status === 'saved' ? '✓ 저장됨' : status === 'error' ? '⚠ 저장 못 함 — 인터넷 확인' : ''}
          {page.updatedAt && <span className="muted"> · 마지막 수정 {page.updatedName ? `${page.updatedName} ` : ''}{fmtTime(page.updatedAt)}</span>}
        </span>
      </div>

      <div className="mn-head">
        <div className="mn-icon-wrap">
          <button className="mn-icon" disabled={readOnly} onClick={() => setIconPick((v) => !v)} title="아이콘 바꾸기">
            {icon}
          </button>
          {iconPick && (
            <div className="mn-icon-pick">
              {ICONS.map((x) => (
                <button
                  key={x}
                  onClick={() => {
                    setIcon(x);
                    setIconPick(false);
                  }}
                >
                  {x}
                </button>
              ))}
            </div>
          )}
        </div>
        <input
          className="mn-title"
          value={title}
          readOnly={readOnly}
          placeholder="제목 없음"
          onChange={(e) => {
            setTitle(e.target.value);
            later();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              ed.current?.focus();
            }
          }}
        />
      </div>

      {!readOnly && (
        <div className="mn-toolbar">
          <select
            className="mn-tb-sel"
            value=""
            title="블록 바꾸기"
            onMouseDown={() => {
              const s = window.getSelection();
              savedRange.current = s && s.rangeCount && ed.current?.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : savedRange.current;
            }}
            onChange={(e) => e.target.value && block(e.target.value as BlockKey)}
          >
            <option value="">글 모양 ▾</option>
            {BLOCKS.map((b) => (
              <option key={b.key} value={b.key}>
                {b.icon} {b.label}
              </option>
            ))}
          </select>
          <span className="mn-tb-gap" />
          <Btn on={() => block('h1')} title="제목 1 (# 띄어쓰기)">
            H1
          </Btn>
          <Btn on={() => block('h2')} title="제목 2 (## 띄어쓰기)">
            H2
          </Btn>
          <Btn on={() => block('h3')} title="제목 3 (### 띄어쓰기)">
            H3
          </Btn>
          <span className="mn-tb-gap" />
          <Btn on={() => cmd('bold')} title="굵게 (Ctrl+B)">
            <b>B</b>
          </Btn>
          <Btn on={() => cmd('italic')} title="기울임 (Ctrl+I)">
            <i>I</i>
          </Btn>
          <Btn on={() => cmd('underline')} title="밑줄 (Ctrl+U)">
            <u>U</u>
          </Btn>
          <Btn on={() => cmd('strikeThrough')} title="취소선 (Ctrl+Shift+S)">
            <s>S</s>
          </Btn>
          <span className="mn-pal-wrap">
            <Btn on={() => setPal(pal === 'fg' ? '' : 'fg')} title="글자색">
              <span className="mn-a-fg">A</span>
            </Btn>
            <Btn on={() => setPal(pal === 'bg' ? '' : 'bg')} title="형광펜 (배경색)">
              <span className="mn-a-bg">A</span>
            </Btn>
            {pal && (
              <div className="mn-pal">
                <div className="muted small">{pal === 'fg' ? '글자색' : '형광펜'}</div>
                {COLORS.map((c) => (
                  <button
                    key={c.name}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      cmd(pal === 'fg' ? 'foreColor' : 'hiliteColor', pal === 'fg' ? (c.fg === 'inherit' ? '#3a2f2c' : c.fg) : c.bg);
                      setPal('');
                    }}
                  >
                    <span className="mn-sw" style={pal === 'fg' ? { color: c.fg } : { background: c.bg }}>
                      A
                    </span>
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </span>
          <span className="mn-tb-gap" />
          <Btn on={() => block('ul')} title="글머리 목록 (- 띄어쓰기)">
            •≡
          </Btn>
          <Btn on={() => block('ol')} title="번호 목록 (1. 띄어쓰기)">
            1.≡
          </Btn>
          <Btn on={() => block('todo')} title="체크리스트 ([] 띄어쓰기)">
            ☑
          </Btn>
          <Btn on={() => block('quote')} title="인용 (&quot; 띄어쓰기)">
            ❝
          </Btn>
          <Btn on={() => block('callout')} title="💡 콜아웃 (! 띄어쓰기)">
            💡
          </Btn>
          <Btn on={() => block('toggle')} title="▸ 토글 (> 띄어쓰기 · Ctrl+Alt+7)">
            ▸
          </Btn>
          <Btn on={() => block('code')} title="코드 블록 (``` · Ctrl+Alt+8) — 글 안 코드는 Ctrl+E">
            {'</>'}
          </Btn>
          <Btn on={() => block('hr')} title="구분선 (--- 치기)">
            —
          </Btn>
          <span className="mn-tb-gap" />
          <Btn on={() => cmd('justifyLeft')} title="왼쪽 정렬">
            ⇤
          </Btn>
          <Btn on={() => cmd('justifyCenter')} title="가운데 정렬">
            ≡
          </Btn>
          <span className="mn-tb-gap" />
          <Btn on={link} title="링크 (Ctrl+K)">
            🔗
          </Btn>
          <Btn on={() => block('image')} title="사진 넣기 (붙여넣기 · 끌어다 놓기도 돼요)" wide>
            🖼 사진
          </Btn>
          <Btn
            on={() => {
              cmd('removeFormat');
              cmd('unlink');
            }}
            title="꾸미기 지우기"
          >
            ⌫
          </Btn>
        </div>
      )}
      <input
        ref={fileIn}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void insertImages([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />

      <div
        ref={ed}
        className="mn-body"
        contentEditable={!readOnly}
        suppressContentEditableWarning
        data-ph="여기에 쓰세요 — '/' 를 치면 블록 메뉴"
        onFocus={() => document.execCommand('defaultParagraphSeparator', false, 'p')}
        onInput={() => {
          markEmpty();
          later();
          checkSlash();
        }}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => !['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key) && checkSlash()}
        onClick={onClick}
        onBlur={() => {
          const s = window.getSelection();
          if (s && s.rangeCount && ed.current?.contains(s.anchorNode)) savedRange.current = s.getRangeAt(0).cloneRange();
          window.setTimeout(() => setSlash(null), 150);
          if (timer.current) void doSave();
        }}
        onPaste={(e) => {
          if (readOnly) return;
          const files = [...e.clipboardData.files];
          if (files.some((f) => f.type.startsWith('image/'))) {
            e.preventDefault();
            void insertImages(files);
            return;
          }
          const html = e.clipboardData.getData('text/html');
          if (html) {
            e.preventDefault();
            document.execCommand('insertHTML', false, sanitizeHtml(html));
            later();
          }
        }}
        onDrop={(e) => {
          if (readOnly) return;
          const files = [...e.dataTransfer.files];
          if (files.some((f) => f.type.startsWith('image/'))) {
            e.preventDefault();
            const pos = (document as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null }).caretRangeFromPoint?.(e.clientX, e.clientY);
            if (pos) {
              const s = window.getSelection();
              s?.removeAllRanges();
              s?.addRange(pos);
              savedRange.current = pos;
            }
            void insertImages(files);
          }
        }}
      />

      {slash && slashItems.length > 0 && (
        <div className="mn-slash" style={{ left: slash.x, top: slash.y }}>
          <div className="muted small">블록</div>
          {slashItems.map((b, i) => (
            <button
              key={b.key}
              className={i === slash.i ? 'on' : ''}
              onMouseDown={(e) => {
                e.preventDefault();
                pickSlash(b.key);
              }}
            >
              <span className="mn-sl-ic">{b.icon}</span>
              <span>
                <b>{b.label}</b>
                <span className="muted small"> {b.hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      {img && (
        <div className="mn-imgbar" style={{ left: img.x, top: Math.max(0, img.y - 38) }}>
          <button onMouseDown={(e) => (e.preventDefault(), imgSize('mn-img-s'))}>작게</button>
          <button onMouseDown={(e) => (e.preventDefault(), imgSize('mn-img-m'))}>중간</button>
          <button onMouseDown={(e) => (e.preventDefault(), imgSize('mn-img-l'))}>크게</button>
          <button
            onMouseDown={(e) => {
              e.preventDefault();
              img.el.remove();
              setImg(null);
              later();
            }}
          >
            🗑 지우기
          </button>
        </div>
      )}

      {/* 하위 페이지 */}
      {(subPages.length > 0 || !readOnly) && (
        <div className="mn-subs">
          {subPages.map((p) => (
            <button key={p.id} className="mn-sub" onClick={() => onOpen(p.id)}>
              {p.icon || '📄'} <u>{p.title || '제목 없음'}</u>
            </button>
          ))}
          {!readOnly && (
            <button className="mn-sub add" onClick={onAddSub}>
              ＋ 하위 페이지
            </button>
          )}
        </div>
      )}
    </article>
  );
}

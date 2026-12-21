// 🎛 이사님 발표용 페이지 — 이사님 전용 화면을 정하기 위한 회의용.
// 1) 이사님께 보이는 페이지 2) 안 보이는 페이지를 한 장씩 보여 주고,
// 장마다 유지 / 빼기 / 옮기기 / 보이게 추가 표시와 메모를 남겨요. 끝나면 한눈에 보기.
// 저장: Firestore adminNotes/directorReview (관리자만), 로컬 모드는 localStorage.
import { useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';

type Decision = 'keep' | 'drop' | 'move' | 'add' | '';
/** 화면 안에서 고른 요소 하나 */
interface El { id: string; path: string; label: string; d: Decision; to?: string; memo?: string }
interface Note { d: Decision; to?: string; memo?: string; els?: El[] }
type Notes = Record<string, Note>;

interface Pg { key: string; icon: string; name: string; where: string; desc: string; href?: string }

const SHOWN: Pg[] = [
  { key: 'home', icon: '🏠', name: '홈', where: '맨 위 탭', desc: '조 사람들의 할 일을 한눈에 (출고 대기 · 배차 · 출고마감 · 결재서류 등 흐름 칸).', href: 'home' },
  { key: 'todos', icon: '📝', name: '주간 할일', where: '맨 위 탭', desc: '이번 주 사람별 할 일 목록.', href: 'todos' },
  { key: 'orders', icon: '📦', name: '주문 관리', where: '맨 위 탭', desc: '업체별 주문 · 승인 · 묶음 · 진행 단계.', href: 'orders' },
  { key: 'shipping', icon: '🚚', name: '출고 관리', where: '맨 위 탭', desc: '출고 승인 · 관리부 패킹 · 배차 · 서류, 패킹스케줄 · 주간보고 mode 포함.', href: 'shipping' },
  { key: 'claims', icon: '🧾', name: '클레임', where: '맨 위 탭', desc: '클레임 작성 · 계산 · 진행 기록.', href: 'claims' },
  { key: 'overview', icon: '🔭', name: '조 현황', where: '맨 위 탭 (리더만)', desc: '1~3조 진행 상황을 한 화면에서 비교.', href: 'overview' },
  { key: 'reports', icon: '📑', name: '보고방', where: '메뉴', desc: '조별 보고 글 · 결재.', href: 'reports' },
  { key: 'requests', icon: '📨', name: '무역사무요청', where: '메뉴', desc: '무역사무에 서류 · 업무를 요청하고 진행 확인.', href: 'requests' },
  { key: 'trip', icon: '🧳', name: '출장신청서', where: '도구 메뉴', desc: '출장 신청서 작성 · 출력.', href: 'trip' },
  { key: 'contract', icon: '✍️', name: '계약서', where: '도구 메뉴', desc: '계약서 양식 작성.', href: 'contract' },
  { key: 'coop', icon: '🤝', name: '업무협조전', where: '도구 메뉴', desc: '타 부서 협조 요청서.', href: 'coop' },
  { key: 'manual', icon: '📕', name: '매뉴얼', where: '도구 메뉴', desc: '업무 매뉴얼 모음.', href: 'manual' },
  { key: 'petty', icon: '💰', name: '전도금', where: '메뉴', desc: '전도금 사용 내역 · 정산.', href: 'petty' },
  { key: 'calendar', icon: '📅', name: '달력', where: '메뉴', desc: '출고 · 출장 · 일정 달력.', href: 'calendar' },
  { key: 'plaza', icon: '🪼', name: '광장', where: '홈 해파리', desc: '부서 쉼터 (게임 · 쪽지 · 오늘의 단어).', href: 'plaza' },
  { key: 'settings', icon: '⚙️', name: '설정', where: '메뉴', desc: '알림 · 비밀번호 등 개인 설정.', href: 'settings' },
];

const HIDDEN: Pg[] = [
  { key: 'thome', icon: '🏢', name: '무역사무 홈', where: '무역사무 페이지', desc: '무역사무 담당자의 오늘 할 일.', href: 'thome' },
  { key: 'twork', icon: '📋', name: '무역사무 업무', where: '무역사무 페이지', desc: '요청 받은 업무 처리 목록.', href: 'twork' },
  { key: 'tmemo', icon: '🗒', name: '업체 메모', where: '무역사무 페이지', desc: '업체별 서류 · 주의사항 메모.', href: 'tmemo' },
  { key: 'tship', icon: '🚢', name: '무역 출고관리 (주문 묶기)', where: '무역사무 페이지', desc: '조별 주문 묶기 · 서류 · 출고 처리.', href: 'tship' },
  { key: 'texport', icon: '💹', name: '수출매출', where: '무역사무 페이지', desc: '수출 매출 집계.', href: 'texport' },
  { key: 'treports', icon: '📑', name: '무역 보고방', where: '무역사무 페이지', desc: '무역사무 보고 글.', href: 'treports' },
  { key: 'translate', icon: '🔤', name: '제품번역', where: '도구 메뉴 (조장만)', desc: '제품명 · 설명 번역.', href: 'translate' },
  { key: 'marketing', icon: '📣', name: '마케팅', where: '메뉴 (마케팅 멤버)', desc: '마케팅 프로젝트 · 인사이트 · 노트.', href: 'marketing' },
  { key: 'adminset', icon: '🛡', name: '관리자 설정', where: '설정 안', desc: '권한 · 매출 API · 헤더 효과 · 발표 모드 등.', href: 'settings' },
  { key: 'teamswitch', icon: '🔁', name: '조 바꾸기', where: '맨 위', desc: '다른 조 화면으로 바꿔 보기.' },
];

const ALL = [...SHOWN.map((p) => ({ ...p, sec: 1 as const })), ...HIDDEN.map((p) => ({ ...p, sec: 2 as const }))];
const PLACES = ['맨 위 탭', '메뉴', '도구 메뉴', '홈 화면 안', '조 현황 안', '출고 관리 안', '설정 안'];
const DEC: { d: Exclude<Decision, ''>; label: string; cls: string; sec?: 1 | 2 }[] = [
  { d: 'keep', label: '✅ 유지', cls: 'keep', sec: 1 },
  { d: 'add', label: '➕ 보이게 추가', cls: 'add', sec: 2 },
  { d: 'move', label: '↪ 옮기기', cls: 'move' },
  { d: 'drop', label: '✕ 빼기', cls: 'drop', sec: 1 },
];
const DEC_LABEL: Record<string, string> = { keep: '✅ 유지', add: '➕ 보이게 추가', move: '↪ 옮기기', drop: '✕ 빼기', '': '— 미정' };

const LS = 'gd:directorReview';
const ref = () => doc(db, 'adminNotes', 'directorReview');

function useNotes(): [Notes, (k: string, n: Note) => void, () => void] {
  const [notes, setNotes] = useState<Notes>(() => {
    if (DATA_MODE !== 'local') return {};
    try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch { return {}; }
  });
  const timers = useRef<Record<string, number>>({});
  const pending = useRef(new Set<string>());
  useEffect(() => {
    if (DATA_MODE === 'local') return;
    return onSnapshot(ref(), (s) => {
      const srv = (s.data()?.notes as Notes) || {};
      // 아직 저장 안 된 (입력 중인) 칸은 내 화면 값을 그대로 둬요
      setNotes((prev) => { const next = { ...srv }; for (const k of pending.current) if (prev[k]) next[k] = prev[k]; return next; });
    }, () => {});
  }, []);
  const save = (k: string, n: Note) => {
    setNotes((prev) => {
      const next = { ...prev, [k]: n };
      if (DATA_MODE === 'local') {
        try { localStorage.setItem(LS, JSON.stringify(next)); } catch { /* */ }
      } else {
        window.clearTimeout(timers.current[k]);
        pending.current.add(k);
        timers.current[k] = window.setTimeout(() => {
          pending.current.delete(k);
          setDoc(ref(), { notes: { [k]: JSON.parse(JSON.stringify(n)) }, at: Date.now() }, { mergeFields: [`notes.${k}`, 'at'] }).catch(() => alert('저장 실패 — 잠시 뒤 다시 해 주세요'));
        }, 500);
      }
      return next;
    });
  };
  const reset = () => {
    setNotes({});
    if (DATA_MODE === 'local') { try { localStorage.removeItem(LS); } catch { /* */ } }
    else setDoc(ref(), { notes: {}, at: Date.now() }).catch(() => {});
  };
  return [notes, save, reset];
}

/* ── 미리보기 안 요소 고르기 ───────────────────────── */
const EL_COLOR: Record<string, string> = { drop: '#c95b5b', move: '#d9a23a', keep: '#5aa86c', add: '#4f86d6', '': '#8a5cd1' };
/** 다시 찾을 수 있게 간단한 CSS 경로 */
function cssPath(el: Element): string {
  const parts: string[] = [];
  let e: Element | null = el;
  while (e && e.tagName !== 'BODY' && e.tagName !== 'HTML') {
    const par: Element | null = e.parentElement;
    if (!par) break;
    const same = [...par.children].filter((c) => c.tagName === e!.tagName);
    parts.unshift(`${e.tagName.toLowerCase()}${same.length > 1 ? `:nth-of-type(${same.indexOf(e) + 1})` : ''}`);
    e = par;
  }
  return parts.join(' > ');
}
/** 사람이 알아볼 이름: 안쪽 제목 → 글자 앞부분 */
function labelOf(el: Element): string {
  const h = el.querySelector('h1, h2, h3, h4, legend, th, b, strong');
  const t = (h?.textContent || (el as HTMLElement).innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  return t ? (t.length > 40 ? t.slice(0, 40) + '…' : t) : `<${el.tagName.toLowerCase()}>`;
}
const isTiny = (el: Element) => { const r = el.getBoundingClientRect(); return r.width < 24 || r.height < 14; };

function Preview({ href, els, picking, onPick, onStopPick }: {
  href?: string; els: El[]; picking: boolean; onPick: (path: string, label: string) => void; onStopPick: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = useState(1);
  const [ready, setReady] = useState(false);
  const W = 1360;
  // 상자 너비에 맞춰 데스크톱 화면을 줄여서 보여 줘요
  useEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => setScale(Math.min(1, el.clientWidth / W));
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const src = useRef(`${location.pathname}#/${href || 'home'}`).current;
  // 페이지 바꾸기: 다시 불러오지 않고 주소만 바꿔요
  useEffect(() => {
    const w = frame.current?.contentWindow;
    if (!ready || !w) return;
    const h = `#/${href || 'home'}`;
    if (w.location.hash !== h) { w.location.hash = h; w.scrollTo(0, 0); }
  }, [href, ready]);
  // 고른 요소 테두리 그리기
  useEffect(() => {
    if (!ready) return;
    const d = frame.current?.contentDocument; if (!d) return;
    let ov = d.getElementById('dr-ov');
    if (!ov) {
      ov = d.createElement('div'); ov.id = 'dr-ov';
      ov.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483646';
      d.body.appendChild(ov);
    }
    const draw = () => {
      if (!ov) return;
      ov.innerHTML = '';
      els.forEach((m, n) => {
        let t: Element | null = null;
        try { t = d.querySelector(m.path); } catch { /* */ }
        if (!t) return;
        const r = t.getBoundingClientRect();
        if (r.bottom < 0 || r.top > d.defaultView!.innerHeight) return;
        const c = EL_COLOR[m.d] || EL_COLOR[''];
        const b = d.createElement('div');
        b.style.cssText = `position:fixed;left:${r.left - 2}px;top:${r.top - 2}px;width:${r.width + 4}px;height:${r.height + 4}px;border:3px solid ${c};border-radius:6px;background:${c}18;box-sizing:border-box`;
        const tag = d.createElement('span');
        tag.textContent = `${n + 1}`;
        tag.style.cssText = `position:absolute;left:-3px;top:-3px;transform:translateY(-100%);background:${c};color:#fff;font:700 13px sans-serif;padding:2px 7px;border-radius:6px 6px 6px 0`;
        b.appendChild(tag);
        ov!.appendChild(b);
      });
    };
    draw();
    const t = window.setInterval(draw, 400);
    return () => { window.clearInterval(t); if (ov) ov.innerHTML = ''; };
  }, [els, ready, href]);
  // 고르기 모드: 올리면 테두리, 누르면 고르기 (Esc 끝)
  useEffect(() => {
    if (!picking || !ready) return;
    const d = frame.current?.contentDocument; if (!d) return;
    const hl = d.createElement('div');
    hl.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;border:3px dashed #8a5cd1;background:#8a5cd122;border-radius:6px;display:none';
    const tip = d.createElement('span');
    tip.style.cssText = 'position:absolute;left:0;top:-3px;transform:translateY(-100%);background:#8a5cd1;color:#fff;font:600 12px sans-serif;padding:2px 7px;border-radius:6px;white-space:nowrap;max-width:420px;overflow:hidden;text-overflow:ellipsis';
    hl.appendChild(tip);
    d.body.appendChild(hl);
    let cur: Element | null = null;
    const pickable = (e: Element | null) => {
      while (e && e !== d.body && isTiny(e)) e = e.parentElement;
      return e && e !== d.body && e.id !== 'dr-ov' ? e : null;
    };
    const show = (e: Element | null) => {
      cur = e;
      if (!e) { hl.style.display = 'none'; return; }
      const r = e.getBoundingClientRect();
      Object.assign(hl.style, { display: 'block', left: `${r.left - 2}px`, top: `${r.top - 2}px`, width: `${r.width + 4}px`, height: `${r.height + 4}px` });
      tip.textContent = `${labelOf(e)}  ·  휠 클릭/Alt: 더 큰 칸`;
    };
    const over = (ev: MouseEvent) => show(pickable(ev.target as Element));
    const block = (ev: Event) => { ev.preventDefault(); ev.stopPropagation(); };
    const click = (ev: MouseEvent) => {
      block(ev);
      let e = cur;
      if (ev.altKey && e?.parentElement && e.parentElement !== d.body) e = e.parentElement;
      if (e) onPick(cssPath(e), labelOf(e));
    };
    const aux = (ev: MouseEvent) => { if (ev.button === 1 && cur?.parentElement && cur.parentElement !== d.body) { block(ev); show(cur.parentElement); } };
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape') onStopPick(); };
    d.addEventListener('mouseover', over, true);
    d.addEventListener('click', click, true);
    d.addEventListener('mousedown', block, true);
    d.addEventListener('mouseup', block, true);
    d.addEventListener('auxclick', aux, true);
    d.addEventListener('keydown', key, true);
    d.documentElement.style.cursor = 'crosshair';
    return () => {
      d.removeEventListener('mouseover', over, true);
      d.removeEventListener('click', click, true);
      d.removeEventListener('mousedown', block, true);
      d.removeEventListener('mouseup', block, true);
      d.removeEventListener('auxclick', aux, true);
      d.removeEventListener('keydown', key, true);
      d.documentElement.style.cursor = '';
      hl.remove();
    };
  }, [picking, ready, onPick, onStopPick]);
  return (
    <div className={`dr-pv ${picking ? 'picking' : ''}`} ref={box}>
      <div className="dr-pv-in" style={{ width: W, height: `${100 / scale}%`, transform: `scale(${scale})` }}>
        <iframe ref={frame} src={src} title="미리보기" onLoad={() => setReady(true)} />
      </div>
      {!ready && <div className="dr-pv-wait">화면 불러오는 중…</div>}
    </div>
  );
}

export default function DirectorReview({ onClose }: { onClose: () => void }) {
  const [notes, save, reset] = useNotes();
  const [i, setI] = useState(-1); // -1 = 표지, ALL.length = 끝
  const [view, setView] = useState<'deck' | 'list'>('deck');
  const [picking, setPicking] = useState(false);
  const last = ALL.length;

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('textarea, input, select')) { if (e.key === 'Escape') t.blur(); return; }
      if (e.key === 'ArrowRight') setI((x) => Math.min(last, x + 1));
      else if (e.key === 'ArrowLeft') setI((x) => Math.max(-1, x - 1));
      else if (e.key === 'Escape') { if (picking) setPicking(false); else onClose(); }
    };
    window.addEventListener('keydown', k);
    document.documentElement.classList.add('dr-open');
    return () => { window.removeEventListener('keydown', k); document.documentElement.classList.remove('dr-open'); };
  }, [last, onClose, picking]);
  useEffect(() => setPicking(false), [i, view]);

  const done = ALL.filter((p) => notes[p.key]?.d || notes[p.key]?.memo || notes[p.key]?.els?.length).length;
  const p = i >= 0 && i < last ? ALL[i] : null;
  const n: Note = (p && notes[p.key]) || { d: '' };
  const els = n.els ?? [];
  const latest = useRef({ p, n }); latest.current = { p, n };
  const onPick = useMemo(() => (path: string, label: string) => {
    const { p: pg, n: nn } = latest.current; if (!pg) return;
    const list = nn.els ?? [];
    if (list.some((x) => x.path === path)) return;
    save(pg.key, { ...nn, els: [...list, { id: Math.random().toString(36).slice(2, 8), path, label, d: 'drop' }] });
  }, [save]);
  const stopPick = useMemo(() => () => setPicking(false), []);
  const setEl = (id: string, patch: Partial<El> | null) => {
    if (!p) return;
    save(p.key, { ...n, els: patch ? els.map((x) => (x.id === id ? { ...x, ...patch } : x)) : els.filter((x) => x.id !== id) });
  };

  return (
    <div className="dr" role="dialog" aria-label="이사님 발표용 페이지">
      <header className="dr-head">
        <b>🎛 이사님 전용 화면 정하기</b>
        <div className="dr-tabs">
          <button className={view === 'deck' ? 'on' : ''} onClick={() => setView('deck')}>🎤 발표</button>
          <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>📋 메모 한눈에 보기</button>
        </div>
        <span className="dr-prog">{done} / {last} 표시함</span>
        <button className="dr-x" onClick={onClose} title="닫기 (Esc)">✕</button>
      </header>

      {view === 'list' ? (
        <Summary notes={notes} onJump={(k) => { setI(ALL.findIndex((x) => x.key === k)); setView('deck'); }} onReset={reset} />
      ) : (
        <>
          <div className="dr-rail">
            {[1, 2].map((sec) => (
              <div key={sec} className="dr-rail-sec">
                <span>{sec === 1 ? '① 보이는' : '② 안 보이는'}</span>
                {ALL.map((x, xi) => x.sec === sec && (
                  <button key={x.key} title={x.name}
                    className={`dr-dot ${xi === i ? 'cur' : ''} ${notes[x.key]?.d || ''} ${notes[x.key]?.memo || notes[x.key]?.els?.length ? 'memo' : ''}`}
                    onClick={() => setI(xi)}>{x.icon}</button>
                ))}
              </div>
            ))}
          </div>
          {p ? (
            <main className="dr-split">
              <Preview href={p.href} els={els} picking={picking} onPick={onPick} onStopPick={stopPick} />
              <aside className="dr-side">
                <div className={`dr-sec s${p.sec}`}>{p.sec === 1 ? '① 이사님께 보이는 페이지' : '② 이사님께 안 보이는 페이지'} · {ALL.filter((x) => x.sec === p.sec).indexOf(p) + 1}/{p.sec === 1 ? SHOWN.length : HIDDEN.length}</div>
                <div className="dr-title"><span className="dr-ic">{p.icon}</span><h1>{p.name}</h1></div>
                <div className="dr-where">지금 위치: <b>{p.where}</b></div>
                <p className="dr-desc">{p.desc}</p>
                <div className="dr-lbl">페이지 전체</div>
                <div className="dr-decs">
                  {DEC.filter((d) => !d.sec || d.sec === p.sec).map((d) => (
                    <button key={d.d} className={`dr-dec ${d.cls} ${n.d === d.d ? 'on' : ''}`}
                      onClick={() => save(p.key, { ...n, d: n.d === d.d ? '' : d.d })}>{d.label}</button>
                  ))}
                </div>
                {(n.d === 'move' || n.d === 'add') && (
                  <ToPick value={n.to} skip={p.where} label={n.d === 'move' ? '어디로?' : '어디에 넣을까?'} onChange={(to) => save(p.key, { ...n, to })} />
                )}
                <div className="dr-lbl">
                  화면 안 요소 {els.length > 0 && <small>{els.length}</small>}
                  <button className={`dr-pick ${picking ? 'on' : ''}`} onClick={() => setPicking(!picking)}>
                    {picking ? '✓ 고르기 끝 (Esc)' : '🎯 화면에서 고르기'}
                  </button>
                </div>
                {picking && <p className="dr-hint">왼쪽 화면에서 빼거나 옮길 부분을 누르세요. 마우스 휠 클릭 (또는 Alt+클릭)으로 더 큰 칸을 골라요.</p>}
                {els.map((x, xi) => (
                  <div key={x.id} className="dr-el" style={{ borderLeftColor: EL_COLOR[x.d] || EL_COLOR[''] }}>
                    <div className="dr-el-top">
                      <span className="dr-el-no" style={{ background: EL_COLOR[x.d] || EL_COLOR[''] }}>{xi + 1}</span>
                      <input className="dr-el-name" value={x.label} onChange={(e) => setEl(x.id, { label: e.target.value })} />
                      <button className="dr-el-del" title="지우기" onClick={() => setEl(x.id, null)}>✕</button>
                    </div>
                    <div className="dr-el-decs">
                      {(['drop', 'move', 'keep'] as const).map((d) => (
                        <button key={d} className={`${d} ${x.d === d ? 'on' : ''}`} onClick={() => setEl(x.id, { d: x.d === d ? '' : d })}>{DEC_LABEL[d]}</button>
                      ))}
                    </div>
                    {x.d === 'move' && <ToPick value={x.to} label="어디로?" onChange={(to) => setEl(x.id, { to })} />}
                    <input className="dr-el-memo" placeholder="메모" value={x.memo || ''} onChange={(e) => setEl(x.id, { memo: e.target.value })} />
                  </div>
                ))}
                <div className="dr-lbl">메모</div>
                <textarea className="dr-memo" placeholder="이사님 말씀, 바꿀 점 …" value={n.memo || ''}
                  onChange={(e) => save(p.key, { ...n, memo: e.target.value })} />
              </aside>
            </main>
          ) : (
            <main className="dr-stage">
              {i === -1 && (
                <div className="dr-cover">
                  <h1>이사님 전용 화면 정하기</h1>
                  <p>지금 화면을 하나씩 보면서<br /><b>유지할 것 · 뺄 것 · 옮길 것 · 새로 보여 드릴 것</b>을 정해요.</p>
                  <ol>
                    <li>① 이사님께 지금 <b>보이는</b> 페이지 {SHOWN.length}개</li>
                    <li>② 이사님께 지금 <b>안 보이는</b> 페이지 {HIDDEN.length}개</li>
                    <li>③ 메모 한눈에 보기</li>
                  </ol>
                  <button className="primary" onClick={() => setI(0)}>시작 →</button>
                  <p className="muted small">← → 로 넘기고, Esc 로 닫아요. 화면 안 부분은 🎯 로 골라 표시해요. 표시와 메모는 바로 저장돼요.</p>
                </div>
              )}
              {i === last && (
                <div className="dr-cover">
                  <h1>끝! 🎉</h1>
                  <p>{done}개 페이지에 표시 · 메모를 남겼어요.</p>
                  <button className="primary" onClick={() => setView('list')}>📋 메모 한눈에 보기</button>
                </div>
              )}
            </main>
          )}
          <footer className="dr-nav">
            <button disabled={i <= -1} onClick={() => setI(i - 1)}>← 이전</button>
            <span>{i < 0 ? '표지' : i >= last ? '끝' : `${i + 1} / ${last}`}</span>
            <button disabled={i >= last} onClick={() => setI(i + 1)}>다음 →</button>
          </footer>
        </>
      )}
    </div>
  );
}

function ToPick({ value, skip, label, onChange }: { value?: string; skip?: string; label: string; onChange: (v: string | undefined) => void }) {
  return (
    <div className="dr-to">
      <span>{label}</span>
      {PLACES.filter((x) => x !== skip).map((x) => (
        <button key={x} className={value === x ? 'on' : ''} onClick={() => onChange(value === x ? undefined : x)}>{x}</button>
      ))}
      <input placeholder="직접 쓰기" value={value && !PLACES.includes(value) ? value : ''} onChange={(e) => onChange(e.target.value || undefined)} />
    </div>
  );
}

const elLine = (x: El) => `${x.label}${x.d ? ` · ${DEC_LABEL[x.d]}` : ''}${x.to ? ` → ${x.to}` : ''}${x.memo ? ` : ${x.memo}` : ''}`;

function Summary({ notes, onJump, onReset }: { notes: Notes; onJump: (k: string) => void; onReset: () => void }) {
  const groups = useMemo(() => {
    const order: Decision[] = ['keep', 'add', 'move', 'drop', ''];
    return order.map((d) => ({ d, items: ALL.filter((p) => (notes[p.key]?.d || '') === d) })).filter((g) => g.items.length);
  }, [notes]);
  const text = () => groups.map((g) => `[${DEC_LABEL[g.d]}]\n` + g.items.map((p) => {
    const n = notes[p.key] || { d: '' };
    const els = (n.els ?? []).map((x, xi) => `    ${xi + 1}) ${elLine(x)}`).join('\n');
    return `- ${p.name}${n.to ? ` → ${n.to}` : ''}${n.memo ? ` : ${n.memo.replace(/\n/g, ' / ')}` : ''}${els ? `\n${els}` : ''}`;
  }).join('\n')).join('\n\n');
  const [copied, setCopied] = useState(false);
  return (
    <main className="dr-sum">
      <div className="dr-sum-bar">
        <button className="primary" onClick={() => { navigator.clipboard?.writeText(text()); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? '✓ 복사됨' : '📋 전체 복사'}</button>
        <button onClick={() => { if (confirm('표시와 메모를 모두 지울까요?')) onReset(); }}>🗑 모두 지우기</button>
      </div>
      {groups.map((g) => (
        <section key={g.d || 'none'} className={`dr-grp ${g.d || 'none'}`}>
          <h2>{DEC_LABEL[g.d]} <small>{g.items.length}</small></h2>
          <table>
            <tbody>
              {g.items.map((p) => {
                const n = notes[p.key] || { d: '' };
                return (
                  <tr key={p.key} onClick={() => onJump(p.key)} title="눌러서 그 장으로">
                    <td className="ic">{p.icon}</td>
                    <td className="nm"><b>{p.name}</b><span>{p.sec === 1 ? '보이는' : '안 보이는'} · {p.where}</span></td>
                    <td className="to">{n.to ? `→ ${n.to}` : ''}</td>
                    <td className="mm">
                      {n.memo || (!n.els?.length && <span className="muted">—</span>)}
                      {!!n.els?.length && (
                        <ul className="dr-sum-els">
                          {n.els.map((x, xi) => (
                            <li key={x.id}><span className="dr-el-no" style={{ background: EL_COLOR[x.d] || EL_COLOR[''] }}>{xi + 1}</span>{elLine(x)}</li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </main>
  );
}

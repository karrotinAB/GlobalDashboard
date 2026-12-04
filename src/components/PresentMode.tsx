// IT 발표 모드: 실제 화면 위에 메모를 크게 띄우고, 보여줄 부분만 밝게
//   켜기: 설정 › 🛡 관리자 설정 › 🎤 IT 발표 모드 (관리자만)   순서·글: src/lib/presentDeck.ts
//   → / Space / PageDown 다음 · ← / PageUp 이전 · T 목차 · H 메모 숨기기 · D 어둡게 끄기 · Esc 끝내기
//   발표 중에도 화면은 그대로 눌러짐 (진짜 데모)
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { PRESENT_DECK, tocOf, type PresentStep, type PresentTarget } from '../lib/presentDeck';
import { guideDeck, readStarOnly, readStars, setStarOnly, toggleStar } from '../lib/guideDeck';
import { rectOf } from '../lib/zoom';

const KEY = 'gd:present';
const KIND = 'gd:presentKind'; // 'it' = IT 발표 · 'guide' = 글사부 설명 (고른 장만)
export type DeckKind = 'it' | 'guide';
let kind: DeckKind = (() => {
  try {
    return localStorage.getItem(KIND) === 'guide' ? 'guide' : 'it';
  } catch {
    return 'it';
  }
})();
let DECK: PresentStep[] = kind === 'guide' ? guideDeck() : PRESENT_DECK;
const subs = new Set<() => void>();
const read = (): number | null => {
  try {
    const v = localStorage.getItem(KEY);
    if (v === null) return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(DECK.length - 1, n)) : 0;
  } catch {
    return null;
  }
};
let cur: number | null = read();
function setStep(n: number | null) {
  cur = n === null ? null : Math.max(0, Math.min(DECK.length - 1, n));
  try {
    if (cur === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(cur));
  } catch {
    /* 저장 못 해도 발표는 됨 (새로고침하면 처음부터) */
  }
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
export const startPresent = (k: DeckKind = 'it') => {
  kind = k;
  DECK = k === 'guide' ? guideDeck() : PRESENT_DECK;
  try {
    localStorage.setItem(KIND, k);
  } catch {
    /* 무시 */
  }
  setStep(0);
};
/** 페이지 안 탭을 미리 골라 둠 (각 페이지가 localStorage 로 탭을 기억 · 열려 있으면 'gd-ls' 로 바로 바꿈) */
export function applyLs(ls?: Record<string, string>) {
  for (const [k, v] of Object.entries(ls ?? {})) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* 무시 */
    }
    window.dispatchEvent(new CustomEvent('gd-ls', { detail: { key: k, value: v } }));
  }
}
/** 글사부 설명 중 '별표만 보기' 켜고 끄기: 지금 보던 장을 유지하며 장 목록을 다시 만듦 */
function rebuildGuide(starOnly: boolean, keepId?: string) {
  setStarOnly(starOnly);
  DECK = guideDeck();
  const i = keepId ? DECK.findIndex((x) => (x as { id?: string }).id === keepId) : -1;
  setStep(i >= 0 ? i : 0);
}
export const usePresenting = () => useSyncExternalStore(subscribe, () => cur) !== null;

function findTarget(t: PresentTarget): Element | null {
  // 발표 메모(.pm) 안의 글은 빼고 — 메모 제목에 같은 글자가 있으면 메모를 밝게 하는 일이 있었음
  const all = Array.from(document.querySelectorAll(t.sel)).filter((el) => !el.closest('.pm'));
  const hit = t.text ? all.find((el) => el.textContent?.includes(t.text!)) : all[0];
  if (!hit) return null;
  return t.closest ? hit.closest(t.closest) ?? hit : hit;
}

type Box = { left: number; top: number; width: number; height: number };

export default function PresentMode({ allowed }: { allowed: boolean }) {
  const step = useSyncExternalStore(subscribe, () => cur);
  const [hideNote, setHideNote] = useState(false);
  const [noDim, setNoDim] = useState(false);
  const [toc, setToc] = useState(false);
  const [box, setBox] = useState<Box | null>(null);
  const [mark, setMark] = useState<Box | null>(null); // 메뉴 안 눌러야 할 줄
  const s: PresentStep | null = step === null ? null : DECK[step] ?? null;
  const TOC = tocOf(DECK);
  // ⭐ 별표 (글사부 설명만)
  const isGuide = kind === 'guide';
  const sid = (s as { id?: string } | null)?.id;
  const [stars, setStars] = useState<Set<string>>(readStars);
  const [starOnly, setStarOnlyS] = useState(readStarOnly);
  const starNow = () => sid && sid !== 'cover' && sid !== 'end' && setStars(new Set(toggleStar(sid)));
  const flipStarOnly = () => {
    const next = !starOnly;
    if (next && !stars.size) return alert('아직 별표 친 장이 없어요. ☆ 를 눌러(또는 S) 장마다 표시해 주세요.');
    setStarOnlyS(next);
    rebuildGuide(next, sid);
  };

  // 단계가 바뀌면 그 페이지로
  useEffect(() => {
    if (s?.ls) applyLs(s.ls);
    if (!s?.page || s.stay) return;
    const want = `#/${s.page}`;
    if (window.location.hash.split('?')[0] !== want) window.location.hash = `/${s.page}`;
  }, [s]);

  // target.open: 드롭다운(내 계정 · 도구함)을 열어 둔 채로 보여주기 · 다른 장으로 가면 닫기
  useEffect(() => {
    if (!s?.target?.open) return;
    const t = s.target;
    const btn = () => findTarget(t)?.querySelector<HTMLButtonElement>(':scope > button');
    const isOpen = () => !!findTarget(t)?.querySelector('[role="menu"]');
    const timer = window.setTimeout(() => {
      if (!isOpen()) btn()?.click();
    }, 250);
    return () => {
      window.clearTimeout(timer);
      if (isOpen()) btn()?.click();
    };
  }, [s]);

  // scroll: 'bottom' — 페이지가 다 그려질 때까지 잠깐 몇 번 맨 아래로
  useEffect(() => {
    if (s?.scroll !== 'bottom') return;
    let n = 0;
    const down = () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: n ? 'auto' : 'smooth' });
    const timer = window.setInterval(() => {
      down();
      if (++n >= 8) window.clearInterval(timer);
    }, 300);
    return () => window.clearInterval(timer);
  }, [s]);

  // click: 이 장에서 팝업을 열어 보여주기 (페이지가 늦게 그려져도 잠깐 기다렸다가) · 다른 장으로 가면 그 팝업 닫기
  useEffect(() => {
    if (!s?.click) return;
    const sel = s.click;
    let opened = false;
    const before = document.querySelectorAll('[role="dialog"]').length;
    const timer = window.setInterval(() => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) return;
      window.clearInterval(timer);
      el.click();
      opened = true;
    }, 200);
    const giveUp = window.setTimeout(() => window.clearInterval(timer), 6000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(giveUp);
      if (!opened) return;
      // 이 장에서 연 팝업만 (위에 쌓인 것부터) 닫기
      const dialogs = Array.from(document.querySelectorAll('[role="dialog"]')).filter((d) => !d.closest('.pm'));
      for (const d of dialogs.slice(before).reverse()) d.querySelector<HTMLButtonElement>('[aria-label="닫기"]')?.click();
    };
  }, [s]);

  // 밝게 할 부분 찾기 (페이지가 늦게 그려져도 따라가게 계속 잼) · 처음 찾으면 그쪽으로 스크롤
  useLayoutEffect(() => {
    setBox(null);
    setMark(null);
    if (!s?.target) return;
    let scrolled = false;
    let raf = 0;
    const tick = () => {
      // 발표 중에 창(주소록 등)을 열면 그 창을 밝게 · 닫으면 다시 원래 자리
      const pops = Array.from(document.querySelectorAll('[role="dialog"], .img-zoom')).filter((d) => !d.closest('.pm'));
      const el = pops[pops.length - 1] ?? findTarget(s.target!);
      // 숨은 칸(다른 탭 안 등)은 없는 것으로 — 화면 전체가 어두워지지 않게
      if (el && el.getClientRects().length > 0) {
        if (!scrolled && !pops.length) {
          scrolled = true;
          el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
        // 버튼 + 열린 드롭다운(내 계정 · 도구함)을 같이 밝게
        const r = rectOf(el);
        for (const m of Array.from(el.querySelectorAll('[role="menu"]'))) {
          const q = rectOf(m);
          const right = Math.max(r.right, q.right), bottom = Math.max(r.bottom, q.bottom);
          r.left = Math.min(r.left, q.left);
          r.top = Math.min(r.top, q.top);
          r.width = right - r.left;
          r.height = bottom - r.top;
          r.right = right;
          r.bottom = bottom;
        }
        const it = s.target!.item ? Array.from(el.querySelectorAll('[role="menuitem"]')).find((m) => m.textContent?.includes(s.target!.item!)) : null;
        const ir = it ? rectOf(it) : null;
        setMark((b) => (!ir ? null : b && Math.abs(b.left - ir.left) < 0.5 && Math.abs(b.top - ir.top) < 0.5 && Math.abs(b.width - ir.width) < 0.5 ? b : { left: ir.left, top: ir.top, width: ir.width, height: ir.height }));
        setBox((b) => (b && Math.abs(b.left - r.left) < 0.5 && Math.abs(b.top - r.top) < 0.5 && Math.abs(b.width - r.width) < 0.5 && Math.abs(b.height - r.height) < 0.5 ? b : { left: r.left, top: r.top, width: r.width, height: r.height }));
      } else {
        setBox(null);
        setMark(null);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [s]);

  // 키보드 (발표용 리모컨은 PageUp/PageDown 을 보냄) · 입력 칸에서 쓰는 중이면 무시
  useEffect(() => {
    if (step === null) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) {
        if (e.key === 'Escape') el.blur();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (toc && k === 'Escape') {
        setToc(false);
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (k === 'ArrowRight' || k === 'PageDown' || k === ' ') setStep(step + 1);
      else if (k === 'ArrowLeft' || k === 'PageUp') setStep(step - 1);
      else if (k === 'Home') setStep(0);
      else if (k === 'End') setStep(DECK.length - 1);
      else if (k === 'Escape') {
        if (document.querySelector('[role="menu"], [role="dialog"]')) return; // 열린 메뉴 · 창부터 닫기
        setStep(null);
      }
      else if (k === 'h' || k === 'H') setHideNote((v) => !v);
      else if (k === 'd' || k === 'D') setNoDim((v) => !v);
      else if (k === 't' || k === 'T') setToc((v) => !v);
      else if ((k === 's' || k === 'S') && isGuide) starNow();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, toc, sid]);

  useEffect(() => {
    document.documentElement.classList.toggle('presenting', step !== null);
    return () => document.documentElement.classList.remove('presenting');
  }, [step]);

  // 목차에서 고르면 닫힘 · 단계가 바뀌면 메모 다시 보이게
  useEffect(() => {
    setToc(false);
    setHideNote(false);
  }, [step]);

  if (step === null || !s || !allowed) return null;
  const slide = !s.page;
  const over = !!s.page && !!s.over; // 실제 화면 위에 어둡게 깔고 슬라이드
  const last = step === DECK.length - 1;
  const pad = 10;

  return (
    <div className="pm" aria-live="polite">
      {slide || over ? (
        <div className={over ? 'pm-over' : 'pm-slide'}>
          <div className="pm-slide-in">
            {s.kicker && <div className="pm-kicker">{s.kicker}</div>}
            <h1 className={`pm-slide-title ${step === 0 ? 'pm-cover' : ''}`}>{s.title}</h1>
            <Extras s={s} />
            {s.body && <Body lines={s.body} />}
            {s.foot && <p className="pm-foot">{s.foot}</p>}
          </div>
        </div>
      ) : (
        <>
          {box && !noDim && (
            <div
              className="pm-spot"
              style={{ left: box.left - pad, top: box.top - pad, width: box.width + pad * 2, height: box.height + pad * 2 }}
            />
          )}
          {mark && <div className="pm-mark" style={{ left: mark.left - 4, top: mark.top - 2, width: mark.width + 8, height: mark.height + 4 }} />}
          {!hideNote && !s.bare && (
            <div className={`pm-note pm-note-${s.note ?? 'right'}`}>
              {s.kicker && <div className="pm-kicker">{s.kicker}</div>}
              <h2 className="pm-note-title">{s.title}</h2>
              <Extras s={s} />
              {s.body && <Body lines={s.body} />}
              {s.foot && <p className="pm-foot">{s.foot}</p>}
            </div>
          )}
        </>
      )}
      {toc && (
        <div className="pm-toc-bg" onClick={() => setToc(false)}>
          <nav className="pm-toc" onClick={(e) => e.stopPropagation()} aria-label="발표 목차">
            <div className="pm-toc-head">
              <b>목차</b>
              <span className="muted small">눌러서 그 장으로 · T 로 열고 닫기</span>
            </div>
            {TOC.map((g) => {
              const here = g.steps.some((x) => x.i === step);
              return (
                <div key={g.section} className={`pm-toc-sec ${here ? 'here' : ''}`}>
                  <button className="pm-toc-title" onClick={() => setStep(g.start)}>
                    <span>{g.section}</span>
                    <span className="pm-toc-n">{g.start + 1}</span>
                  </button>
                  {g.steps.length > 1 && (
                    <div className="pm-toc-steps">
                      {g.steps.map((x) => (
                        <button key={x.i} className={x.i === step ? 'on' : ''} onClick={() => setStep(x.i)}>
                          <span className="pm-toc-n">{x.i + 1}</span> {x.title}
                          {isGuide && stars.has((DECK[x.i] as { id?: string }).id ?? '') && <span className="pm-toc-star">★</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </div>
      )}
      <div className="pm-bar">
        <button className={`pm-toc-btn ${toc ? 'on' : ''}`} onClick={() => setToc((v) => !v)} title="목차 (T)">
          ☰ 목차
        </button>
        <button onClick={() => setStep(step - 1)} disabled={step === 0} aria-label="이전">
          ←
        </button>
        <span className="pm-count" title={s.section}>
          {step + 1} / {DECK.length}
        </span>
        <button onClick={() => (last ? setStep(null) : setStep(step + 1))} aria-label={last ? '발표 끝내기' : '다음'}>
          {last ? '끝' : '→'}
        </button>
        {isGuide && sid !== 'cover' && sid !== 'end' && (
          <button className={`pm-star ${sid && stars.has(sid) ? 'on' : ''}`} onClick={starNow} title="이 장에 별표 (S)">
            {sid && stars.has(sid) ? '★' : '☆'}
          </button>
        )}
        {isGuide && (
          <button className={starOnly ? 'on' : ''} onClick={flipStarOnly} title="별표 친 장만 보기 / 전체 보기">
            {starOnly ? `★만 (${stars.size})` : '★만 보기'}
          </button>
        )}
        {!slide && !over && !s.bare && (
          <button className={hideNote ? 'on' : ''} onClick={() => setHideNote((v) => !v)} title="메모 숨기기/보이기 (H)">
            메모
          </button>
        )}
        {!slide && !over && s.target && (
          <button className={noDim ? 'on' : ''} onClick={() => setNoDim((v) => !v)} title="어둡게 하기 끄기/켜기 (D)">
            밝게
          </button>
        )}
        <span className="pm-dots" aria-hidden="true">
          {DECK.map((_, i) => (
            <i key={i} className={i === step ? 'on' : i < step ? 'done' : ''} onClick={() => setStep(i)} />
          ))}
        </span>
        <button className="pm-exit" onClick={() => setStep(null)} title="발표 끝내기 (Esc)">
          ✕
        </button>
      </div>
    </div>
  );
}

function Body({ lines }: { lines: string[] }) {
  const items = lines.filter((l) => l.startsWith('· '));
  const paras = lines.filter((l) => !l.startsWith('· '));
  return (
    <div className="pm-body">
      {paras.map((l, i) => (
        <p key={i}>{l}</p>
      ))}
      {items.length > 0 && (
        <ul>
          {items.map((l, i) => (
            <li key={i}>{l.slice(2)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 상자 그림 · 두 칸 비교 · 표 */
function Extras({ s }: { s: PresentStep }) {
  return (
    <>
      {s.flow && (
        <div className="pm-flow">
          {s.flow.map((row, r) => (
            <div key={r} className="pm-flow-row">
              {row.label && <span className="pm-flow-label">{row.label}</span>}
              {row.items.map((it, i) => (
                <span key={i} className="pm-flow-cell">
                  {i > 0 && row.arrows !== false && <span className="pm-flow-arrow" aria-hidden="true">→</span>}
                  <span className={`pm-box ${it.hot ? 'hot' : ''}`}>
                    <b>{it.t}</b>
                    {it.s && <small>{it.s}</small>}
                  </span>
                </span>
              ))}
            </div>
          ))}
        </div>
      )}
      {s.cols && (
        <div className="pm-cols">
          {s.cols.map((c, i) => (
            <div key={i} className={`pm-col ${c.tone ?? ''}`}>
              <b className="pm-col-title">{c.title}</b>
              <ul>
                {c.items.map((x, j) => (
                  <li key={j}>{x}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {s.table && (
        <table className="pm-table">
          <thead>
            <tr>
              {s.table[0].map((h, i) => (
                <th key={i}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {s.table.slice(1).map((row, r) => (
              <tr key={r} className={s.hotRows?.includes(r + 1) ? 'hot' : undefined}>
                {row.map((c, i) => (
                  <td key={i}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

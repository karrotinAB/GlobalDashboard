// 위쪽 탭에 마우스를 올리면 그 페이지 안의 세부 메뉴 (주문 리스트 · 관리부 패킹 …) — 누르면 그 탭으로 바로
//   탭 줄이 옆으로 밀리는 칸(overflow)이라 메뉴는 body 에 화면 기준(fixed)으로 띄움 · 터치 기기는 안 씀
//   한 번에 하나만: 다른 탭에 올리면 앞 메뉴는 바로 닫힘 (겹치지 않게)
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type Item = { label: string; ls: Record<string, string> };
export const TAB_SUBS: Record<string, Item[]> = {
  orders: [
    { label: '📋 주문 리스트', ls: { 'gd:ordersTab': 'list' } },
    { label: '📦 관리부 패킹', ls: { 'gd:ordersTab': 'pack' } },
    { label: '🏪 오픈주문관리', ls: { 'gd:ordersTab': 'open' } },
  ],
  shipping: [
    { label: '📊 패킹스케줄', ls: { 'gd:shipView': 'sched' } },
    { label: '📋 목록', ls: { 'gd:shipView': 'list' } },
    { label: '📅 달력', ls: { 'gd:shipView': 'cal' } },
  ],
  claims: [
    { label: '🔗 연결하기', ls: { 'gd:claimTab': 'link' } },
    { label: '✍️ Claim Note', ls: { 'gd:claimTab': 'write' } },
  ],
  tship: [
    { label: '🔗 주문 묶기', ls: { 'gd:tshipTab': 'bundle' } },
    { label: '📋 목록', ls: { 'gd:tshipTab': 'ship', 'gd:shipView:trade': 'list' } },
    { label: '📅 달력', ls: { 'gd:tshipTab': 'ship', 'gd:shipView:trade': 'cal' } },
    { label: '📦 관리부 패킹', ls: { 'gd:tshipTab': 'pack' } },
    { label: '📊 패킹스케줄', ls: { 'gd:tshipTab': 'sched' } },
  ],
};

const read = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const noHover = () => typeof window !== 'undefined' && window.matchMedia?.('(hover: none)').matches;
const OPEN_EV = 'gd-tabsub-open'; // 어느 탭 메뉴가 열렸는지 (다른 탭 메뉴는 닫음)

/** 탭 하나 + 마우스를 올리면 세부 메뉴 */
export function TabWithSub({ page, active, children }: { page: string; active: boolean; children: (on: { onMouseEnter: (e: MouseEvent<HTMLElement>) => void; onMouseLeave: () => void }) => ReactNode }) {
  const items = TAB_SUBS[page];
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const timer = useRef(0);
  const keep = () => window.clearTimeout(timer.current);
  const close = () => {
    keep();
    timer.current = window.setTimeout(() => setPos(null), 160);
  };
  useEffect(() => {
    const on = (e: Event) => {
      if ((e as CustomEvent<string>).detail === page) return;
      window.clearTimeout(timer.current);
      setPos(null);
    };
    window.addEventListener(OPEN_EV, on);
    return () => window.removeEventListener(OPEN_EV, on);
  }, [page]);
  const open = (e: MouseEvent<HTMLElement>) => {
    window.dispatchEvent(new CustomEvent(OPEN_EV, { detail: page })); // 세부 메뉴 없는 탭에 올려도 다른 메뉴는 닫힘
    if (!items || noHover()) return;
    keep();
    const r = e.currentTarget.getBoundingClientRect();
    setPos({ left: r.left, top: r.bottom + 4 });
  };
  const pick = (it: Item) => {
    for (const [k, v] of Object.entries(it.ls)) {
      try {
        localStorage.setItem(k, v);
      } catch {
        /* 무시 */
      }
      window.dispatchEvent(new CustomEvent('gd-ls', { detail: { key: k, value: v } }));
    }
    setPos(null);
    if (!active) window.location.hash = `/${page}`;
  };
  const isOn = (it: Item) => active && Object.entries(it.ls).every(([k, v]) => (read(k) ?? items![0].ls[k] ?? '') === v);
  return (
    <>
      {children({ onMouseEnter: open, onMouseLeave: close })}
      {pos &&
        items &&
        createPortal(
          <div className="tab-sub" style={{ left: pos.left, top: pos.top }} onMouseEnter={keep} onMouseLeave={close} role="menu">
            {items.map((it) => (
              <button key={it.label} role="menuitem" className={isOn(it) ? 'on' : ''} onClick={() => pick(it)}>
                {it.label}
              </button>
            ))}
          </div>,
          document.body, // 탭 줄(backdrop-filter · overflow) 안이면 잘려서 body 에
        )}
    </>
  );
}

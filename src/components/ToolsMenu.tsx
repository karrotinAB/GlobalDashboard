// 위쪽 '도구함' 버튼: 누르면 드롭다운 (번역 · 출장신청서 · 계약서 …)
import { useEffect, useRef, useState } from 'react';
import { useAccess } from './AuthGate';

/** 도구 목록 (준비 중인 건 ready: false) — 휴대폰 메뉴에서도 씀 */
//  color: 아이콘 뒤 둥근 바탕색 (도구끼리 한눈에 구분되게) · leadOnly: 팀장님 (+ 관리자) 만
export const TOOLS: { key: string; label: string; icon: string; color: string; href?: string; ready: boolean; adminOnly?: boolean; hidden?: boolean; leadOnly?: boolean }[] = [
  { key: 'translate', label: '제품번역', icon: '🔤', color: '#dbeafe', href: '#/translate', ready: true, leadOnly: true },
  { key: 'trip', label: '출장신청서', icon: '🧳', color: '#fde7cf', href: '#/trip', ready: true },
  { key: 'contract', label: '계약서', icon: '✍️', color: '#ede4fb', href: '#/contract', ready: true },
  { key: 'coop', label: '업무협조전', icon: '🤝', color: '#fdf3c4', href: '#/coop', ready: true },
  { key: 'manual', label: '매뉴얼', icon: '📕', color: '#fde0e0', href: '#/manual', ready: true },
  { key: 'marketing', label: '마케팅', icon: '📣', color: '#efe4fb', href: '#/marketing', ready: true, hidden: true }, // 지금은 관리자만 (lib/marketing MKT_OPEN)
];
/** 관리자 (IT 검토용 계정 빼고 · 로컬 포함) — 준비 중 도구에 들어갈 수 있음 */
// 지금 보는 화면 기준 ('👤 일반 유저' 로 보는 중이면 일반 유저처럼 — 관리자 도구가 안 보임)
export const isToolAdmin = (a: { role: string | null; realRole?: string | null; auditor?: boolean }) => (a.role === 'admin' && !a.auditor) || a.role === null;
/** 이 사람에게 이 도구가 보이나 (숨김 · 팀장님 전용) */
export const toolShown = (t: (typeof TOOLS)[number], a: { role: string | null; realRole?: string | null; auditor?: boolean }) =>
  (!t.hidden || isToolAdmin(a)) && (!t.leadOnly || a.role === 'lead' || isToolAdmin(a));

export default function ToolsMenu({ page }: { page: string }) {
  const acc = useAccess();
  const admin = isToolAdmin(acc);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  const active = TOOLS.some((t) => t.key === page);
  return (
    <div className="profile tools" ref={box}>
      <button className={`top-btn ${active || open ? 'active' : ''}`} onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}>
        🧰 도구함 <span className="tools-caret">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div className="profile-menu tools-menu" role="menu">
          {TOOLS.filter((t) => toolShown(t, acc)).map((t, i) =>
            t.ready || (t.adminOnly && admin) ? (
              <a key={t.key} href={t.href} role="menuitem" className={`${page === t.key ? 'on' : ''} ${t.ready ? '' : 'tools-gray'}`} onClick={() => setOpen(false)} title={t.ready ? undefined : '준비 중 · 관리자만 들어갈 수 있어요'}>
                <span className="tools-n">{i + 1}.</span>
                <span className="tools-ic" style={{ background: t.color }} aria-hidden="true">{t.icon}</span> {t.label}
                {!t.ready && <span className="tag gray small">관리자만</span>}
              </a>
            ) : (
              <span key={t.key} className="tools-soon" role="menuitem" aria-disabled="true" title="준비 중이에요">
                <span className="tools-n">{i + 1}.</span>
                <span className="tools-ic" style={{ background: t.color }} aria-hidden="true">{t.icon}</span> {t.label}
                <span className="tag gray small">준비 중</span>
              </span>
            ),
          )}
        </div>
      )}
    </div>
  );
}

/** 🔔 왼쪽 아래 알림: 누르면 아직 확인 안 한 최근 알림 (🧾 인보이스 완료 · 📑 보고방 · 🎨 텔레스트레이션 내 차례) */
import { useEffect, useState } from 'react';
import { useAccess } from './AuthGate';
import { isPlazaPerson, usePeople } from './AddressBook';
import { isLastTurn, myTurn, useMyTeleTurns } from '../lib/tele';
import { isPersonal } from '../lib/team';
import { markSeen as markReportSeen, useReportAlertList, type CheckRole } from '../lib/reports';
import { alertTime, canSeeInvoiceAlerts, INVOICE_ALERT_ALL, isSeen, markSeen, sendInvoiceAlert, useInvoiceAlerts } from '../lib/invoiceAlerts';

/** 보고방 알림을 볼 곳: 조 보고방 · 무역사무 보고방 (App 의 보고방 빨간 점과 같은 값) */
export type ReportSrc = { team: string | null; on: boolean; leaderRole?: CheckRole | null; page: 'reports' | 'treports' };

export default function InvoiceAlertBell({ reportSrc = [] }: { reportSrc?: ReportSrc[] }) {
  const access = useAccess();
  const invOn = canSeeInvoiceAlerts(access) && !isPersonal(access.viewTeam);
  const rows = useInvoiceAlerts(access.viewTeam, invOn);
  const [s0, s1] = [reportSrc[0], reportSrc[1]];
  const rep0 = useReportAlertList(s0?.team ?? null, !!s0?.on, access.email || undefined, s0?.leaderRole);
  const rep1 = useReportAlertList(s1?.team ?? null, !!s1?.on, access.email || undefined, s1?.leaderRole);
  const reps = [...rep0.map((x) => ({ ...x, page: s0!.page })), ...rep1.map((x) => ({ ...x, page: s1!.page }))].filter((x, i, a) => a.findIndex((y) => y.r.id === x.r.id) === i);
  // 🎨 텔레스트레이션: 누가 나에게 넘긴 게임 (내 차례) — PM · 무역사무 · 팀장님 · 이사님만 (IT 검토용은 빼고)
  const teleOn = !access.auditor && isPlazaPerson({ role: access.role ?? undefined });
  const myGames = useMyTeleTurns(access.email || undefined, teleOn);
  const teleAll = myGames.filter((g) => myTurn(g, access.email));
  // 초대: 남이 만든 게임에 내가 끼었는데 아직 내 차례가 아닌 것 (게임마다 한 번)
  const invAll = myGames.filter((g) => g.creator !== access.email && !myTurn(g, access.email) && g.chain.indexOf(access.email) > g.turn);
  const [teleHide, setTeleHide] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('gd:teleSeen') || '[]');
    } catch {
      return [];
    }
  });
  const teleKey = (g: { id: string; turn: number }) => `${g.id}:${g.turn}`;
  const teles = teleAll.filter((g) => !teleHide.includes(teleKey(g)));
  const invites = invAll.filter((g) => !teleHide.includes(`inv:${g.id}`));
  const hideTele = (keys: string[]) => {
    const next = [...teleHide, ...keys].slice(-200);
    setTeleHide(next);
    try {
      localStorage.setItem('gd:teleSeen', JSON.stringify(next));
    } catch {
      /* 저장 못 해도 이번 화면에서는 숨김 */
    }
  };
  const openTele = (g: { id: string; turn: number }) => {
    setOpen(false);
    hideTele([teleKey(g)]);
    window.location.hash = `/plaza?tele=${encodeURIComponent(g.id)}`;
  };
  const on = invOn || !!s0?.on || !!s1?.on || teleOn;
  const { roles, contacts } = usePeople(on);
  // 누른 사람: 이메일이면 이름으로 (예전 알림은 이메일 앞부분)
  const who = (by: string) => {
    const e = by.toLowerCase();
    const full = e.includes('@') ? e : roles?.find((r) => r.email.split('@')[0] === e)?.email ?? '';
    return (full && (contacts[full]?.name || roles?.find((r) => r.email === full)?.name)) || (e === access.email ? access.accountName : '') || by.split('@')[0];
  };
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!on) return null;
  const unread = rows.filter((a) => !isSeen(a.id));
  const total = unread.length + reps.length + teles.length + invites.length;
  const openReport = (x: (typeof reps)[number]) => {
    setOpen(false);
    markReportSeen(x.r); // 열어 보면 확인한 걸로 (보고방 빨간 점도 꺼짐)
    window.location.hash = `/${x.page}?r=${encodeURIComponent(x.r.id)}`;
  };
  const test = async () => {
    setSending(true);
    const ok = await sendInvoiceAlert({ team: access.viewTeam, name: '시험 묶음', invoiceNo: 'TEST.001', orders: [{ id: 'test', name: '시험 주문' }], by: access.email || '관리자', test: true });
    setSending(false);
    setMsg(ok ? '' : '못 보냈어요 — deploy.bat 를 돌린 뒤 다시 해 주세요');
  };
  return (
    <>
      <button className={`nbell-btn ${open ? 'on' : ''}`} onClick={() => setOpen(!open)} title="알림" aria-label={`알림 ${total}개`}>
        🔔
        {total > 0 && <span className="nbell-n">{total > 9 ? '9+' : total}</span>}
      </button>
      {open && (
        <>
          <div className="mcal-bg" onClick={() => setOpen(false)} />
          <div className="nbell-pop" role="dialog" aria-label="알림">
            <div className="nbell-head">
              <b>🔔 알림</b>
              {total > 1 && (
                <button className="link small" onClick={() => (markSeen(unread.map((a) => a.id)), reps.forEach((x) => markReportSeen(x.r)), hideTele([...teles.map(teleKey), ...invites.map((g) => `inv:${g.id}`)]))}>
                  모두 확인
                </button>
              )}
            </div>
            {total === 0 ? (
              <p className="muted small nbell-empty">확인 안 한 알림이 없어요</p>
            ) : (
              <ul className="nbell-list">
                {invites.map((g) => (
                  <li key={`i-${g.id}`}>
                    <span className="nbell-ic">💌</span>
                    <button className="nbell-t nbell-open" onClick={() => (setOpen(false), hideTele([`inv:${g.id}`]), (window.location.hash = '/plaza?board=game'))} title="광장 › 게임에서 보기">
                      <span className="nbell-kind">텔레스트레이션 · 초대</span>
                      <b className="nbell-name">게임에 초대됐어요</b>
                      <span className="nbell-no">
                        {who(g.creator)}님의 게임 · 내 차례는 {g.chain.indexOf(access.email) + 1}번째 ({g.chain.length}명)
                      </span>
                    </button>
                    <span className="nbell-side">
                      <button className="small" onClick={() => hideTele([`inv:${g.id}`])}>
                        확인
                      </button>
                      <span className="muted small nbell-sub">{g.createdAt ? alertTime(Date.parse(g.createdAt)) : ''}</span>
                    </span>
                  </li>
                ))}
                {teles.map((g) => (
                  <li key={`t-${g.id}`}>
                    <span className="nbell-ic">🎨</span>
                    <button className="nbell-t nbell-open" onClick={() => openTele(g)} title="광장 › 게임 › 텔레스트레이션에서 열기">
                      <span className="nbell-kind">텔레스트레이션 · 내 차례</span>
                      <b className="nbell-name">{isLastTurn(g) ? '그림 보고 단어 맞히기' : '그림 이어 그리기'}</b>
                      <span className="nbell-no">{who(g.chain[g.turn - 1] ?? g.creator)}님이 넘겼어요</span>
                    </button>
                    <span className="nbell-side">
                      <button className="small" onClick={() => hideTele([teleKey(g)])}>
                        확인
                      </button>
                      <span className="muted small nbell-sub">{g.updatedAt || g.createdAt ? alertTime(Date.parse(g.updatedAt || g.createdAt)) : ''}</span>
                    </span>
                  </li>
                ))}
                {reps.map((x) => (
                  <li key={`r-${x.r.id}`}>
                    <span className="nbell-ic">📑</span>
                    <button className="nbell-t nbell-open" onClick={() => openReport(x)} title="보고방에서 열기">
                      <span className="nbell-kind">보고방 · {x.what}</span>
                      <b className="nbell-name">{x.r.title || '(제목 없음)'}</b>
                      <span className="nbell-no">{who(x.r.authorEmail || x.r.authorName || '')}</span>
                    </button>
                    <span className="nbell-side">
                      <button className="small" onClick={() => markReportSeen(x.r)}>
                        확인
                      </button>
                      <span className="muted small nbell-sub">{x.at ? alertTime(Date.parse(x.at)) : ''}</span>
                    </span>
                  </li>
                ))}
                {unread.map((a) => (
                  <li key={a.id}>
                    <span className="nbell-ic">🧾</span>
                    <span className="nbell-t">
                      <span className="nbell-kind">
                        인보이스 완료{a.test && <span className="inv-alert-test">시험</span>}
                      </span>
                      <b className="nbell-name">{a.name}</b>
                      {(a.invoiceNo || a.orders.length > 1) && (
                        <span className="nbell-no">
                          {a.invoiceNo && <span className="mono">{a.invoiceNo}</span>}
                          {a.invoiceNo && a.orders.length > 1 && ' · '}
                          {a.orders.length > 1 && `주문 ${a.orders.length}개`}
                        </span>
                      )}
                    </span>
                    <span className="nbell-side">
                      <button className="small" onClick={() => markSeen([a.id])}>
                        확인
                      </button>
                      <span className="muted small nbell-sub">
                        {who(a.by)} · {alertTime(a.at)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {!INVOICE_ALERT_ALL && (
              <div className="muted small nbell-lab">
                🧪 실험 중 · 지금은 관리자만 보여요.{' '}
                <button className="link small" disabled={sending} onClick={test}>
                  {sending ? '보내는 중…' : `${access.viewLabel}로 시험 알림`}
                </button>
                {msg && <div className="danger-text">{msg}</div>}
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}

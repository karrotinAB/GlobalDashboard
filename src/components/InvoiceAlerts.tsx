/** 🔔 왼쪽 아래 알림: 누르면 아직 확인 안 한 최근 알림 (🧾 인보이스 완료 · 📑 보고방 · 🎨 텔레스트레이션 내 차례) */
import { useEffect, useState } from 'react';
import { useAccess } from './AuthGate';
import { isPlazaPerson, usePeople } from './AddressBook';
import { myTurn, useMyTeleTurns } from '../lib/tele';
import { isPersonal, TEAMS } from '../lib/team';
import { orderAlertAmt, readOrderSeen, useOrderAlerts, writeOrderSeen } from '../lib/orderAlerts';
import { cmpSeenKey, readCmpSeen, useCmpHandedToMe, writeCmpSeen } from '../lib/compliance';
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
  // 📦 ERP 새 주문: 조원 · 관리자 = 보고 있는 조 · 무역사무 = 모든 조
  const ordTeams = access.auditor ? [] : access.role === 'trade' ? [...TEAMS] : (TEAMS as readonly string[]).includes(access.viewTeam) && (access.role === 'member' || access.role === 'admin' || access.role === null) ? [access.viewTeam] : [];
  const ordAll = useOrderAlerts(ordTeams, ordTeams.length > 0);
  const [ordSeen, setOrdSeen] = useState<string[]>(readOrderSeen);
  const ords = ordAll.filter((a) => !ordSeen.includes(a.id));
  const seeOrd = (ids: string[]) => {
    const next = [...ordSeen, ...ids];
    setOrdSeen(next);
    writeOrderSeen(next);
  };
  // 🔎 Compliance: 나에게 넘어온 제품
  const cmpOn = !access.auditor && !!access.email && access.role !== 'office';
  const cmpAll = useCmpHandedToMe(access.email, cmpOn);
  const [cmpSeen, setCmpSeen] = useState<string[]>(readCmpSeen);
  const cmps = cmpAll.filter((r) => !cmpSeen.includes(cmpSeenKey(r)));
  const seeCmp = (keys: string[]) => {
    const next = [...cmpSeen, ...keys];
    setCmpSeen(next);
    writeCmpSeen(next);
  };
  const on = cmpOn || invOn || !!s0?.on || !!s1?.on || teleOn || ordTeams.length > 0;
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
  // 광장 게임 알림은 한 줄로 합침 (초대 · 내 차례)
  const gameN = teles.length + invites.length;
  const gameKeys = [...teles.map(teleKey), ...invites.map((g) => `inv:${g.id}`)];
  const gameAt = [...teles, ...invites].map((g) => g.updatedAt || g.createdAt || '').sort().pop();
  const total = unread.length + reps.length + (gameN ? 1 : 0) + ords.length + cmps.length;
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
                <button className="link small" onClick={() => (markSeen(unread.map((a) => a.id)), reps.forEach((x) => markReportSeen(x.r)), hideTele(gameKeys), seeOrd(ords.map((a) => a.id)), seeCmp(cmps.map(cmpSeenKey)))}>
                  모두 확인
                </button>
              )}
            </div>
            {total === 0 ? (
              <p className="muted small nbell-empty">확인 안 한 알림이 없어요</p>
            ) : (
              <ul className="nbell-list">
                {gameN > 0 && (
                  <li key="tele">
                    <span className="nbell-ic">🎨</span>
                    <button
                      className="nbell-t nbell-open"
                      onClick={() => {
                        // 내 차례 게임이 딱 하나면 바로 그 게임 · 아니면 광장 › 게임
                        if (teles.length === 1 && !invites.length) return openTele(teles[0]);
                        setOpen(false);
                        hideTele(gameKeys);
                        window.location.hash = '/plaza?board=game';
                      }}
                      title="광장 › 게임에서 보기"
                    >
                      <span className="nbell-kind">광장 · 텔레스트레이션</span>
                      <b className="nbell-name">
                        게임에 초대됐습니다 {gameN > 1 && <span className="nbell-cnt">{gameN}</span>}
                      </b>
                      <span className="nbell-no">{[teles.length && `내 차례 ${teles.length}개`, invites.length && `기다리는 게임 ${invites.length}개`].filter(Boolean).join(' · ')}</span>
                    </button>
                    <span className="nbell-side">
                      <button className="small" onClick={() => hideTele(gameKeys)}>
                        확인
                      </button>
                      {gameAt && <span className="muted small nbell-sub">{alertTime(Date.parse(gameAt))}</span>}
                    </span>
                  </li>
                )}
                {cmps.map((r) => (
                  <li key={`c-${r.id}`}>
                    <span className="nbell-ic">🔎</span>
                    <button
                      className="nbell-t nbell-open"
                      title="Compliance 에서 보기 (새 탭)"
                      onClick={() => {
                        setOpen(false);
                        seeCmp([cmpSeenKey(r)]);
                        window.open('#/compliance', '_blank');
                      }}
                    >
                      <span className="nbell-kind">Compliance 넘겨받음</span>
                      <b className="nbell-name">제품 {r.id.split('_').slice(1).join('_') || r.id}</b>
                      <span className="nbell-no">{[r.handedBy && `${r.handedBy.split('@')[0]} 님이 넘김`, r.handNote].filter(Boolean).join(' · ')}</span>
                    </button>
                    <span className="nbell-side">
                      <button className="small" onClick={() => seeCmp([cmpSeenKey(r)])}>
                        확인
                      </button>
                      {r.handAt && <span className="muted small nbell-sub">{alertTime(Date.parse(r.handAt))}</span>}
                    </span>
                  </li>
                ))}
                {ords.map((a) => (
                  <li key={`o-${a.id}`}>
                    <span className="nbell-ic">📦</span>
                    <button
                      className="nbell-t nbell-open"
                      title="주문 관리에서 보기"
                      onClick={() => {
                        setOpen(false);
                        seeOrd([a.id]);
                        window.location.hash = '/orders';
                      }}
                    >
                      <span className="nbell-kind">{a.team}조 새 주문</span>
                      <b className="nbell-name">{a.co || '업체'}</b>
                      <span className="nbell-no">{[a.store && `매장 ${a.store}`, a.orderDate && `${Number(a.orderDate.slice(5, 7))}/${Number(a.orderDate.slice(8, 10))} 주문`, orderAlertAmt(a)].filter(Boolean).join(' · ')}</span>
                    </button>
                    <span className="nbell-side">
                      <button className="small" onClick={() => seeOrd([a.id])}>
                        확인
                      </button>
                      <span className="muted small nbell-sub">{alertTime(a.at)}</span>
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

/** 🔔 왼쪽 아래 알림: 누르면 아직 확인 안 한 최근 알림 (지금은 🧾 인보이스 완료 · 실험 · 관리자만) */
import { useEffect, useState } from 'react';
import { useAccess } from './AuthGate';
import { isPersonal } from '../lib/team';
import { alertTime, canSeeInvoiceAlerts, INVOICE_ALERT_ALL, isSeen, markSeen, sendInvoiceAlert, useInvoiceAlerts } from '../lib/invoiceAlerts';

export default function InvoiceAlertBell() {
  const access = useAccess();
  const on = canSeeInvoiceAlerts(access) && !isPersonal(access.viewTeam);
  const rows = useInvoiceAlerts(access.viewTeam, on);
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
  const test = async () => {
    setSending(true);
    const ok = await sendInvoiceAlert({ team: access.viewTeam, name: '시험 묶음', invoiceNo: 'TEST.001', orders: [{ id: 'test', name: '시험 주문' }], by: access.accountName || access.email.split('@')[0] || '관리자', test: true });
    setSending(false);
    setMsg(ok ? '' : '못 보냈어요 — deploy.bat 를 돌린 뒤 다시 해 주세요');
  };
  return (
    <>
      <button className={`nbell-btn ${open ? 'on' : ''}`} onClick={() => setOpen(!open)} title="알림" aria-label={`알림 ${unread.length}개`}>
        🔔
        {unread.length > 0 && <span className="nbell-n">{unread.length > 9 ? '9+' : unread.length}</span>}
      </button>
      {open && (
        <>
          <div className="mcal-bg" onClick={() => setOpen(false)} />
          <div className="nbell-pop" role="dialog" aria-label="알림">
            <div className="nbell-head">
              <b>🔔 알림</b>
              {unread.length > 1 && (
                <button className="link small" onClick={() => markSeen(unread.map((a) => a.id))}>
                  모두 확인
                </button>
              )}
            </div>
            {unread.length === 0 ? (
              <p className="muted small nbell-empty">확인 안 한 알림이 없어요</p>
            ) : (
              <ul className="nbell-list">
                {unread.map((a) => (
                  <li key={a.id}>
                    <span className="nbell-ic">🧾</span>
                    <span className="nbell-t">
                      {a.test && <span className="inv-alert-test">시험</span>}
                      <b>{a.name}</b> 인보이스 완료
                      {a.invoiceNo && (
                        <>
                          {' '}
                          · <span className="mono">{a.invoiceNo}</span>
                        </>
                      )}
                      <span className="muted small nbell-sub">
                        {a.by} · {alertTime(a.at)}
                        {a.orders.length > 1 && ` · 주문 ${a.orders.length}개`}
                      </span>
                    </span>
                    <button className="small" onClick={() => markSeen([a.id])}>
                      확인
                    </button>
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

/** 🧾 인보이스 완료 알림: 홈 맨 위 줄 + 어디서든 팝업 (실험 · 관리자만) */
import { useEffect, useState } from 'react';
import { useAccess } from './AuthGate';
import { Modal } from './ui';
import { isPersonal } from '../lib/team';
import { alertTime, canSeeInvoiceAlerts, INVOICE_ALERT_ALL, isPopped, isSeen, markPopped, markSeen, sendInvoiceAlert, useInvoiceAlerts, type InvoiceAlert } from '../lib/invoiceAlerts';

const line = (a: InvoiceAlert) => (
  <>
    {a.test && <span className="inv-alert-test">시험</span>}
    <b>{a.name}</b> 인보이스 완료{a.invoiceNo ? <> · <span className="mono">{a.invoiceNo}</span></> : null}
    {a.orders.length > 1 && <span className="muted"> · 주문 {a.orders.length}개</span>}
  </>
);

function useMine() {
  const access = useAccess();
  const on = canSeeInvoiceAlerts(access) && !isPersonal(access.viewTeam);
  return { access, on, rows: useInvoiceAlerts(access.viewTeam, on) };
}

/** 홈 'N조 Dashboard' 위 */
export function InvoiceAlertBar() {
  const { access, on, rows } = useMine();
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState('');
  if (!on) return null;
  const open = rows.filter((a) => !isSeen(a.id));
  const test = async () => {
    setSending(true);
    const ok = await sendInvoiceAlert({ team: access.viewTeam, name: '시험 묶음', invoiceNo: 'TEST.001', orders: [{ id: 'test', name: '시험 주문' }], by: access.accountName || access.email || '관리자', test: true });
    setSending(false);
    setMsg(ok ? '' : '못 보냈어요 — deploy.bat 를 돌린 뒤 다시 해 주세요');
  };
  return (
    <div className="inv-alert-wrap">
      {open.map((a) => (
        <div key={a.id} className="inv-alert">
          <span className="inv-alert-ic">🧾</span>
          <span className="inv-alert-t">
            {line(a)}
            <span className="muted small"> · {a.by} · {alertTime(a.at)}</span>
          </span>
          <button className="small" onClick={() => markSeen([a.id])}>확인</button>
        </div>
      ))}
      {open.length > 1 && (
        <button className="link small" onClick={() => markSeen(open.map((a) => a.id))}>
          모두 확인
        </button>
      )}
      {!INVOICE_ALERT_ALL && (
        <div className="inv-alert-lab muted small">
          🧪 인보이스 완료 알림 실험 중 — 지금은 관리자만 보여요.{' '}
          <button className="link small" disabled={sending} onClick={test}>
            {sending ? '보내는 중…' : `${access.viewLabel}로 시험 알림 보내기`}
          </button>
          {msg && <span className="danger-text"> {msg}</span>}
        </div>
      )}
    </div>
  );
}

/** 어느 화면에서든: 새 알림 팝업 (한 번만) */
export function InvoiceAlertPopup() {
  const { on, rows } = useMine();
  const [show, setShow] = useState<InvoiceAlert[]>([]);
  useEffect(() => {
    if (!on) return;
    const fresh = rows.filter((a) => !isPopped(a.id) && !isSeen(a.id) && Date.now() - a.at < 86400000);
    if (fresh.length) {
      markPopped(fresh.map((a) => a.id));
      setShow((s) => [...fresh.filter((f) => !s.some((x) => x.id === f.id)), ...s]);
    }
  }, [rows, on]);
  if (!show.length) return null;
  const close = () => setShow([]);
  return (
    <Modal title="🧾 인보이스 완료 알림" onClose={close}>
      <p className="muted small" style={{ marginTop: 0 }}>무역사무에서 인보이스를 완료했어요.</p>
      <ul className="inv-alert-list">
        {show.map((a) => (
          <li key={a.id}>
            {line(a)}
            <div className="muted small">
              {a.by} · {alertTime(a.at)}
              {a.orders.length > 1 && ` · ${a.orders.map((o) => o.name).join(', ')}`}
            </div>
          </li>
        ))}
      </ul>
      <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
        <button onClick={close}>나중에 (홈에 남겨 두기)</button>
        <button
          className="primary"
          onClick={() => {
            markSeen(show.map((a) => a.id));
            close();
          }}
        >
          확인했어요
        </button>
      </div>
    </Modal>
  );
}

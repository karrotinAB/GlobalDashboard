// 업체 공유가 끝나기 3일 전부터 (원래 조 · 받은 조 둘 다): "곧 끊겨요 — 끝나면 받은 조 담당자가 풀리고 비고에 남아요. 연장할까요?"
//   하루에 한 번만 (이 컴퓨터에 '오늘은 그만' 기억) · 연장하면 끝 날만 바뀜
import { useState } from 'react';
import { useAccess } from './AuthGate';
import { Modal } from './ui';
import { acceptShare, daysLeft, deleteShare, extendShare, isActive, isPending, todayStr, useCompanyShares } from '../lib/companyShares';
import { TEAMS, teamLabel } from '../lib/team';

const KEY = 'gd:shareAsked';
const addDays = (s: string, n: number) => {
  const d = new Date(`${s}T00:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dot = (s: string) => s.replace(/-/g, '.');

export default function ShareExpiryPrompt() {
  const access = useAccess();
  const all = useCompanyShares();
  const me = access.viewTeam;
  const today = todayStr();
  const [asked, setAsked] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? '{}');
    } catch {
      return {};
    }
  });
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  if (access.auditor || access.role === 'trade' || !(TEAMS as readonly string[]).includes(me)) return null;
  // 먼저: 다른 조가 우리 조에 공유하겠다고 한 것 (승인 대기) — 승인해야 시작
  const asks = all.filter((x) => x.toTeam === me && isPending(x) && asked[`ask:${x.id}`] !== today);
  const soon = all.filter((s) => (s.fromTeam === me || s.toTeam === me) && isActive(s) && daysLeft(s) <= 3 && asked[s.id] !== today);
  const ask = asks[0];
  if (ask) {
    const later2 = () => {
      const next = { ...asked, [`ask:${ask.id}`]: today };
      setAsked(next);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* 무시 */
      }
    };
    const run = async (f: () => Promise<void>) => {
      setBusy(true);
      try {
        await f();
      } catch (e) {
        alert(`처리하지 못했어요: ${(e as Error).message}\n(서버 규칙을 새로 올렸는지 확인해 주세요 — deploy.bat)`);
      } finally {
        setBusy(false);
      }
    };
    return (
      <Modal title="🔗 업체 공유 요청" onClose={later2}>
        <div className="sx">
          <p>
            <b>{teamLabel(ask.fromTeam)}</b>에서 <b>{ask.companyName ?? '업체'}</b>를 우리 조와 공유하려고 해요 ({dot(ask.from)} ~ {dot(ask.to)}).
          </p>
          <p className="muted small">승인하면 그 기간 동안 우리 조 주간 할일 · 주문 관리 · 클레임 · 출고 관리 · 오픈주문관리에 이 업체가 같이 보이고 같이 고칠 수 있어요.</p>
          <div className="sx-btns">
            <button className="primary" disabled={busy} onClick={() => void run(() => acceptShare(ask.id, access.accountName || access.email || undefined))}>
              ✓ 승인
            </button>
            <button disabled={busy} onClick={() => confirm('이 공유를 거절할까요?') && void run(() => deleteShare(ask.id))}>
              거절
            </button>
          </div>
          <div className="sx-foot">
            <button className="link small" onClick={later2}>
              나중에 (설정 › 🔗 업체 공유에서도 할 수 있어요)
            </button>
            {asks.length > 1 && <span className="muted small">공유 요청 {asks.length - 1}개 더 있어요</span>}
          </div>
        </div>
      </Modal>
    );
  }
  const s = soon[0];
  if (!s) return null;
  const later = () => {
    const next = { ...asked, [s.id]: today };
    setAsked(next);
    setPick('');
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* 무시 */
    }
  };
  const extend = async (to: string) => {
    setBusy(true);
    try {
      await extendShare(s.id, to);
      later();
    } catch (e) {
      alert(`연장하지 못했어요: ${(e as Error).message}\n(서버 규칙을 새로 올렸는지 확인해 주세요 — deploy.bat)`);
    } finally {
      setBusy(false);
    }
  };
  const left = daysLeft(s);
  const other = s.fromTeam === me ? `${teamLabel(s.toTeam)}에 공유한` : `${teamLabel(s.fromTeam)}에서 공유받은`;
  return (
    <Modal title="🔗 업체 공유가 곧 끝나요" onClose={later}>
      <div className="sx">
        <p>
          {other} <b>{s.companyName ?? '업체'}</b> 공유가 <b>{dot(s.to)}</b>
          {left === 0 ? ' 오늘' : ` (${left}일 남음)`} 끝나요.
        </p>
        <p className="muted small">
          끝나면 {teamLabel(s.toTeam)} 화면에서 이 업체가 사라지고, {teamLabel(s.toTeam)} 사람이 담당자로 들어간 할일은 <b>담당자에서 빠져요</b>. 할일은 그대로 남고 비고에 "담당: 이름({s.toTeam}조)" 로 누가 맡았었는지 적혀요.
        </p>
        <p>연장할까요?</p>
        <div className="sx-btns">
          <button className="primary" disabled={busy} onClick={() => void extend(addDays(s.to, 7))}>
            1주 연장 (~{dot(addDays(s.to, 7))})
          </button>
          <button disabled={busy} onClick={() => void extend(addDays(s.to, 14))}>
            2주 연장
          </button>
          <label className="small">
            날짜 골라서 <input type="date" min={addDays(s.to, 1)} value={pick} onChange={(e) => setPick(e.target.value)} />
          </label>
          {pick && (
            <button disabled={busy} onClick={() => void extend(pick)}>
              ~{dot(pick)} 까지 연장
            </button>
          )}
        </div>
        <div className="sx-foot">
          <button className="link small" onClick={later}>
            연장 안 해요 · 오늘은 그만 묻기
          </button>
          {soon.length > 1 && <span className="muted small">곧 끝나는 공유 {soon.length - 1}개 더 있어요</span>}
        </div>
      </div>
    </Modal>
  );
}

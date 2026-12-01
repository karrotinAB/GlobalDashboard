// 설정 › 🔗 업체 공유: 우리 조 업체를 다른 조와 기간을 정해 공유 (그 기간 동안 그 조도 주간 할일 · 주문 관리 · 클레임 · 출고 관리에서 같이 보고 고침)
import { useState } from 'react';
import { useAccess } from './AuthGate';
import { useStore } from '../data/store';
import { TEAMS, teamLabel } from '../lib/team';
import { acceptShare, deleteShare, isActive, isPending, saveShare, todayStr, useCompanyShares, type CompanyShare } from '../lib/companyShares';
import type { Company } from '../types';

const dot = (s: string) => s.replace(/-/g, '.');
const stateOf = (s: CompanyShare) => (isPending(s) ? 'wait' : isActive(s) ? 'on' : s.accepted !== false && s.from > todayStr() ? 'soon' : 'end');
const STATE_LABEL = { wait: '승인 대기', on: '공유 중', soon: '예정', end: '끝남' } as const;

export default function CompanyShareSection() {
  const access = useAccess();
  const { data } = useStore();
  const all = useCompanyShares();
  const me = access.viewTeam;
  // 우리 조 업체만 (공유받은 업체 · 다른 조 표시 업체 빼고)
  const mine = (data.companies as (Company & { _src?: string })[]).filter((c) => !c._src && !c.team).sort((a, b) => a.order - b.order);
  const [cid, setCid] = useState('');
  const [to, setTo] = useState('');
  const [from, setFrom] = useState(todayStr());
  const [until, setUntil] = useState('');
  const [busy, setBusy] = useState(false);
  const canEdit = !access.auditor && (access.role === 'admin' || access.role === 'member' || access.role === null);
  const out = all.filter((s) => s.fromTeam === me).sort((a, b) => b.from.localeCompare(a.from));
  const inn = all.filter((s) => s.toTeam === me).sort((a, b) => b.from.localeCompare(a.from));
  const ok = cid && to && from && until && until >= from;
  const share = async () => {
    if (!ok || busy) return;
    const c = mine.find((x) => x.id === cid);
    setBusy(true);
    try {
      await saveShare({ fromTeam: me, toTeam: to, companyId: cid, companyName: c?.name, from, to: until, by: access.accountName || access.email || undefined, at: new Date().toISOString() });
      setCid('');
      setUntil('');
    } catch (e) {
      alert(`공유하지 못했어요: ${(e as Error).message}\n(서버 규칙을 새로 올렸는지 확인해 주세요 — deploy.bat)`);
    } finally {
      setBusy(false);
    }
  };
  const row = (s: CompanyShare, dir: 'out' | 'in') => {
    const st = stateOf(s);
    return (
      <li key={s.id} className={`cs-row ${st}`}>
        <b>{s.companyName ?? s.companyId}</b>
        <span>{dir === 'out' ? `→ ${teamLabel(s.toTeam)}` : `← ${teamLabel(s.fromTeam)}`}</span>
        <span className="muted">
          {dot(s.from)} ~ {dot(s.to)}
        </span>
        <span className={`cs-state ${st}`}>{STATE_LABEL[st]}</span>
        {dir === 'out' && canEdit && (
          <button className="link small danger-text" onClick={() => confirm(`${s.companyName ?? ''} 공유를 ${st === 'on' ? '지금 끝낼' : st === 'wait' ? '취소할' : '지울'}까요?`) && void deleteShare(s.id)}>
            {st === 'on' ? '공유 끝내기' : st === 'wait' ? '요청 취소' : '지우기'}
          </button>
        )}
        {dir === 'in' && st === 'wait' && canEdit && (
          <>
            <button className="primary small" onClick={() => void acceptShare(s.id, access.accountName || access.email || undefined).catch((e) => alert(`승인하지 못했어요: ${(e as Error).message}`))}>
              ✓ 승인
            </button>
            <button className="link small danger-text" onClick={() => confirm(`${s.companyName ?? ''} 공유를 거절할까요?`) && void deleteShare(s.id)}>
              거절
            </button>
          </>
        )}
      </li>
    );
  };
  return (
    <section className="card">
      <h2>🔗 업체 공유</h2>
      <p className="muted small">
        우리 조 업체를 다른 조와 기간을 정해 공유해요. 받는 조가 <b>승인</b>하면 시작돼요. 그 기간 동안 그 조 화면의 <b>주간 할일 · 주문 관리 · 클레임 · 출고 관리</b>에도 이 업체가 보이고 같이 고칠 수 있어요. 데이터는 우리 조에 그대로 있고, 기간이 끝나면 그 조 화면에서 사라져요.
      </p>
      {canEdit && (
        <div className="cs-form">
          <select value={cid} onChange={(e) => setCid(e.target.value)}>
            <option value="">업체 고르기</option>
            {mine.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">공유할 조</option>
            {TEAMS.filter((t) => t !== me).map((t) => (
              <option key={t} value={t}>
                {teamLabel(t)}
              </option>
            ))}
          </select>
          <label className="small">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /> ~ <input type="date" value={until} min={from} onChange={(e) => setUntil(e.target.value)} />
          </label>
          <button className="primary" disabled={!ok || busy} onClick={() => void share()}>
            {busy ? '공유하는 중…' : '🔗 공유하기'}
          </button>
        </div>
      )}
      <div className="cs-lists">
        <div>
          <b className="small">우리 조가 공유한 업체</b>
          {out.length ? <ul>{out.map((s) => row(s, 'out'))}</ul> : <p className="muted small">아직 없어요.</p>}
        </div>
        <div>
          <b className="small">우리 조가 공유받은 업체</b>
          {inn.length ? <ul>{inn.map((s) => row(s, 'in'))}</ul> : <p className="muted small">아직 없어요.</p>}
        </div>
      </div>
    </section>
  );
}

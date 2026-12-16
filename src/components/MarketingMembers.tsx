// 관리자 설정 › 사용자 · 권한 › 📣 마케팅 담당자 (여러 명) — 이 사람들에게 도구함 › 마케팅이 열림 (지금은 관리자만 보는 중)
import { useState } from 'react';
import { isPlazaPerson, usePeople } from './AddressBook';
import { MKT_OPEN, saveMktConfig, useMktConfig } from '../lib/marketing';

export default function MarketingMembers() {
  const { roles, contacts } = usePeople();
  const cfg = useMktConfig<{ emails?: string[] }>('members');
  const [msg, setMsg] = useState('');
  const picked = cfg?.emails ?? [];
  const people = (roles ?? [])
    .filter((r) => isPlazaPerson(r))
    .map((r) => ({ email: r.email, name: contacts[r.email]?.name || r.name || r.email.split('@')[0] }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const flip = async (email: string) => {
    const next = picked.includes(email) ? picked.filter((e) => e !== email) : [...picked, email];
    try {
      await saveMktConfig('members', { emails: next });
      setMsg('');
    } catch {
      setMsg('저장이 안 됐어요 — deploy.bat 를 돌린 뒤 다시 해 주세요');
    }
  };
  return (
    <section className="card">
      <h2>📣 마케팅 담당자</h2>
      <p className="muted small">
        고른 사람에게 위쪽 탭 줄에 📣 마케팅 탭이 생겨요. {MKT_OPEN ? '' : '지금은 확정 전이라 관리자만 보여요 — 담당자만 미리 골라 둘 수 있어요.'}
      </p>
      <div className="mkm-list">
        {people.map((p) => (
          <label key={p.email} className={`mkm-chip ${picked.includes(p.email) ? 'on' : ''}`}>
            <input type="checkbox" checked={picked.includes(p.email)} onChange={() => void flip(p.email)} />
            {p.name}
          </label>
        ))}
        {!people.length && <span className="muted small">불러오는 중…</span>}
      </div>
      {picked.length > 0 && <p className="small">담당자 {picked.length}명</p>}
      {msg && <p className="danger-text small">{msg}</p>}
    </section>
  );
}

// 관리자: 위쪽에서 1~3조 / 팀장님·이사님 대시보드를 골라 보기
import { usePeople } from './AddressBook';
import { isPersonal, IT_SPACE, setViewTeam, teamLabel, TEAMS } from '../lib/team';
import { ROLE_NAME, useAccess } from './AuthGate';

export default function TeamSwitch() {
  const { role, viewTeam, auditor } = useAccess();
  // 팀장님·이사님 개인 대시보드 목록 (관리자만 roles 를 읽을 수 있음) — 앱 전체가 같이 쓰는 구독
  const { roles } = usePeople(role === 'admin');
  const spaces = (roles ?? [])
    .filter((r) => (r.role === 'lead' || r.role === 'director') && isPersonal(r.space))
    .map((r) => ({ id: r.space as string, label: `${r.name || r.email.split('@')[0]} (${ROLE_NAME[r.role]})` }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const all = [...(auditor ? [{ id: IT_SPACE, label: 'IT팀' }] : []), ...TEAMS.map((t) => ({ id: t as string, label: teamLabel(t) })), ...spaces];
  return (
    <select
      className="top-btn team-switch"
      value={viewTeam}
      onChange={(e) => setViewTeam(e.target.value, all.find((x) => x.id === e.target.value)?.label)}
      title="관리자: 다른 조 · 팀장님·이사님 대시보드 보기"
    >
      {/* IT 검토용: 맨 위에 IT팀 (가짜 데이터로 마음껏 써 보는 곳) */}
      {auditor && <option value={IT_SPACE}>IT팀</option>}
      {TEAMS.map((t) => (
        <option key={t} value={t}>
          {teamLabel(t)}
        </option>
      ))}
      {spaces.length > 0 && (
        <optgroup label="개인 대시보드">
          {spaces.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </optgroup>
      )}
      {isPersonal(viewTeam) && viewTeam !== IT_SPACE && !spaces.some((s) => s.id === viewTeam) && <option value={viewTeam}>개인 대시보드</option>}
    </select>
  );
}

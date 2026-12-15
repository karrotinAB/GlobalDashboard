// 볼 사람 고르기: ◉ 전체 / ◯ 골라서 (조 단위 칩 + 개인 추가)
import { useAccess } from './AuthGate';
import { isPlazaPerson, usePeople } from './AddressBook';
import PeoplePicker, { type PersonOpt } from './PeoplePicker';
import { GROUPS, type Audience } from '../lib/audience';

export default function AudiencePicker({ value, onChange }: { value: Audience; onChange: (a: Audience) => void }) {
  const access = useAccess();
  const { roles, contacts } = usePeople();
  const all = value.all !== false && !value.groups?.length && !value.people?.length;
  const people: PersonOpt[] = (roles ?? [])
    .filter((x) => isPlazaPerson(x) && x.email !== (access.email ?? '').toLowerCase())
    .map((x) => ({
      key: x.email,
      name: contacts[x.email]?.name || x.name || x.email.split('@')[0],
      group: x.role === 'trade' ? '무역사무' : x.role === 'lead' ? '팀장님' : x.role === 'director' ? '이사님' : `${x.team ?? '2'}조`,
    }))
    .sort((a, b) => (a.group ?? '').localeCompare(b.group ?? '', 'ko') || a.name.localeCompare(b.name, 'ko'));
  const flip = (g: string) => {
    const cur = value.groups ?? [];
    onChange({ ...value, all: false, groups: cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g] });
  };
  return (
    <div className="aud-pick small">
      <span className="aud-h">볼 사람</span>
      <label>
        <input type="radio" checked={all} onChange={() => onChange({ all: true })} /> 전체
      </label>
      <label>
        <input type="radio" checked={!all} onChange={() => onChange({ all: false, groups: value.groups ?? [], people: value.people ?? [] })} /> 골라서
      </label>
      {!all && (
        <div className="aud-detail">
          <span className="aud-groups">
            {GROUPS.map((g) => (
              <button type="button" key={g.key} className={`aud-chip ${(value.groups ?? []).includes(g.key) ? 'on' : ''}`} onClick={() => flip(g.key)}>
                {g.label}
              </button>
            ))}
          </span>
          <span className="aud-people">
            <span className="muted">+ 개인</span>
            <PeoplePicker value={value.people ?? []} people={people} onChange={(p) => onChange({ ...value, all: false, people: p })} emptyLabel="" />
          </span>
          {!(value.groups?.length || value.people?.length) && <span className="warn">조나 사람을 하나 이상 골라 주세요 (안 고르면 전체)</span>}
        </div>
      )}
    </div>
  );
}

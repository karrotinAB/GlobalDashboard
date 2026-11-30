// 볼 사람 (공지 · 투표): 전체 / 조 단위 (1조 · 2조 · 3조 · 무역사무 · 팀장님·이사님) / 개인 (이메일)
//   사이트에서 거르는 것 (서버 규칙은 로그인한 사람 모두 읽기) — 비밀 문서용은 아님
export interface Audience {
  all?: boolean; // 전체 (없으면 전체로 봄)
  groups?: string[]; // '1' · '2' · '3' · 'trade' · 'leaders'
  people?: string[]; // 이메일
}
export const GROUPS: { key: string; label: string }[] = [
  { key: '1', label: '1조' },
  { key: '2', label: '2조' },
  { key: '3', label: '3조' },
  { key: 'trade', label: '무역사무' },
  { key: 'leaders', label: '팀장님 · 이사님' },
];
/** 내가 속한 묶음: 조원 · 관리자 = 조 / 무역사무 / 팀장님 · 이사님 */
export const groupsOf = (role: string | null | undefined, team?: string) =>
  role === 'trade' ? ['trade'] : role === 'lead' || role === 'director' ? ['leaders'] : team && /^\d$/.test(team) ? [team] : [];

/** 이 사람이 볼 수 있나 (쓴 사람 · 관리자는 늘 봄) */
export function canSee(a: Audience | undefined, me: { email?: string; role?: string | null; team?: string; author?: string }) {
  if (!a || a.all || (!a.groups?.length && !a.people?.length)) return true;
  const email = (me.email ?? '').toLowerCase();
  if (me.role === 'admin' || me.role === null) return true;
  if (email && me.author?.toLowerCase() === email) return true;
  if (email && (a.people ?? []).map((x) => x.toLowerCase()).includes(email)) return true;
  return groupsOf(me.role, me.team).some((g) => (a.groups ?? []).includes(g));
}

/** 표시용: '전체' · '2조 · 무역사무 · 3명' */
export const audienceLabel = (a?: Audience) =>
  !a || a.all || (!a.groups?.length && !a.people?.length)
    ? '전체'
    : [...(a.groups ?? []).map((g) => GROUPS.find((x) => x.key === g)?.label ?? g), ...(a.people?.length ? [`${a.people.length}명`] : [])].join(' · ');

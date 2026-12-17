// 무역사무 요청 공용 도우미: 정렬, 남은 업무 계산, 변경 기록, 사진 올리기
import { nameMeta } from './fileMeta';
import { deleteObject, getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { storage } from '../firebase';
import { useMemo } from 'react';
import { DATA_MODE, useStore } from '../data/store';
import { useAccess } from '../components/AuthGate';
import { PRIORITIES, REQUEST_STATUS, type Member, type RequestFile, type TradeRequest } from '../types';
import { today, uid } from './date';
import { DEFAULT_CHARS } from '../components/ui';

export const isOpen = (r: TradeRequest) => r.status === 'requested' || r.status === 'progress';

/** 우선순위 순서 (작을수록 급함) */
export const priorityRank = (r: TradeRequest) => {
  const i = PRIORITIES.indexOf(r.priority);
  return i < 0 ? PRIORITIES.length : i;
};

/** 목록 정렬: 진행중 업무는 급한 순 → 마감일 → 의뢰일, 끝난 업무는 끝난 날 최신순 */
export function sortRequests(list: TradeRequest[]) {
  return [...list].sort((a, b) => {
    if (isOpen(a) !== isOpen(b)) return isOpen(a) ? -1 : 1;
    if (!isOpen(a)) return (b.doneAt ?? b.createdAt).localeCompare(a.doneAt ?? a.createdAt);
    return (
      priorityRank(a) - priorityRank(b) ||
      (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') ||
      a.requestedAt.localeCompare(b.requestedAt) ||
      a.createdAt.localeCompare(b.createdAt)
    );
  });
}

export const PRIORITY_CLASS: Record<string, string> = {
  초긴급: 'p-hot',
  '마감일 오전': 'p-am',
  '마감일 퇴근 전': 'p-pm',
  이번주: 'p-week',
  기한없음: 'p-none',
};

/** 무역사무 담당자별 남은 업무 */
export function workload(requests: TradeRequest[], people: Member[], todayIso = today()) {
  const month = todayIso.slice(0, 7);
  // 처리자 중 한 명이라도 이 사람이면 그 사람 업무 (목록에서 이 사람을 눌렀을 때와 같은 기준)
  const isMine = (r: TradeRequest, m: Member) => {
    const list = assigneesOf(r, people);
    return r.assigneeId === m.id || list.includes(`tm:${m.id}`) || (!!m.email && list.includes(m.email.toLowerCase()));
  };
  const rows = people.map((m) => {
    const mine = requests.filter((r) => isMine(r, m));
    const open = mine.filter(isOpen);
    return {
      member: m as Member | undefined,
      id: m.id,
      requested: open.filter((r) => r.status === 'requested').length,
      progress: open.filter((r) => r.status === 'progress').length,
      open: open.length,
      hot: open.filter((r) => r.priority === '초긴급').length,
      overdue: open.filter((r) => r.dueDate && r.dueDate < todayIso).length,
      dueToday: open.filter((r) => r.dueDate === todayIso).length,
      doneThisMonth: mine.filter((r) => r.status === 'done' && (r.doneAt ?? '').startsWith(month)).length,
    };
  });
  const un = requests.filter((r) => isOpen(r) && assigneesOf(r, people).length === 0 && !r.assigneeId);
  return { rows, unassigned: un.length };
}

/** 사람 이름 (요청자: 2조 / 처리자: 무역사무) */
export const nameOf = (list: Member[], id?: string) => list.find((m) => m.id === id)?.name;

const FIELD_LABEL: Partial<Record<keyof TradeRequest, string>> = {
  title: '제목',
  body: '내용',
  storeCode: '매장번호',
  progress: '진행률',
  longTerm: '장기 업무',
  orderDate: '주문일자',
  orderDateTo: '주문일자(끝)',
  dueDate: '마감일',
  priority: '우선순위',
  workType: '작업유형',
  tag: '구분',
  eta: '처리 예상일',
  status: '상태',
  assigneeId: '처리자',
  requesterId: '요청자',
  requestedAt: '의뢰일',
};

/**
 * 바뀐 칸을 기록(log)에 남기고 새 요청을 돌려줌.
 * names: 처리자/요청자 id → 이름 (기록에 이름으로 남기려고)
 */
export function applyChange(
  r: TradeRequest,
  patch: Partial<TradeRequest>,
  by: string,
  names: { assignee: (id?: string) => string | undefined; requester: (id?: string) => string | undefined },
): TradeRequest {
  const next: TradeRequest = { ...r, ...patch };
  const log = [...(r.log ?? [])];
  const at = new Date().toISOString();
  const show = (k: keyof TradeRequest, v: unknown) =>
    k === 'status'
      ? REQUEST_STATUS[v as TradeRequest['status']]
      : k === 'assigneeId'
        ? names.assignee(v as string) ?? '미정'
        : k === 'requesterId'
          ? names.requester(v as string) ?? '-'
          : k === 'progress'
            ? `${v ?? 0}%`
            : k === 'longTerm'
              ? (v ? '켬' : '끔')
          : v === undefined || v === ''
            ? '(없음)'
            : String(v);
  for (const k of Object.keys(patch) as (keyof TradeRequest)[]) {
    const label = FIELD_LABEL[k];
    if (!label || r[k] === next[k]) continue;
    if (k === 'body') log.push({ at, by, text: '내용 수정', prev: r.body ?? '' });
    else if (k === 'status' && next.status === 'cancelled') log.push({ at, by, text: '요청 취소' });
    else log.push({ at, by, text: `${label}: ${show(k, r[k])} → ${show(k, next[k])}` });
  }
  if (patch.files && (patch.files.length !== (r.files ?? []).length)) {
    log.push({ at, by, text: patch.files.length > (r.files ?? []).length ? '사진 추가' : '사진 삭제' });
  }
  // 완료/취소한 날 기록, 다시 열면 지움
  if (patch.status) next.doneAt = isOpen(next) ? undefined : r.doneAt && !isOpen(r) ? r.doneAt : today();
  next.log = log.slice(-200);
  return next;
}

/** 사진 올리기: 팀 공유 모드면 Storage, 로컬 테스트면 브라우저 안에 (작은 파일만) */
export async function uploadRequestFile(reqId: string, file: File): Promise<RequestFile> {
  if (DATA_MODE === 'local') {
    if (file.size > 1.5 * 1024 * 1024) throw new Error('로컬 모드에서는 1.5MB 이하만 넣을 수 있어요');
    const url = await new Promise<string>((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.onerror = () => rej(fr.error);
      fr.readAsDataURL(file);
    });
    return { name: file.name, url };
  }
  const name = file.name || `사진-${uid()}.png`;
  const path = `requests/${reqId}/${Date.now()}-${name.replace(/[^\w.\-가-힣]/g, '_')}`;
  const r = storageRef(storage, path);
  await uploadBytes(r, file, nameMeta(name));
  return { name, url: await getDownloadURL(r), path };
}

/** 출고 관리 단계별 파일 (ship/{묶음}/…) */
export async function uploadShipFile(folder: string, file: File): Promise<RequestFile> {
  if (DATA_MODE === 'local') return uploadRequestFile(`ship-${folder}`, file);
  const name = file.name || `사진-${uid()}.png`;
  const path = `ship/${folder}/${Date.now()}-${name.replace(/[^\w.\-가-힣]/g, '_')}`;
  const r = storageRef(storage, path);
  await uploadBytes(r, file, nameMeta(name));
  return { name, url: await getDownloadURL(r), path };
}

export async function deleteRequestFile(f: RequestFile) {
  if (f.path) await deleteObject(storageRef(storage, f.path)).catch(() => {});
}

/** 로그인한 사람: 2조 담당자 카드 (이메일로 찾음) */
export const memberOfEmail = (list: Member[], email: string) => (email ? list.find((m) => m.email?.toLowerCase() === email) : undefined);

/** 요청 저장 도우미: 누가 바꿨는지 기록까지 남김 */
export function useTrade() {
  const { data, save } = useStore();
  const access = useAccess();
  // + 팀장님·이사님 (무역사무가 요청자로 고를 수 있게)
  const team = useMemo(() => [...[...data.members].sort((a, b) => a.order - b.order), ...LEADER_REQUESTERS], [data.members]);
  const trade = useMemo(() => [...data.tradeMembers].sort((a, b) => a.order - b.order), [data.tradeMembers]);
  const me = memberOfEmail(team, access.email) ?? memberOfEmail(trade, access.email);
  const by = me?.name ?? (access.email ? access.email.split('@')[0] : '나');
  const names = { assignee: (id?: string) => nameOf(trade, id), requester: (id?: string) => nameOf(team, id) };
  const update = (r: TradeRequest, patch: Partial<TradeRequest>) => save('requests', applyChange(r, patch, by, names));
  return { data, save, access, team, trade, me, by, update };
}

/** 무역사무 담당자 캐릭터: 고른 게 없으면 순서대로 기본 캐릭터 */
export const tradeChar = (m: Member, list: Member[]) => m.character ?? DEFAULT_CHARS[(Math.max(0, list.indexOf(m)) * 5 + 3) % DEFAULT_CHARS.length]; // 무역사무는 순서대로 (예전 그대로)

/** '3분 전', '2시간 전', '어제' … */
export function ago(iso: string, now = Date.now()) {
  const min = Math.floor((now - Date.parse(iso)) / 60000);
  if (min < 1) return '방금';
  if (min < 60) return `${min}분 전`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}시간 전`;
  const d = Math.floor(h / 24);
  return d === 1 ? '어제' : `${d}일 전`;
}

/** 요청자 이름: 무역사무 화면처럼 여러 조가 섞이면 '이름 (1조)' */
export const memberLabel = (m: Member) => (isLeaderRequester(m.id) ? m.name : m.team ? `${m.name} (${m.team}조)` : m.name);
/** 무역사무가 요청자로 고르는 팀장님·이사님 (담당자 카드가 아니라 자리만) */
export const LEADER_REQUESTERS: Member[] = [
  { id: '__lead', name: '팀장님', color: '#8c2f3c', order: 900, team: 'p-lead' },
  { id: '__director', name: '이사님', color: '#5b3a8a', order: 901, team: 'p-director' },
];
export const isLeaderRequester = (id?: string) => id === '__lead' || id === '__director';
/** 요청의 조 (옛 요청은 2조) */
/** 무역사무가 직접 넣은 자체 업무 (요청한 조가 없음) */
export const isSelfTask = (r: TradeRequest) => !r.team && !r.requesterId && !r.requesterEmail && !r.teamName;
/** 요청한 조: 자체 업무는 'trade', 옛 요청(조 표시 없음)은 2조 */
//   요청자가 팀장님·이사님이면 (조 기록이 빠졌어도) 그분 쪽
const leaderOf = (r: TradeRequest) => (isLeaderRequester(r.requesterId) ? LEADER_REQUESTERS.find((m) => m.id === r.requesterId) : undefined);
export const teamOfRequest = (r: TradeRequest) => leaderOf(r)?.team ?? r.team ?? (isSelfTask(r) ? 'trade' : '2');
/** 화면에 보일 요청 쪽 이름 */
export const requestSideLabel = (r: TradeRequest) => leaderOf(r)?.name ?? r.teamName ?? (isSelfTask(r) ? '무역사무' : `${teamOfRequest(r)}조`);

/** 요청자를 바꿀 때 같이 바뀌는 요청 쪽 (조 · 이름 · 이메일) */
export function requesterPatch(id: string | undefined, team: Member[], r: TradeRequest): Partial<TradeRequest> {
  const m = team.find((x) => x.id === id);
  if (!m) return { requesterId: undefined, requesterName: undefined, requesterEmail: undefined, team: undefined, teamName: undefined };
  if (isLeaderRequester(m.id)) return { requesterId: m.id, requesterName: m.name, requesterEmail: undefined, team: m.team, teamName: m.name };
  const wasLeader = isLeaderRequester(r.requesterId) || /^p/.test(r.team ?? '');
  return {
    requesterId: m.id,
    requesterName: m.name,
    requesterEmail: m.email ?? (wasLeader ? undefined : r.requesterEmail),
    team: m.team ?? (wasLeader ? undefined : r.team),
    teamName: m.team || wasLeader ? undefined : r.teamName,
  };
}

/** 요청 쪽 태그 색: 1조 · 2조 · 3조 · 무역사무 · 팀장님·이사님 */
export const teamTagClass = (r: TradeRequest) => {
  const t = teamOfRequest(r);
  return t === 'trade' ? 'self' : /^p/.test(t) ? 'lead' : `t${t}`;
};

/** 처리자 목록 (예전 요청은 assigneeId 한 명) */
export function assigneesOf(r: TradeRequest, trade: Member[]): string[] {
  if (r.assignees) return r.assignees;
  const m = trade.find((x) => x.id === r.assigneeId);
  return m ? [m.email ? m.email.toLowerCase() : `tm:${m.id}`] : [];
}

/** 처리자 고르기 목록: 대시보드 사용자 전부 (무역사무 · 1~3조 · 팀장님 · 이사님) + 이메일 없는 무역사무 카드 */
export function peopleOptions(
  roles: { email: string; role: string; name?: string; team?: string }[] | null,
  contacts: Record<string, { name?: string }>,
  trade: Member[],
  team: Member[],
): { key: string; name: string; group?: string; color?: string }[] {
  const cardName = (e: string) => [...trade, ...team].find((m) => m.email?.toLowerCase() === e)?.name;
  // 담당자 카드에 정한 색
  const cardColor = (e: string) => [...trade, ...team].find((m) => m.email?.toLowerCase() === e)?.color;
  const groupOf = (r: { role: string; team?: string }) =>
    r.role === 'trade' ? '무역사무' : r.role === 'lead' ? '팀장님' : r.role === 'director' ? '이사님' : `${r.team ?? '2'}조`;
  const order = ['무역사무', '1조', '2조', '3조', '팀장님', '이사님'];
  // 이름은 성 빼고 (세 글자 한글 이름: 박문정 → 문정)
  const short = (n: string) => (/^[가-힣]{3}$/.test(n) ? n.slice(1) : n);
  const list = (roles ?? []).map((r) => ({ key: r.email, name: short(contacts[r.email]?.name || r.name || cardName(r.email) || r.email.split('@')[0]), group: groupOf(r), color: cardColor(r.email) }));
  for (const m of trade) if (!m.email || !list.some((x) => x.key === m.email!.toLowerCase())) list.push({ key: m.email ? m.email.toLowerCase() : `tm:${m.id}`, name: short(m.name), group: '무역사무', color: m.color });
  return list.sort((a, b) => order.indexOf(a.group ?? '') - order.indexOf(b.group ?? '') || a.name.localeCompare(b.name, 'ko'));
}

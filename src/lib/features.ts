// 공지에 연결하는 기능 · 페이지 (관리자가 고름) — 같은 기능도 보는 사람마다 있는 곳이 달라서 역할별로 위치를 따로 적음
//   team = 조원 · 관리자 / trade = 무역사무 / leader = 팀장님 · 이사님 (없으면 team 과 같음)
//   ls: 그 페이지의 탭을 미리 골라 둠 (각 페이지가 localStorage 로 탭을 기억함) · find: 들어가서 이 제목(h2)이 있는 곳으로 스크롤
export interface FeatureDest {
  hash: string;
  path: string[];
  ls?: Record<string, string>;
  find?: string;
  sel?: string; // find 대신 CSS 선택자
}
export interface Feature {
  key: string;
  label: string;
  group: string;
  team?: FeatureDest;
  trade?: FeatureDest;
  leader?: FeatureDest | null; // null = 팀장님 · 이사님 화면에는 없음
}
export type Side = 'team' | 'trade' | 'leader';

const all = (d: FeatureDest) => ({ team: d, trade: d });
export const FEATURES: Feature[] = [
  // 기본 페이지
  { key: 'home', group: '페이지', label: '홈', team: { hash: '#/home', path: ['홈'] }, trade: { hash: '#/thome', path: ['홈'] } },
  { key: 'calendar', group: '페이지', label: '달력', ...all({ hash: '#/calendar', path: ['홈', '📅 달력'] }) },
  { key: 'todos', group: '페이지', label: '주간 할일', team: { hash: '#/todos', path: ['주간 할일'] } },
  { key: 'todoBoard', group: '페이지', label: '주간 할일 › 📋 게시판 칸', team: { hash: '#/todos', path: ['주간 할일', '📋 게시판'], sel: '.nt-todo' } },
  { key: 'ordersList', group: '페이지', label: '주문 관리 › 주문 리스트', team: { hash: '#/orders', path: ['주문 관리', '📋 주문 리스트'], ls: { 'gd:ordersTab': 'list' } } },
  {
    key: 'ordersPack',
    group: '페이지',
    label: '관리부 패킹',
    team: { hash: '#/orders', path: ['주문 관리', '📦 관리부 패킹'], ls: { 'gd:ordersTab': 'pack' } },
    trade: { hash: '#/tship', path: ['출고 관리', '📦 관리부 패킹'], ls: { 'gd:tshipTab': 'pack' } },
  },
  {
    key: 'shipping',
    group: '페이지',
    label: '출고 관리',
    team: { hash: '#/shipping', path: ['출고 관리'] },
    trade: { hash: '#/tship', path: ['출고 관리'], ls: { 'gd:tshipTab': 'ship' } },
  },
  { key: 'claims', group: '페이지', label: '클레임', team: { hash: '#/claims', path: ['클레임'] } },
  { key: 'reports', group: '페이지', label: '보고방', team: { hash: '#/reports', path: ['📑 보고방'] }, trade: { hash: '#/treports', path: ['📑 보고방'] } },
  { key: 'requests', group: '페이지', label: '무역사무요청 (무역사무: 업무)', team: { hash: '#/requests', path: ['📨 무역사무요청'] }, trade: { hash: '#/twork', path: ['업무'] } },
  { key: 'tmemo', group: '페이지', label: '업체 메모 (무역사무)', trade: { hash: '#/tmemo', path: ['업체 메모'] } },
  { key: 'texport', group: '페이지', label: '수출매출 (무역사무)', trade: { hash: '#/texport', path: ['🚢 수출매출'] } },
  { key: 'overview', group: '페이지', label: '조 현황 (팀장님 · 이사님)', leader: { hash: '#/overview', path: ['조 현황'] } },
  // 광장
  { key: 'plaza', group: '광장', label: '광장', ...all({ hash: '#/plaza', path: ['홈', '🪼 해파리 (광장)'] }) },
  { key: 'plazaNotice', group: '광장', label: '마을 게시판 › 공지사항', ...all({ hash: '#/plaza?board=notice', path: ['홈', '🪼 광장', '📋 마을 게시판', '📢 공지사항'] }) },
  { key: 'plazaVote', group: '광장', label: '마을 게시판 › 투표 · 설문', ...all({ hash: '#/plaza?board=vote', path: ['홈', '🪼 광장', '📋 마을 게시판', '🗳 투표 · 설문'] }) },
  { key: 'plazaGame', group: '광장', label: '마을 게시판 › 게임', ...all({ hash: '#/plaza?board=game', path: ['홈', '🪼 광장', '📋 마을 게시판', '🎮 게임'] }) },
  { key: 'plazaKing', group: '광장', label: '개근왕 (동상)', ...all({ hash: '#/plaza', path: ['홈', '🪼 광장', '🏆 동상 (이번달 개근왕)'] }) },
  // 도구함
  { key: 'translate', group: '도구함', label: '제품번역', ...all({ hash: '#/translate', path: ['🧰 도구함', '🌐 제품번역'] }) },
  { key: 'trip', group: '도구함', label: '출장신청서', ...all({ hash: '#/trip', path: ['🧰 도구함', '✈️ 출장신청서'] }) },
  { key: 'contract', group: '도구함', label: '계약서 (무역사무 · 관리자)', trade: { hash: '#/contract', path: ['🧰 도구함', '📄 계약서'] }, leader: null },
  { key: 'coop', group: '도구함', label: '업무협조전', ...all({ hash: '#/coop', path: ['🧰 도구함', '🤝 업무협조전'] }) },
  // 프로필 · 설정
  { key: 'petty', group: '프로필 · 설정', label: '전도금', ...all({ hash: '#/petty', path: ['프로필', '💰 전도금'] }) },
  { key: 'myCal', group: '프로필 · 설정', label: '설정 › 내 달력', ...all({ hash: '#/settings', path: ['프로필', '⚙️ 설정', '내 달력'], ls: { 'gd:settingsTab': 'general' }, find: '내 달력' }) },
  { key: 'push', group: '프로필 · 설정', label: '설정 › 휴대폰 · 노트북 알림', ...all({ hash: '#/settings', path: ['프로필', '⚙️ 설정', '🔔 휴대폰/노트북 알림'], ls: { 'gd:settingsTab': 'general' }, find: '알림' }) },
  { key: 'password', group: '프로필 · 설정', label: '설정 › 비밀번호 바꾸기', ...all({ hash: '#/settings', path: ['프로필', '⚙️ 설정', '비밀번호'], ls: { 'gd:settingsTab': 'general' }, find: '비밀번호' }) },
  { key: 'companies', group: '프로필 · 설정', label: '설정 › 업체 관리', team: { hash: '#/settings', path: ['프로필', '⚙️ 설정', '업체 관리'], ls: { 'gd:settingsTab': 'general' }, find: '업체 관리' } },
  { key: 'members', group: '프로필 · 설정', label: '설정 › 담당자', team: { hash: '#/settings', path: ['프로필', '⚙️ 설정', '담당자'], ls: { 'gd:settingsTab': 'general' }, find: '담당자' } },
];

export const featureOf = (key?: string) => FEATURES.find((f) => f.key === key);
export const sideOf = (role?: string | null): Side => (role === 'trade' ? 'trade' : role === 'lead' || role === 'director' ? 'leader' : 'team');
/** 이 사람 화면에서의 위치 (없으면 null) */
export function destFor(f: Feature, side: Side): FeatureDest | null {
  if (side === 'trade') return f.trade ?? null;
  if (side === 'leader') return f.leader === null ? null : f.leader ?? f.team ?? null;
  return f.team ?? null;
}
export const pathText = (d: FeatureDest) => d.path.join(' > ');

/** 그 기능으로 이동: 탭 미리 고르고 → 페이지 → (제목이 있으면) 거기로 스크롤 + 반짝 */
export function goFeature(d: FeatureDest) {
  for (const [k, v] of Object.entries(d.ls ?? {})) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* 무시 */
    }
    window.dispatchEvent(new CustomEvent('gd-ls', { detail: { key: k, value: v } }));
  }
  window.location.hash = d.hash.replace(/^#/, '');
  if (!d.find && !d.sel) return;
  let tries = 0;
  const t = window.setInterval(() => {
    const el = d.sel ? document.querySelector(d.sel) : [...document.querySelectorAll('h2, h3')].find((h) => (h.textContent ?? '').includes(d.find!));
    if (el || ++tries > 20) {
      window.clearInterval(t);
      if (!el) return;
      const box = (el.closest('section, .card') as HTMLElement | null) ?? (el as HTMLElement);
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      box.classList.add('ft-flash');
      window.setTimeout(() => box.classList.remove('ft-flash'), 2400);
    }
  }, 150);
}

// 📘 글사부 설명 모드: 글로벌사업부 사람들에게 페이지 · 기능을 하나씩 보여 주며 설명
//   IT 발표 모드와 같은 방식 (PresentMode) — 실제 화면 위에 메모 · 보여줄 부분만 밝게
//   관리자가 설정 › 관리자 설정 › 📘 글사부 설명 모드에서 보여줄 장을 골라 저장 → 발표하면 고른 장만 (표지 · 마무리는 늘)
//   내용 고치기: 이 파일의 글만 바꾸면 됨 (id 는 바꾸지 않기 — 저장해 둔 선택이 id 로 기억됨)
import type { PresentStep } from './presentDeck';

export type GuideStep = PresentStep & { id: string };

const C0 = '시작';
const C1 = '1. 홈';
const C2 = '2. 주간 할일';
const C3 = '3. 주문 관리';
const C4 = '4. 출고 관리';
const C5 = '5. 클레임';
const C6 = '6. 보고방';
const C7 = '7. 무역사무요청';
const C8 = '8. 광장';
const C9 = '9. 도구함';
const C10 = '10. 내 계정 · 설정';
const C11 = '11. 무역사무 화면';
const C12 = '12. 팀장님 · 이사님 화면';
const CE = '마무리';

export const GUIDE_DECK: GuideStep[] = [
  // ───────── 시작
  { id: 'cover', section: C0, kicker: '글로벌사업부 설명회', title: 'Global Dashboard 사용 설명', body: ['우리 부서 업무를 한 곳에서 — 같이 둘러봐요'] },
  // 한눈에: 실제 홈 화면에서 구간마다 밝게 ('map' 을 고르면 map-* 도 같이)
  {
    id: 'map',
    section: C0,
    page: 'home',
    target: { sel: '.tabs' },
    kicker: '한눈에 · 위 탭',
    title: '위 탭 = 매일 쓰는 업무',
    body: ['홈 · 주간 할일 · 주문 관리 · 출고 관리 · 클레임', '오른쪽 끝: 📑 보고방 · 📨 무역사무요청'],
    note: 'bottom',
  },
  {
    id: 'map-top',
    section: C0,
    page: 'home',
    target: { sel: '.top-actions' },
    kicker: '한눈에 · 오른쪽 위',
    title: '도구 · 내 계정',
    body: ['🧰 도구함: 제품번역 · 출장신청서 · 계약서', '👤 내 계정: 전도금 · 설정 · 로그아웃', '주소록 · 무역사무 페이지 오가기도 여기'],
    note: 'bottom',
  },
  {
    id: 'map-jelly',
    section: C0,
    page: 'home',
    target: { sel: '.page-icon img' },
    kicker: '한눈에 · 숨은 곳',
    title: '🪼 해파리를 누르면 광장',
    body: ['홈 제목 옆 해파리 — 부서 마을로 놀러 가기'],
  },
  {
    id: 'map-cal',
    section: C0,
    page: 'home',
    target: { sel: 'a.hero-cal' },
    kicker: '한눈에 · 숨은 곳',
    title: '📅 달력',
    body: ['홈 제목 줄 오른쪽 — 부서 구글 캘린더 · 나라별 공휴일', '로그인한 사람에 맞게 화면이 달라요 (조원 · 무역사무 · 팀장님 · 이사님)'],
  },

  // ───────── 1. 홈
  { id: 'home', section: C1, page: 'home', bare: true, title: '홈 화면 (자유롭게 스크롤)' },
  { id: 'home-att', section: C1, page: 'home', target: { sel: 'h2', text: '👋', closest: 'section' }, kicker: '홈', title: '오늘 우리 조 출퇴근', body: ['mem 근태에서 자동으로: 출근 · 퇴근 예정 · 휴가 · 시차 · 출장', '퇴근 예정 시간까지 남은 시간도 보여요'] },
  { id: 'home-clock', section: C1, page: 'home', target: { sel: 'h2', text: '지금 몇 시', closest: 'section' }, kicker: '홈', title: '내 업체 나라 시간', body: ['업체 나라별 지금 시각 · 업무시간인지 · 그 나라 공휴일', '연락하기 좋은 시간인지 바로 알 수 있어요'] },
  { id: 'home-sales', section: C1, page: 'home', target: { sel: 'section.card.sales' }, kicker: '홈', title: '업체 판매 · 수출 매출', body: ['회사 API 에서 매일 자동으로 가져와요', '업체별 판매 · 수출 매출 · 비중 · ETA 날은 연두색'], note: 'top' },
  { id: 'home-cal', section: C1, page: 'calendar', kicker: '홈 › 📅 달력', title: '부서 달력', body: ['홈 제목 줄 오른쪽 📅 버튼', '부서 구글 캘린더 · 나라별 공휴일 · 내 달력을 같이'] },

  // ───────── 2. 주간 할일
  { id: 'todos', section: C2, page: 'todos', kicker: '주간 할일', title: '조원끼리 할일 기록', body: ['업체별 · 담당자별 · 마감순으로 보기', '끝날 때까지 매주 자동으로 따라와요 (시트 복사 필요 없음)', '위 카드: 사람마다 남은 할일 · 기한 지남 · 오늘 · 내일'] },
  { id: 'todos-board', section: C2, page: 'todos', target: { sel: '.nt-todo' }, kicker: '주간 할일', title: '📋 게시판 칸', body: ['확인 안 한 공지 · 참여 안 한 투표가 내 할일로', '열어서 "확인했어요" / 투표하면 완료'], note: 'top' },
  { id: 'todos-auto', section: C2, page: 'todos', kicker: '주간 할일', title: '자동으로 들어오는 할일', body: ['· 로열티 업체: 1일이 낀 주 월요일에 "N월 로열티 받기"', '· 보고방에서 팀장님 · 이사님 확인이 필요한 보고'] },

  // ───────── 3. 주문 관리
  { id: 'orders', section: C3, page: 'orders', ls: { 'gd:ordersTab': 'list' }, kicker: '주문 관리 › 📋 주문 리스트', title: '주문을 출고까지 추적', body: ['실주문 → ERP 등록 → 입고처리 → 인보이스 → 출고', '위 숫자를 누르면 그 단계가 안 된 주문만'] },
  { id: 'orders-erp', section: C3, page: 'orders', ls: { 'gd:ordersTab': 'list' }, kicker: '주문 관리', title: 'ERP 에서 자동으로', body: ['· 새 주문: 업체 매장코드로 ERP 주문을 자동 등록 (NEW 표시 · 실주문 · ERP 등록 체크)', '· 금액: 평일 30분마다 예정 금액 → 출고승인되면 출고 금액으로', '· ↻ 주문 불러오기: 지금 바로'] },
  { id: 'orders-bundle', section: C3, page: 'orders', ls: { 'gd:ordersTab': 'list' }, kicker: '주문 관리', title: '묶음 주문 (컨테이너)', body: ['여러 주문을 한 컨테이너로 묶어서 금액 합계 · 관리부 출고일을 같이', '묶음 색으로 한눈에 구분'] },
  { id: 'orders-pack', section: C3, page: 'orders', ls: { 'gd:ordersTab': 'pack' }, target: { sel: '.pb-board' }, kicker: '주문 관리 › 📦 관리부 패킹', title: '관리부 패킹 2주 보드', body: ['날마다 패킹 중인 양 · 그날 패킹 완료 · ★ 관리부 출고 · ○ 토요일 팔렛트 작업', '날짜 칸을 누르면 무엇을 패킹하는지'], note: 'bottom' },
  { id: 'orders-gantt', section: C3, page: 'orders', ls: { 'gd:ordersTab': 'pack' }, target: { sel: '.card.pg' }, kicker: '주문 관리 › 📦 관리부 패킹', title: '업체별 일정', body: ['업체 + 실주문 일자마다 한 줄 · 패킹완료일이 없으면 주문일자 + 14일 (연하게)', '줄을 누르면 접수일 · 패킹완료일 고치기 (자기 조 것만)'], note: 'top' },
  { id: 'orders-packapi', section: C3, page: 'orders', ls: { 'gd:ordersTab': 'pack' }, kicker: '주문 관리 › 📦 관리부 패킹', title: '관리부 상태 자동 확인', body: ['회사 API 로 1시간마다: 패킹리스트 등록 · 팔렛트 작업(최종승인) · 포장 방식', '· ✓ 패킹 완료 · ⚠ 지연 +N일 · 팔렛트 원 채우기', '· 박스 포장은 팔렛트 작업에서 빠져요'] },

  // ───────── 4. 출고 관리
  { id: 'ship', section: C4, page: 'shipping', kicker: '출고 관리', title: '출고 일정 · 서류 · 입금', body: ['📋 목록 / 📅 달력으로 보기', 'DOC · CARGO · ETD · ETA · ON BOARD 날짜', '결재서류가 끝나면 "완료"로'] },
  { id: 'ship-detail', section: C4, page: 'shipping', kicker: '출고 관리', title: '한 건 자세히', body: ['· ON BOARD 는 ETD 를 따라가고, 바뀌면 (딜레이 +N일)', '· 외화정리 · 수출면장 · 입금 · 클레임 연결', '· 📜 기록: 누가 언제 무엇을 바꿨는지', '· 구매확인서 업체는 외화 · 면장 · ON BOARD 칸이 없어요'] },

  // ───────── 5. 클레임
  { id: 'claims', section: C5, page: 'claims', kicker: '클레임', title: '주문 정보를 끌어와 클레임 기록', body: ['주문 관리의 패킹 금액(원화 · 외화)을 그대로', '클레임 금액 · 서류 · 환급 완료 · 출고 관리와 연결'] },

  // ───────── 6. 보고방
  { id: 'reports', section: C6, page: 'reports', kicker: '📑 보고방', title: '팀장님 · 이사님께 보고', body: ['보고 올리기 · 확인 체크 · 답글 · 이모지 반응', '새 답변은 빨간 점 + 알림'] },
  { id: 'reports-share', section: C6, page: 'reports', kicker: '📑 보고방', title: '같이 볼 사람 · 읽음', body: ['· 🔗 같이 볼 사람: 다른 조 · 무역사무 사람을 넣으면 그 조에도 보이고 알림', '· 👀 읽음: 내 글 · 내 댓글을 누가 읽었는지'] },

  // ───────── 7. 무역사무요청
  { id: 'requests', section: C7, page: 'requests', kicker: '📨 무역사무요청', title: '무역사무팀에 업무 요청', body: ['요청 · 진행 상태 · 처리 예상일 · 댓글', '주문 · 클레임을 연결해서 무역사무팀이 바로 확인'] },

  // ───────── 8. 광장
  { id: 'plaza', section: C8, page: 'plaza', bare: true, title: '광장 (홈의 🪼 해파리를 누르면)' },
  { id: 'plaza-house', section: C8, page: 'plaza', kicker: '광장', title: '우리 집 · 쪽지', body: ['집 불 = 출근 · 집을 누르면 그 사람 상태 (휴가 · 출장 · 시차 …)', '우편함 → 그림 쪽지 보내기 · 받으면 알림 + 해파리 옆 빨간 점'] },
  { id: 'plaza-board', section: C8, page: 'plaza', target: { sel: '.pz-board' }, kicker: '광장 › 마을 게시판', title: '📢 공지사항', body: ['누구나 쓰기 · 볼 사람 (전체 / 조 / 개인) · "이 날까지 꼭 확인"', '사진 · 파일 첨부 · 👀 누가 확인했는지', '관리자: 🔗 기능 연결 → 보는 사람 화면의 그 페이지로 바로 가기'] },
  { id: 'plaza-vote', section: C8, page: 'plaza', target: { sel: '.pz-board' }, kicker: '광장 › 마을 게시판', title: '🗳 투표 · 📝 설문', body: ['익명 · 여러 개 고르기 · 보기 더하기 · 마감 시간', '설문: 객관식 · 주관식 질문 여러 개', '참여할 사람에게는 주간 할일 게시판 칸에'] },
  { id: 'plaza-game', section: C8, page: 'plaza', target: { sel: '.pz-board' }, kicker: '광장 › 마을 게시판', title: '🎮 게임', body: ['🎡 돌림판 · 🪜 사다리 (각자 캐릭터가 타고 내려가요) · 🎁 당첨뽑기', '🔗 결과 공유하기 → 받은 사람도 같은 결과를 다시 봐요'] },
  { id: 'plaza-king', section: C8, page: 'plaza', target: { sel: '.pz-statue' }, kicker: '광장 › 동상', title: '🏆 이번달 개근왕', body: ['이번 달 출근 ~ 퇴근 시간 합 1등 (시차 · 반차 빼고 · 출장 · 훈련은 안 침)', '이름을 누르면 날마다 몇 시간 일했는지 달력으로'] },
  { id: 'plaza-wh', section: C8, page: 'plaza', target: { sel: '.pz-wh' }, kicker: '광장 › 물류센터', title: '패킹 중인 주문 · 출고 예정', body: ['상자 = 지금 관리부에서 패킹 중인 주문 (금액이 클수록 큰 상자)', '🚚 트럭에 올려 보면 출고 예정 목록'] },

  // ───────── 9. 도구함
  { id: 'tools', section: C9, page: 'home', stay: true, target: { sel: '.profile.tools', open: true }, kicker: '🧰 도구함', title: '오른쪽 위 도구함', body: ['제품번역 · 출장신청서 · 계약서 · 업무협조전'] },
  { id: 'translate', section: C9, page: 'translate', kicker: '도구함 › 🌐 제품번역', title: '빈 칸 제품 자동 번역 · 분류', body: ['영문명 · 수출 분류가 빈 제품을 회사 API 에서', '사전으로 번역 (모두 같이 키움) · 분류 자동 추천 · 🧸 캐릭터 태그', '"00용" → "for 00" · 여러 단어 사전도 통째로'] },
  { id: 'trip', section: C9, page: 'trip', kicker: '도구함 › ✈️ 출장신청서', title: '출장비 정리 + 대체휴가', body: ['출장비 · 교통비 기록 → A4 신청서 · 영수증 정리 프린트', '🌴 대체휴가 신청서도 여기서'] },
  { id: 'coop', section: C9, page: 'coop', kicker: '도구함 › 🤝 업무협조전', title: '업무협조전 4가지 틀', body: ['패킹 요청 · 입고 안내 · 전산 입고 · 출고 요청', '📥 주문 불러오기 → 빈칸이 채워지고 오른쪽 글을 복사해서 ERP 에'] },
  { id: 'contract', section: C9, page: 'contract', kicker: '도구함 › 📄 계약서', title: '계약서 모아 두고 찾기', body: ['조항 · 업체로 검색 (같은 뜻 말도 같이)', '무역사무 · 관리자'] },

  // ───────── 10. 내 계정 · 설정
  { id: 'profile', section: C10, page: 'home', stay: true, target: { sel: '.profile:not(.tools)', open: true }, kicker: '👤 내 계정', title: '오른쪽 위 동그라미', body: ['전도금 · 설정 · 로그아웃'] },
  { id: 'petty', section: C10, page: 'petty', kicker: '내 계정 › 💰 전도금', title: '전도금 수합', body: ['1~15일 / 16일~말일 각자 기록 · 영수증 사진', '외화는 그날 환율로 원화 · 담당자는 [관리] 탭에서 모아 프린트'] },
  { id: 'set-gen', section: C10, page: 'settings', ls: { 'gd:settingsTab': 'general' }, kicker: '내 계정 › ⚙️ 설정', title: '내 설정', body: ['· 🔔 휴대폰 · 노트북 알림 켜기', '· 내 달력 (구글 캘린더) 연결', '· 비밀번호 바꾸기'] },
  { id: 'set-co', section: C10, page: 'settings', ls: { 'gd:settingsTab': 'general' }, target: { sel: 'h2', text: '업체 관리', closest: 'section' }, kicker: '설정', title: '업체 관리 · 매장 설정', body: ['업체 · 나라 · 통화 · 매장코드 · 로열티', '매장코드를 넣으면 ERP 주문 · 매장 정보가 자동으로 (직수출 / 구매확인서)', '구분 "그외" 업체는 시계 · 매출 · 매장 설정에서 빠져요'], note: 'left' },

  // ───────── 11. 무역사무 화면
  { id: 'trade', section: C11, kicker: '무역사무', title: '무역사무팀 화면', table: [['탭', '하는 일'], ['홈', '무역사무팀 출퇴근 · 오늘 할 일'], ['업무', '각 조에서 온 요청 처리 (= 조의 📨 무역사무요청)'], ['업체 메모', '업체별 서류 · 주의사항 메모'], ['출고 관리', '1~3조 출고 · 📦 관리부 패킹 (조의 주문 관리 › 관리부 패킹과 같은 화면)'], ['수출매출 · 보고방', '1~3조 판매 · 수출 매출 · 무역사무 보고방']], foot: '공지의 "바로 가기" 는 무역사무에게는 무역사무 화면의 같은 기능으로 이어져요' },
  { id: 'trade-home', section: C11, page: 'thome', kicker: '무역사무 › 홈', title: '무역사무 홈', body: ['관리자도 위 전환 버튼으로 무역사무 화면을 볼 수 있어요'] },
  { id: 'trade-ship', section: C11, page: 'tship', ls: { 'gd:tshipTab': 'ship' }, kicker: '무역사무 › 출고 관리', title: '출고 관리 (무역사무)', body: ['ON BOARD · 입금 · 서류 처리 · 📎 파일 끌어다 놓기 · Ctrl+V', '📦 관리부 패킹은 목록 · 달력 옆에'] },

  // ───────── 12. 팀장님 · 이사님 화면
  { id: 'leader', section: C12, kicker: '팀장님 · 이사님', title: '팀장님 · 이사님 화면', table: [['', '보이는 것'], ['개인 대시보드', '조원과 같은 탭 (자기 공간) + 1~3조 업체 같이 보기'], ['🔭 조 현황', '1~3조 주문 · 할일 · 출고를 한 번에'], ['📑 보고방', '1~3조 보고 확인 체크 · 답변'], ['출고 · 패킹', '보기만 (고치기는 조원 · 무역사무)']] },

  // ───────── 마무리
  { id: 'end', section: CE, title: '감사합니다', body: ['궁금한 점 · 필요한 기능은 언제든 말해 주세요 🙌'] },
];

const PICK = 'gd:guidePick';
/** 저장해 둔 선택 (없으면 null = 전부) */
export function readGuidePick(): string[] | null {
  try {
    const v = localStorage.getItem(PICK);
    return v ? (JSON.parse(v) as string[]) : null;
  } catch {
    return null;
  }
}
export function saveGuidePick(ids: string[] | null) {
  try {
    if (ids === null) localStorage.removeItem(PICK);
    else localStorage.setItem(PICK, JSON.stringify(ids));
  } catch {
    /* 무시 */
  }
}
// ⭐ 별표: 발표하며 훑다가 표시해 둔 장 (이 컴퓨터에 저장) → '별표만 보기' · 설정의 고르기에도 표시
const STARS = 'gd:guideStars';
const STAR_ONLY = 'gd:guideStarOnly';
export function readStars(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(STARS) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}
export function toggleStar(id: string): Set<string> {
  const s = readStars();
  if (s.has(id)) s.delete(id);
  else s.add(id);
  try {
    localStorage.setItem(STARS, JSON.stringify([...s]));
  } catch {
    /* 무시 */
  }
  window.dispatchEvent(new Event('gd-guide-stars'));
  return s;
}
export function readStarOnly(): boolean {
  try {
    return localStorage.getItem(STAR_ONLY) === '1';
  } catch {
    return false;
  }
}
export function setStarOnly(on: boolean) {
  try {
    if (on) localStorage.setItem(STAR_ONLY, '1');
    else localStorage.removeItem(STAR_ONLY);
  } catch {
    /* 무시 */
  }
}
/** 발표할 장: 고른 것만 (표지 · 마무리는 늘) · '별표만 보기'면 별표 친 장만 */
export function guideDeck(): PresentStep[] {
  if (readStarOnly()) {
    const st = readStars();
    const out = GUIDE_DECK.filter((s) => s.id === 'cover' || s.id === 'end' || st.has(s.id));
    if (out.length > 2) return out;
  }
  const pick = readGuidePick();
  if (!pick) return GUIDE_DECK;
  const set = new Set(pick);
  const out = GUIDE_DECK.filter((s) => s.id === 'cover' || s.id === 'end' || set.has(s.id) || (s.id.startsWith('map-') && set.has('map')));
  return out.length > 2 ? out : GUIDE_DECK;
}

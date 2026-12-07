// 📘 글사부 설명 모드: 글로벌사업부 사람들에게 페이지 · 기능을 하나씩 보여 주며 설명
//   IT 발표 모드와 같은 방식 (PresentMode) — 실제 화면 위에 메모 · 보여줄 부분만 밝게
//   관리자가 설정 › 관리자 설정 › 📘 글사부 설명 모드에서 보여줄 장을 골라 저장 → 발표하면 고른 장만 (표지 · 마무리는 늘)
//   내용 고치기: 이 파일의 글만 바꾸면 됨 (id 는 바꾸지 않기 — 저장해 둔 선택이 id 로 기억됨)
import type { PresentStep } from './presentDeck';

export type GuideStep = PresentStep & { id: string; fresh?: boolean }; // fresh = 새로 넣은 장 (설정 고르기에 NEW)

const C0 = '시작';
const C1 = '1. 홈';
const C2 = '3. 주간 할일';
const C3 = '4. 주문 관리';
const C4 = '5. 출고 관리';
const C5 = '6. 클레임';
const C6 = '7. 보고방';
const C7 = '8. 무역사무요청';
const C8 = '2. 광장';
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
    body: ['🧰 도구함: 출장신청서 · 업무협조전 · 계약서 (제품번역은 관리자만)', '👤 내 계정: 전도금 · 설정 · 로그아웃', '주소록 · 무역사무 페이지 오가기도 여기'],
    note: 'bottom',
  },
  {
    id: 'map-jelly',
    section: C0,
    page: 'home',
    target: { sel: '.page-icon img' },
    kicker: '한눈에 · 숨은 곳',
    title: '🪼 해파리를 누르면 광장',
    body: ['홈 제목 옆 해파리 — 부서 마을로 놀러 가기', '쪽지가 오면 해파리가 은은하게 빛나요 💌'],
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
  { id: 'home-sales', section: C1, page: 'home', target: { sel: 'section.card.sales' }, kicker: '홈', title: '업체 판매 · 수출 매출', body: ['회사 API 에서 월 · 수 · 금 + 매달 1일 아침 7시에 자동으로', '업체별 판매 · 수출 매출 · 비중 · ETA 날은 연두색'], note: 'top' },
  { id: 'home-cal', section: C1, page: 'calendar', kicker: '홈 › 📅 달력', title: '부서 달력', body: ['홈 제목 줄 오른쪽 📅 버튼', '부서 구글 캘린더 · 나라별 공휴일 · 내 달력을 같이'] },

  // ───────── 2. 광장 (홈 해파리)
  { id: 'plaza', section: C8, page: 'plaza', bare: true, title: '광장 (홈의 🪼 해파리를 누르면)' },
  { id: 'plaza-house', section: C8, page: 'plaza', kicker: '광장', title: '우리 집 · 쪽지', body: ['집 불 = 출근 · 오전 시차는 도착 예정 시간이 지나면 출근으로', '집을 누르면 그 사람 상태 (휴가 · 출장 · 시차 · 훈련 "나라 지키러 갔습니다 🪖")', '우편함 → 그림 쪽지 · 받으면 알림 + 해파리가 빛나고 내 우편함에 💌'] },
  { id: 'plaza-board', section: C8, page: 'plaza', target: { sel: '.pz-board' }, kicker: '광장 › 마을 게시판', title: '📢 공지사항', body: ['누구나 쓰기 · 볼 사람 (전체 / 조 / 개인) · "이 날까지 꼭 확인"', '사진 · 파일 첨부 · 👀 누가 확인했는지', '관리자: 🔗 기능 연결 → 보는 사람 화면의 그 페이지로 바로 가기'] },
  { id: 'plaza-vote', section: C8, page: 'plaza', target: { sel: '.pz-board' }, kicker: '광장 › 마을 게시판', title: '🗳 투표 · 📝 설문', body: ['익명 · 여러 개 고르기 · 보기 더하기 · 마감 시간', '설문: 객관식 · 주관식 질문 여러 개', '참여할 사람에게는 주간 할일 게시판 칸에'] },
  { id: 'plaza-game', section: C8, page: 'plaza', target: { sel: '.pz-board' }, kicker: '광장 › 마을 게시판', title: '🎮 게임', body: ['🎡 돌림판 · 🪜 사다리 (각자 캐릭터가 타고 내려가요) · 🎁 당첨뽑기', '🔗 결과 공유하기 → 받은 사람도 같은 결과를 다시 봐요'] },
  { id: 'plaza-king', section: C8, page: 'plaza', target: { sel: '.pz-statue' }, kicker: '광장 › 동상', title: '🏆 이번달 개근왕', body: ['이번 달 출근 ~ 퇴근 시간 합 1등 (시차 · 반차 · 점심 12~13시 빼고 · 출장 · 훈련은 안 침)', '이름을 누르면 날마다 몇 시간 일했는지 달력으로', '광장은 모두에게 열려 있어요 (무역사무 · 팀장님 · 이사님도)'] },
  { id: 'plaza-wh', section: C8, page: 'plaza', target: { sel: '.pz-wh' }, kicker: '광장 › 물류센터', title: '패킹 중인 주문 · 출고 예정', body: ['상자 = 지금 관리부에서 패킹 중인 주문 (금액이 클수록 큰 상자)', '🚚 트럭에 올려 보면 출고 예정 목록'] },

  // ───────── 3. 주간 할일
  { id: 'todos', section: C2, page: 'todos', kicker: '주간 할일', title: '조원끼리 할일 기록', body: ['업체별 · 담당자별 · 마감순으로 보기', '끝날 때까지 매주 자동으로 따라와요 (시트 복사 필요 없음)', '위 카드: 사람마다 남은 할일 · 기한 지남 · 오늘 · 내일'] },
  { id: 'todos-board', section: C2, page: 'todos', target: { sel: '.nt-todo' }, kicker: '주간 할일', title: '📋 게시판 칸', body: ['확인 안 한 공지 · 참여 안 한 투표가 내 할일로', '열어서 "확인했어요" / 투표하면 완료'], note: 'top' },
  { id: 'todos-auto', section: C2, page: 'todos', kicker: '주간 할일', title: '자동으로 들어오는 할일', body: ['· 로열티 업체: 1일이 낀 주 월요일에 "N월 로열티 받기"', '· 보고방에서 팀장님 · 이사님 확인이 필요한 보고'] },

  // ───────── 4. 주문 관리
  { id: 'orders', section: C3, page: 'orders', ls: { 'gd:ordersTab': 'list' }, kicker: '주문 관리 › 📋 주문 리스트', title: '주문을 출고까지 추적', body: ['실주문 → ERP 등록 → 입고처리 → 인보이스 → 출고', '위 숫자를 누르면 그 단계가 안 된 주문만'] },
  { id: 'orders-erp', section: C3, page: 'orders', ls: { 'gd:ordersTab': 'list' }, kicker: '주문 관리', title: 'ERP 에서 자동으로', body: ['· 새 주문: 업체 매장코드로 ERP 주문을 자동 등록 (NEW 표시 · 실주문 · ERP 등록 자동 체크)', '· 금액: 평일 30분마다 예정 금액 → 출고승인되면 출고 금액으로', '· ↻ 주문 불러오기: 지금 바로'] },
  { id: 'orders-menu', fresh: true, section: C3, page: 'orders', ls: { 'gd:ordersTab': 'list' }, kicker: '주문 관리', title: '줄 옆 ⋯ 메뉴', body: ['표 오른쪽 바깥 ⋯ 를 누르면', '· 🚚 출고 관리에서 보기 → 그 주문이 반짝이며 바로', '· 묶음 · 취소 등 (수동 완료는 없어졌어요 — 출고되면 자동 완료)'] },
  { id: 'orders-invoice', fresh: true, section: C3, page: 'orders', ls: { 'gd:ordersTab': 'list' }, kicker: '주문 관리', title: '🧾 인보이스 번호', body: ['인보이스 칸을 체크하면 번호 적는 창 — 규칙대로 미리 채워져요 (GSK.AMD.260501 · 여러 날이면 CSK.260918-1030)', '묶음이면 묶음 하나에 하나 · 묶음 주문 모두 체크', '⋯ › 🔍 ERP 내역 보기에서 ✏️ 수정 · 클레임 목록 · Bank Note 에 같이 보여요'] },
  { id: 'orders-bundle', section: C3, page: 'orders', ls: { 'gd:ordersTab': 'list' }, kicker: '주문 관리', title: '묶음 주문 (컨테이너)', body: ['여러 주문을 한 컨테이너로 묶어서 금액 합계 · 관리부 출고일을 같이', '묶음 색으로 한눈에 구분'] },
  { id: 'orders-pack', section: C3, page: 'orders', ls: { 'gd:ordersTab': 'pack' }, target: { sel: '.pb-board' }, kicker: '주문 관리 › 📦 관리부 패킹', title: '관리부 패킹 2주 보드', body: ['날마다 패킹 중인 양 · 그날 패킹 완료 · ★ 관리부 출고 · ○ 토요일 팔렛트 작업', '날짜 칸을 누르면 무엇을 패킹하는지', '🔍 검색: 주문 · 업체 · 매장코드 · 수출번호 · 주문일'], note: 'bottom' },
  { id: 'orders-gantt', section: C3, page: 'orders', ls: { 'gd:ordersTab': 'pack' }, target: { sel: '.card.pg' }, kicker: '주문 관리 › 📦 관리부 패킹', title: '업체별 일정', body: ['업체 + 실주문 일자마다 한 줄 · 막대는 패킹 완료일에서 끝', '순서: ⚠ 지연 → 오늘 패킹 중 (빨리 끝나는 순) → 나중 시작 → 끝난 곳', '패킹 중 목록은 1조 → 2조 → 3조 순'], note: 'top' },
  { id: 'orders-packapi', section: C3, page: 'orders', ls: { 'gd:ordersTab': 'pack' }, kicker: '주문 관리 › 📦 관리부 패킹', title: '관리부 상태 자동 확인', body: ['회사 API 로 평일 9~19시 · 토요일 9~15시 1시간마다: 패킹리스트 등록 · 팔렛트 작업 · 포장 방식', '· 패킹리스트가 처음 Y 가 된 날 = 패킹 완료일 · ⚠ 지연 +N일', '· 주문마다 ↻ 이 주문 불러오기 (지금 바로)', '· 박스 포장은 "팔렛트 작업 불필요"'] },
  { id: 'orders-pallet', fresh: true, section: C3, page: 'orders', ls: { 'gd:ordersTab': 'pack' }, kicker: '주문 관리 › 📦 관리부 패킹', title: '✓ 팔렛트 완료', body: ['토요일 팔렛트 작업이 끝나면 누구나 ✓ 팔렛트 완료 (노란색)', '날짜는 기본 오늘 · 고칠 수 있어요 · 날짜 옆 버튼으로 한 번에', '끝난 업체는 원이 꽉 채워져요 (팝업 안에서도)'] },
  { id: 'orders-open', fresh: true, section: C3, page: 'orders', ls: { 'gd:ordersTab': 'open' }, kicker: '주문 관리 › 🏪 오픈주문관리', title: '새 매장 오픈 주문 챙기기', body: ['매장 설정의 지점 목록에서 고르거나 직접 만들기', '항목마다 (기본 항목 + 아크릴장 · 샘플 · 매대는 선택) 넓은 칸을 누르면 주문 연결', '"추가 + 주문 연결" 로 항목을 만들면서 바로'] },
  { id: 'orders-open-multi', fresh: true, section: C3, page: 'orders', ls: { 'gd:ordersTab': 'open' }, kicker: '주문 관리 › 🏪 오픈주문관리', title: '여러 매장을 한 표로', body: ['매장을 여러 개 고르면 항목 = 줄 · 매장 = 칸', '🔗 합쳐서 연결: 주문 하나를 여러 매장에 (띠로 이어져 보여요)', '업체를 공유받은 조도 같이 보고 고쳐요'] },

  // ───────── 5. 출고 관리
  { id: 'ship', section: C4, page: 'shipping', kicker: '출고 관리', title: '출고 일정 · 서류 · 입금', body: ['📋 목록 / 📅 달력으로 보기', 'DOC · CARGO · ETD · ETA · ON BOARD 날짜', '결재서류가 끝나면 "완료"로'] },
  { id: 'ship-detail', section: C4, page: 'shipping', kicker: '출고 관리', title: '한 건 자세히', body: ['· ON BOARD 는 ETD 를 따라가고, 바뀌면 (딜레이 +N일)', '· 외화정리 · 수출면장 · 입금 · 클레임 연결', '· 📜 기록: 누가 언제 무엇을 바꿨는지', '· 구매확인서 업체는 외화 · 면장 · ON BOARD 칸이 없어요'] },
  { id: 'ship-bank', fresh: true, section: C4, page: 'shipping', click: 'button.sh-title', note: 'right', kicker: '출고 관리 › 한 건 자세히', title: '🏦 Bank Note · 📄 Claim Note', body: ['클레임 연결 옆 📄 Claim Note → 그 Credit Note 미리보기', '🏦 Bank Note: 이번 출고 금액 − 연결한 클레임 = 받을 금액 (COMMERCIAL INVOICE)', '인보이스 번호는 주문 관리에서 불러옴 (없으면 업체약자.매장약자.주문일 규칙대로) · 업체별 To 기억 · 🖨 PDF'] },
  { id: 'ship-co', fresh: true, section: C4, page: 'shipping', kicker: '출고 관리', title: 'C/O (원산지증명) 칸', body: ['ON BOARD 뒤에 C/O 칸 — C/O 가 필요한 업체가 보일 때만', '필요 없는 업체는 "–"', '업체별 C/O 필요 여부는 설정 › 매장 설정 ⚙ 업체 설정 창에서'] },

  // ───────── 6. 클레임
  { id: 'claims', section: C5, page: 'claims', ls: { 'gd:claimTab': 'link' }, kicker: '클레임 › 🔗 연결하기', title: '주문 정보를 끌어와 클레임 기록', body: ['주문 관리의 패킹 금액(원화 · 외화)을 그대로', '묶음 · 주문 여러 개를 한 클레임으로 (체크해서 불러오기 · 금액 합계)', '클레임 금액 · 서류 · 환급 완료 · 출고 관리와 연결'] },
  { id: 'claims-cn', fresh: true, section: C5, page: 'claims', ls: { 'gd:claimTab': 'write' }, kicker: '클레임 › ✍️ Claim Note', title: 'Credit Note 만들기', body: ['주문(묶음)을 고르면 회사 API 주문 상세에서 단가를 자동으로', 'Shortage · Defective · Excess 코드를 한꺼번에 붙여 넣기 · 제품명은 한글명 자동', '수량 · 단가 등은 엑셀에서 세로로 복사해 붙여 넣으면 아래로 차례로'] },
  { id: 'claims-cn2', fresh: true, section: C5, page: 'claims', ls: { 'gd:claimTab': 'write' }, scroll: 'bottom', note: 'top', kicker: '클레임 › ✍️ Claim Note', title: '계산 · 저장 · 엑셀', body: ['Total = Shortage + Defective − Excess (판매·사용이면 30% 할인 → 70% 차감 · 폐기면 차감 없음)', '💾 저장 → 연결하기에 클레임으로 (기존 클레임에 붙이기도) · 파일 칸에 📄 Credit Note', '목록에서 누르면 미리보기 → 📥 엑셀 (보내는 양식 그대로) · ✏️ 수정'] },

  // ───────── 7. 보고방
  { id: 'reports', section: C6, page: 'reports', kicker: '📑 보고방', title: '팀장님 · 이사님께 보고', body: ['보고 올리기 · 확인 체크 · 답글 · 이모지 반응', '새 답변은 빨간 점 + 알림'] },
  { id: 'reports-share', section: C6, page: 'reports', kicker: '📑 보고방', title: '같이 볼 사람 · 읽음', body: ['· 🔗 같이 볼 사람: 다른 조 · 무역사무 사람을 넣으면 그 조에도 보이고 알림', '· 👀 읽음: 모든 글 · 답글에 숫자 (누르면 누가 읽었는지)'] },
  { id: 'reports-unread', fresh: true, section: C6, page: 'reports', target: { sel: '.rp-unread' }, kicker: '📑 보고방', title: '확인 안 한 것만 보기', body: ['📕 확인 안 한 보고 · 💬 확인 안 한 댓글 (최근 30일) — 누르면 그것만', '열어 본 보고는 필터를 바꿀 때까지 남아 있어요'], note: 'bottom' },

  // ───────── 8. 무역사무요청
  { id: 'requests', section: C7, page: 'requests', kicker: '📨 무역사무요청', title: '무역사무팀에 업무 요청', body: ['요청 · 진행 상태 · 처리 예상일 · 댓글', '주문 · 클레임을 연결해서 무역사무팀이 바로 확인'] },


  // ───────── 9. 도구함
  { id: 'tools', section: C9, page: 'home', stay: true, target: { sel: '.profile.tools', open: true }, kicker: '🧰 도구함', title: '오른쪽 위 도구함', body: ['출장신청서 · 계약서 · 업무협조전', '🌐 제품번역은 관리자만 보여요'] },
  { id: 'translate', section: C9, page: 'translate', kicker: '도구함 › 🌐 제품번역 (관리자)', title: '빈 칸 제품 자동 번역 · 분류', body: ['영문명 · 수출 분류가 빈 제품을 회사 API 에서 (자동 불러오기는 지금 잠시 멈춤)', '사전으로 번역 (모두 같이 키움) · 분류 자동 추천 · 🧸 캐릭터 태그', '"00용" → "for 00" · 여러 단어 사전도 통째로'] },
  { id: 'trip', section: C9, page: 'trip', kicker: '도구함 › ✈️ 출장신청서', title: '출장비 정리 + 대체휴가', body: ['출장비 · 교통비 기록 → A4 신청서 · 영수증 정리 프린트', '🌴 대체휴가 신청서도 여기서'] },
  { id: 'coop', section: C9, page: 'coop', kicker: '도구함 › 🤝 업무협조전', title: '업무협조전 4가지 틀', body: ['패킹 요청 · 입고 안내 · 전산 입고 · 출고 요청', '📥 주문 불러오기 → 빈칸이 채워지고 오른쪽 글을 복사해서 ERP 에'] },
  { id: 'contract', section: C9, page: 'contract', kicker: '도구함 › 📄 계약서', title: '계약서 모아 두고 찾기', body: ['조항 · 업체로 검색 (같은 뜻 말도 같이)', '무역사무 · 관리자'] },

  // ───────── 10. 내 계정 · 설정
  { id: 'profile', section: C10, page: 'home', stay: true, target: { sel: '.profile:not(.tools)', open: true }, kicker: '👤 내 계정', title: '오른쪽 위 동그라미', body: ['전도금 · 설정 · 로그아웃'] },
  { id: 'petty', section: C10, page: 'petty', kicker: '내 계정 › 💰 전도금', title: '전도금 수합', body: ['1~15일 / 16일~말일 각자 기록 · 영수증 사진', '외화는 그날 환율로 원화 · 담당자는 [관리] 탭에서 모아 프린트'] },
  { id: 'set-gen', section: C10, page: 'settings', ls: { 'gd:settingsTab': 'general' }, kicker: '내 계정 › ⚙️ 설정', title: '⚙️ 일반 설정 (모든 조원)', body: ['위에서부터: 🔔 알림 · 🔑 비밀번호 · 담당자 · 내 달력 · 업체 관리 · 업체 공유 · 🏬 매장 설정 · 데이터', '고친 것은 바로 저장 — 우리 조 사람 모두에게 같이 보여요 (알림 · 내 달력 · 비밀번호는 나만)', '관리자는 위 "👤 일반 유저" 버튼으로 조원 화면을 그대로 볼 수 있어요'] },
  { id: 'set-push', fresh: true, section: C10, page: 'settings', ls: { 'gd:settingsTab': 'general' }, target: { sel: 'h2', text: '알림', closest: 'section' }, kicker: '설정 › 🔔 알림', title: '휴대폰 · 노트북 알림 켜기', body: ['기기마다 따로 켜요 (휴대폰 · 노트북 둘 다 받고 싶으면 둘 다)', '보고방 새 보고 · 내 글에 답글 · 반응 · 공지 · 쪽지 · 전도금 마감 전날 · 우리 조 상태 메시지', '알림을 누르면 그 페이지로 바로 · 아이폰은 사파리 › 홈 화면에 추가한 앱에서 켜요'], note: 'left' },
  { id: 'set-pw', fresh: true, section: C10, page: 'settings', ls: { 'gd:settingsTab': 'general' }, target: { sel: 'h2', text: '비밀번호', closest: 'section' }, kicker: '설정 › 🔑 비밀번호', title: '비밀번호 바꾸기', body: ['지금 비밀번호 → 새 비밀번호 (6자 이상) 두 번 → 바꾸기', '처음 받은 비밀번호는 꼭 바꿔 주세요'], note: 'left' },
  { id: 'set-members', fresh: true, section: C10, page: 'settings', ls: { 'gd:settingsTab': 'general' }, target: { sel: 'h2', text: '담당자', closest: 'section' }, kicker: '설정 › 담당자', title: '우리 조 담당자', body: ['이름 · 색 · 순서 = 주간 할일 · 홈 출퇴근 등 어디서나 쓰는 사람 목록', '로그인 이메일을 연결하면 그 사람의 "본인 카드" (내 할일 · 광장 내 집)', 'mem 이름 = mem 근태의 이름 (출퇴근 · 휴가 · 개근왕이 자동으로)'], note: 'left' },
  { id: 'set-mycal', fresh: true, section: C10, page: 'settings', ls: { 'gd:settingsTab': 'general' }, target: { sel: 'h2', text: '내 달력', closest: 'section' }, kicker: '설정 › 내 달력', title: '내 구글 캘린더 붙이기', body: ['구글 캘린더 → 설정 → 그 캘린더 → 캘린더 통합 → iCal 비공개 주소를 붙여 넣기', '홈 📅 달력에 나만 보여요 (다른 사람에게는 안 보임)'], note: 'left' },
  { id: 'set-co', section: C10, page: 'settings', ls: { 'gd:settingsTab': 'general' }, target: { sel: 'h2', text: '업체 관리', closest: 'section' }, kicker: '설정', title: '업체 관리 · 매장 설정', body: ['업체 · 나라 · 통화 · 매장코드 · 로열티', '매장코드를 넣으면 ERP 주문 · 매장 정보가 자동으로 (직수출 / 구매확인서)', '업체 / 그외 탭 — 그외 업체는 시계 · 매출 · 매장 설정에서 빠져요', 'C/O 필요 여부는 매장 설정 ⚙ 업체 설정 창에서'], note: 'left' },
  { id: 'set-share', fresh: true, section: C10, page: 'settings', ls: { 'gd:settingsTab': 'general' }, target: { sel: 'h2', text: '업체 공유', closest: 'section' }, kicker: '설정 › 🔗 업체 공유', title: '우리 조 업체를 다른 조와 같이', body: ['기간을 정해 공유 요청 → 받는 조가 승인하면 시작 (요청 알림)', '그동안 그 조도 주간 할일 · 주문 · 출고 · 클레임 · 오픈주문을 같이 보고 고침', '끝나기 3일 전 연장할지 물어봄 · 끝나면 받은 조 담당자는 비고에 "담당: 이름(N조)" 로'], note: 'left' },
  { id: 'set-store', fresh: true, section: C10, page: 'settings', ls: { 'gd:settingsTab': 'general' }, target: { sel: 'h2', text: '매장 설정', closest: 'section' }, kicker: '설정 › 🏬 매장 설정', title: '업체 · 지점별 설정', body: ['지점 목록은 ERP 거래처 정보에서 자동 (매장코드 앞 4자리) · 지점마다 약자 · 평수', '업체 약자 (인보이스 번호 앞): ERP 에서 자동 · 고치면 고친 값 · 옆에 불러온 상태', '⚙ 업체 설정: 🟨 로열티 · 🟩 판매 데이터 · 통화 · C/O 필요 여부'], note: 'left' },
  { id: 'set-data', fresh: true, section: C10, page: 'settings', ls: { 'gd:settingsTab': 'general' }, target: { sel: 'h2', text: '데이터', closest: 'section' }, kicker: '설정 › 데이터', title: '백업', body: ['백업 다운로드 (JSON): 우리 조 데이터를 파일로', '백업 가져오기는 덮어쓰기라 조심 — 필요할 때만'], note: 'left' },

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
const KNOWN = 'gd:guideKnown'; // 선택을 저장할 때 있던 장들 — 그 뒤에 새로 넣은 장은 저장한 선택이 있어도 보임
/** 저장해 둔 선택 (없으면 null = 전부) · 저장한 뒤에 새로 생긴 장은 들어감 */
export function readGuidePick(): string[] | null {
  try {
    const v = localStorage.getItem(PICK);
    if (!v) return null;
    const pick = JSON.parse(v) as string[];
    const k = localStorage.getItem(KNOWN);
    const known = k ? new Set(JSON.parse(k) as string[]) : null;
    // 예전 저장 (알던 장 목록 없음): fresh 표시한 장이 새 장
    const added = GUIDE_DECK.filter((s) => (known ? !known.has(s.id) : s.fresh)).map((s) => s.id);
    return [...new Set([...pick, ...added])];
  } catch {
    return null;
  }
}
export function saveGuidePick(ids: string[] | null) {
  try {
    if (ids === null) localStorage.removeItem(PICK);
    else {
      localStorage.setItem(PICK, JSON.stringify(ids));
      localStorage.setItem(KNOWN, JSON.stringify(GUIDE_DECK.map((s) => s.id)));
    }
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

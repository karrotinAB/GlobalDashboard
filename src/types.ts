export interface Member {
  id: string;
  name: string;
  color: string; // 담당자 색
  order: number;
  character?: string; // public/characters 안 파일 이름 (예: c05)
  email?: string; // 이 카드 주인의 로그인 이메일 (본인만 말풍선·캐릭터를 바꿀 수 있음)
  memName?: string; // mem 에 표시되는 이름 (비워두면 이름 끝글자로 찾음: '길동' → '홍길동')
  status?: string; // 상태메시지
  clocks?: ClockPick[]; // 홈 화면에 보일 시계 (본인이 고름, 없으면 업체 나라들)
  team?: string; // 무역사무 화면에서 여러 조 담당자를 같이 읽을 때 붙는 조 (저장 안 함)
}

export interface ClockPick {
  tz: string; // IANA 시간대
  label: string; // 시계 이름 (예: 몽골)
  code?: string; // 공휴일 나라 코드 (나라로 추가했을 때)
}

export interface Company {
  id: string;
  name: string; // 예: 몽골 (SJNET)
  country: string; // 시계 라벨용 예: 몽골
  timezone?: string; // IANA 타임존 예: Asia/Ulaanbaatar
  storeCodes?: string[]; // ERP 매장코드 앞 4자리 (STORE_CODE). 새 주문이 들어오면 이 업체 주문 관리에 자동 등록
  salesCurrency?: string; // 판매 데이터 통화 (MNT 등) — 로열티를 판매일 ECOS 환율로 원화·달러 환산
  royalty?: boolean;
  royaltyErp?: boolean; // ERP 출고율 정책 '프랜차이즈 출고율' 로 로열티를 한 번 켜 줬음 (그 뒤에 끄면 그대로 둠)
  royaltyFx?: 'monthEnd'; // 로열티 환율: 없음 = 판매일마다 그날 환율 · 'monthEnd' = 그 달 말일 환율 하나로 (주말·공휴일이면 그 전 영업일)
  royaltyFxFrom?: string; // 위 환율 방식을 쓰기 시작한 달 YYYY-MM (그 전 달은 다른 방식) · 없으면 늘
  royaltyFrom?: string; // 로열티 받기 시작한 달 YYYY-MM (그 전 달은 로열티 0) // 로열티 매장: 월 판매 합계의 5% 를 받음 (수출매출 ③)
  salesOn?: boolean; // 판매 데이터 수집 중 (설정 > 매장 설정에서 켬) — 켠 업체만 수집·홈에 보임
  orderNameByStore?: boolean; // (예전) = orderNameMode 'abbr'
  orderNameMode?: 'abbr' | 'storeName'; // 주문 관리: 자동 이름(ERP 번호 · 새 주문) 대신 매장 약자 / 매장명(회사 API STORE_NAME) — 관리자 설정
  invoiceCode?: string; // 인보이스 번호 앞 업체 약자 (예: GSK) — ERP 거래처 정보 STORE_NICK_NAME 에서 자동 · 설정 › 매장 설정에서 고침
  invoiceCodeAuto?: string; // 자동으로 넣은 값 (같으면 ERP 값이 바뀔 때 따라감 · 직접 고치면 그대로)
  storeAbbr?: Record<string, string>; // 지점(STORE_ID)별 판매 API 약자 (자동으로 불러온 이름이 약자가 아닐 때 직접)
  storeAreas?: Record<string, number>; // 지점(STORE_ID)별 평수 — 판매 데이터의 평당 금액용 (설정에서 입력)
  team?: string; // 팀장님·이사님 화면에서 조 업체를 같이 보여줄 때 붙는 조 (저장 안 함)
  color?: string;
  order: number;
  memo?: string; // 업체 메모 (주간 할일 화면 업체 이름 옆, 첫 줄만 보임)
  memoUpdatedAt?: string;
  memoUpdatedBy?: string;
  kind?: 'other'; // 구분: 없음 = 업체 (시계 · 수출 통화 · 판매/수출) · 'other' = 그외 (주문 관리 등에만, 시계 · 판매 · 수출 · 매장 설정엔 안 나옴)
  exportForm?: string; // 수출 형태 (거래처 정보 EXPORT_FORM_GUBN: 직수출 / 구매확인서) — 매장 설정에서 자동. 구매확인서면 수출 통화 기본 KRW
  openSections?: { kind: string; label: string; optional?: boolean }[]; // 🏪 오픈주문관리: 이 업체 매장을 만들 때 들어갈 항목 · 순서 · 지울 수 있는지 (없으면 기본)
  coRequired?: boolean; // C/O (원산지증명서) 필요한 업체 — 출고 관리에 C/O 칸
  coType?: '특혜' | '비특혜'; // C/O 종류 — 출고 관리 C/O 칸에 마우스를 올리면 보임
  erpCurrency?: boolean; // 새 업체: 수출 통화를 ERP 거래처 정보 CURRENCY 에서 자동 (직접 고르면 꺼짐) — 예전 업체는 안 붙음 (설정해 둔 그대로)
  exportCurrencyPrev?: { cur: string; until: string }[]; // 수출 통화가 바뀐 업체: until(YYYY-MM) 달 '전'까지는 cur (그 달부터 exportCurrency) — 주문일 기준
  exportCurrency?: string; // 수출 외화 통화 (없으면 USD). USD 가 아니면 화면에는 USD 로 바꿔서 보여주고 원래 외화는 아래 작게
}

/** 이사님 할일 종류 */
export type TaskKind = 'urgent' | 'short' | 'medium' | 'long' | 'personal';

export interface Task {
  id: string;
  companyId: string | null;
  title: string;
  assigneeIds: string[];
  dueDate?: string; // YYYY-MM-DD
  dueText?: string; // "9/20 이후 (오픈 이후)" 같은 자유 텍스트
  done: boolean;
  doneAt?: string; // YYYY-MM-DD
  note?: string;
  important?: boolean;
  repeat?: boolean; // 🔁 매일 반복: 완료해도 다음 날 다시 '안 함'으로 (완료는 그날만)
  num?: string; // 직접 정한 번호 (예: 1-1). 없으면 업체 안에서 자동 번호
  orderId?: string; // 연결한 주문 (비고 끝 ↗ 로 주문 관리의 그 주문으로)
  bundleId?: string; // 연결한 주문 묶음 (↗ 로 그 묶음으로)
  reportId?: string; // 보고방 보고 (팀장님·이사님 '보고 확인하기' 할일)
  reportTeam?: string;
  linkedReportId?: string; // 직접 연결한 보고방 보고 (📑↗ 로 그 보고로)
  emoji?: string; // 이사님 할일: 맨 앞 이모티콘 (나라 국기 · 🧠 …)
  mktId?: string; // 📣 마케팅 달력 일정에서 자동으로 만든 할일 (서버가 제목 · 날짜 · 업로드 완료를 맞춤)
  kind?: TaskKind; // 이사님 할일: 종류
  order: number;
  createdAt: string; // YYYY-MM-DD
}

export interface Order {
  id: string;
  companyId: string | null;
  name: string;
  realOrder: boolean; // 실주문 여부
  erp: boolean; // ERP 등록 여부
  inbound: boolean; // 입고처리 여부
  shipped: boolean; // 출고 여부
  invoice: boolean; // 인보이스 제작 여부
  skipSteps?: string[]; // 이 주문은 필요 없는 단계 (오른쪽 클릭으로 ✕) — 체크한 것처럼 할 일 · 빠진 단계에서 빠짐
  storeCode?: string; // 주문넣은 매장코드
  orderDate?: string; // 주문넣은 일자
  // ↓ 관리부 패킹 상태 (회사 API getExportPackingData — 서버가 30분마다 채움 · functions/packStatus.js)
  packInbound?: boolean; // 패킹 후 입고 (바로 출고 안 하고 창고에 넣음) — 패킹 확인돼도 날짜는 써 둔 날 · 관리부 패킹 달력엔 '입고' 로
  packCoopDone?: boolean; // 홈 › 지금 할일 '패킹 업무협조전 쓰기' 완료 (홈에서 ✓ 누름)
  packListDone?: boolean; // 패킹리스트 등록여부 = 패킹 완료 (안 됐는데 패킹완료일이 지나면 '지연')
  packListAt?: string; // 등록된 날 (API 가 주면)
  finalApproved?: boolean; // 최종승인 여부 = 팔렛트 작업 완료 (토요일 팔렛트 원을 채움)
  finalApprovedAt?: string;
  boxCount?: number; // 패킹스케줄: 박스 수 (모두 적을 수 있음)
  schedNote?: string; // 패킹스케줄: 비고 (모두 적을 수 있음)
  palletQty?: number; // 패킹스케줄: 팔렛트 수량 (0.3 처럼)
  palletDoneOn?: string; // 팔렛트 작업 완료일을 무역사무 · 관리자가 직접 넣은 것 (API 가 '작업 전' 이어도 완료로)
  packDoneOn?: string; // 관리자가 고친 실제 패킹 완료일 (자동 날짜보다 먼저)
  packListSeenAt?: string; // 처음 볼 때부터 등록돼 있던 주문: 처음 본 날 (늦어도 이날까지 끝남)
  packingRequest?: string; // 포장 방식: '팔레트' · '박스중량' … (박스면 팔렛트 작업 없음)
  packSyncedAt?: string;
  acceptDate?: string; // 주문접수일 (관리부로 실제 들어간 날 · 없으면 = 주문일자) — 관리부 패킹 달력
  packing?: string; // 패킹 완료일 (자유 텍스트)
  shipFrom?: string; // 출고 장소
  note?: string;
  closed?: boolean; // 수동 완료 처리 (출고/인보이스가 필요 없는 건 등)
  amountKRW?: number; // 원화 총 금액
  amountForeign?: number; // 외화 총 금액 ($)
  // ↓ ERP API 자동 채우기 (서버 함수 functions/ 가 씀)
  erpArchive?: boolean; // ERP 채우기로 넣은 지난 주문 (다 출고됨 — 금액 자동 갱신 안 함)
  autoImported?: boolean;
  shipDate?: string; // 출고일 (묶음 아닌 주문 · 묶음이면 묶음 출고일)
  autoName?: string; // 자동으로 붙인 이름 (이 이름 그대로면 NEW 표시)
  autoNamed?: string; // 사이트가 자동으로 바꿔 둔 이름 (매장 약자 · 매장명) — 이 이름 그대로면 설정을 바꿀 때 다시 바꿈 // ERP 에서 새 주문으로 자동 등록됨
  amountSource?: 'manual' | 'api-order' | 'api-outbound'; // 금액을 누가 채웠는지 (manual 이면 API 가 안 건드림)
  expNo?: string; // ERP 수출 주문번호 EXP_NO
  fxCode?: string; // 외화 통화 (USD 등)
  outStatus?: 'pending' | 'partial' | 'approved'; // 출고승인 상태
  outDate?: string; // 출고일 (출고승인)
  apiSyncedAt?: string;
  outRows?: { date: string | null; status: string; k: number | null; f: number | null }[]; // API 2 줄별 내역 (확인용)
  planKRW?: number; // API 1 예정 금액 (확인용)
  planForeign?: number;
  manualKRW?: number | null; // ERP 에 주문이 생기기 전 직접 써 둔 금액 (ERP 금액으로 바뀌면서 남김)
  manualForeign?: number | null;
  invoiceNo?: string; // 인보이스 번호 (묶음이 아닐 때 — 묶음이면 bundle.invoiceNo)
  bundle?: OrderBundle; // 같이 출고되는 묶음
  ship?: ShipInfo; // 출고 관리 (묶음 아닌 주문)
  sort?: number; // 직접 옮긴 순서 (클수록 위). 없으면 주문일자 순
  createdAt: string;
}

export interface OrderBundle {
  id: string;
  color: string;
  name?: string; // 예: 4번째 컨테이너
  shipDate?: string; // 묶음 출고일 (YYYY-MM-DD) — 묶음 머리줄에서 씀
  ship?: ShipInfo; // 출고 관리 (묶음 안 주문 모두에 같이 저장)
  invoiceNo?: string; // 인보이스 번호 (묶음 하나에 하나 — 주문 관리 '인보이스' 체크할 때 적음)
}

/** 출고 관리: 묶음(또는 묶음 아닌 주문) 하나의 출고 진행 — 관리부출고 날짜는 주문 관리 '출고일'(shipDate) */
export interface ShipInfo {
  docCls?: string; // DOC CLS (YYYY-MM-DD)
  cargoCls?: string; // CARGO CLS
  docClsTime?: string; // DOC CLS 시간 (00~23시)
  cargoClsTime?: string; // CARGO CLS 시간
  etd?: string;
  eta?: string;
  etdPort?: string; // ETD [항구] — 예: Busan
  etaPort?: string; // ETA [항구] — 예: Xingang
  calLabel?: string; // 달력에 쓰는 묶음 이름 (없으면 묶음 이름 앞 5글자) — 달력에서 고침
  files?: Partial<Record<'fx' | 'license' | 'truck' | 'out' | 'closeOut' | 'papers', RequestFile[]>>;
  claimIds?: string[]; // 연결한 클레임 (그 조 클레임) — 입금 받아야 하는 금액 = 패킹 승인 − 클레임 // 단계별 링크 · 사진 · 파일 (무역사무가 올림)
  received?: number; // 실제 입금 받은 금액 (그 업체 수출 통화)
  receivedMemo?: string;
  fx?: boolean; // 외화정리
  fxDate?: string; // 외화정리 칸 아래 날짜 = 실제 입금일 (외화정리한 날 아님)
  license?: boolean; // 수출면장
  truck?: boolean; // 배차
  onBoard?: boolean; // ON BOARD
  onBoardDate?: string; // ON BOARD 날짜 (쓰면 ON BOARD 완료)
  co?: boolean; // C/O (원산지증명서) — C/O 필요한 업체만
  closeOut?: boolean; // 출고마감
  papers?: boolean; // 결재서류
  log?: ShipLog[]; // 누가 뭘 바꿨는지 (최근 200개) — 상세 창 '📜 기록'
  bankNote?: { date?: string; invoiceNo?: string; labels?: Record<string, string> }; // 🏦 Bank Note: 날짜 · 인보이스 번호 · 클레임 줄 이름
}
export interface ShipLog {
  at: string; // ISO
  by: string; // 이름 (없으면 이메일 앞부분)
  role?: string; // 조원 · 무역사무 …
  what: string; // 'ON BOARD ✓' · '실제 입금 $1,000' …
  admin?: boolean; // 관리자에게만 보이는 줄 (무역사무가 묶기 · 묶음 이름 바꾸기 · 빼기)
}

/** 주문 완료 기준: 출고(마지막 단계)에 체크, 또는 수동으로 완료 처리 */
/** 이 주문에서 '필요 없음(✕)' 으로 둔 단계인가 */
export const stepSkipped = (o: Pick<Order, 'skipSteps'>, k: string) => !!o.skipSteps?.includes(k);
/** 단계가 끝났나: 체크했거나 필요 없음(✕) */
export const stepOk = (o: Order, k: OrderStepKey) => !!o[k] || stepSkipped(o, k);

export function isOrderDone(o: Order): boolean {
  return !!o.closed || o.shipped;
}

/** mem(근태 사이트) 부서 근태 현황에서 가져온 하루 기록. id = `${date}_${memberId}` */
export interface Attendance {
  id: string;
  memberId: string;
  date: string; // YYYY-MM-DD
  status: string; // 근무 / 연차 / 출장 / 대체휴가 ...
  start?: string; // 출근 HH:MM
  end?: string; // 퇴근 예정 HH:MM (출근 태그 기준)
  planEnd?: string; // 시차·반차로 앞당겨지기 전 원래 퇴근 (화면 계산용, 저장 안 함)
  period?: string; // 휴가·출장 기간 텍스트 (예: 26.11.09~26.11.24)
  source?: 'mem';
  updatedAt?: string;
}

/** 클레임: 묶음 또는 개별 주문 기준. 패킹금액은 원래 주문 금액에서 자동으로 가져옴 (직접 고칠 수도 있음) */
export interface ClaimFile {
  name: string;
  url: string;
  path?: string; // Storage 에 올린 파일이면 경로 (지울 때 씀). 링크면 없음
}

export interface Claim {
  id: string;
  companyId: string | null;
  source: 'bundle' | 'order' | 'manual' | 'multi'; // multi = 묶음 · 주문 여러 개를 한 클레임으로 (sourceIds)
  sourceIds?: string[]; // multi: 'b:묶음id' · 'o:주문id'
  sourceId?: string; // 묶음 id 또는 주문 id
  title: string; // 묶음 이름 / 주문명 (가져온 뒤 고칠 수 있음)
  currency: string; // 'KRW' · 통화 코드 (USD · JPY …) · 예전 기록 'FOREIGN' = 업체 수출 통화
  packingOverride?: number; // 직접 쓴 패킹금액 (없으면 주문에서 자동)
  claimAmount?: number;
  shipDate?: string; // 출고날짜 YYYY-MM-DD
  docDone: boolean; // 서류작성
  refunded: boolean; // 환급 완료
  files?: ClaimFile[];
  note?: string;
  sort?: number;
  createdAt: string;
}

/** 팀 공용 설정 (관리자만 바꿈). id = 'home' */
export interface ConfigDoc {
  id: string;
  showUrgent?: boolean; // 홈: 급한 일
  showPipeline?: boolean; // 홈: 진행중 주문 단계
  // id = 'apiSync': 서버 함수가 남기는 마지막 금액 갱신 결과
  checked?: number;
  updated?: number;
  errors?: string[];
  at?: string;
  // id = 'myCompanies': 팀장님·이사님 '내 담당' 업체 (주간 할일·주문·클레임에 보이는 업체)
  companyIds?: string[];
  // id = 'reportTasks': 팀장님·이사님 — 할일로 이미 만든 보고 (지운 할일은 다시 안 만듦)
  reportIds?: string[];
  // id = 'royaltyTasks': 로열티 업체 'N월 로열티 받기' 할일을 이미 만든 것 (업체id_YYYY-MM · 지운 할일은 다시 안 만듦)
  royaltyKeys?: string[];
  // id = 'holidays': 공휴일 서비스에 없는 나라별 휴일 (관리자가 설정에서 추가)
  holidays?: ExtraHoliday[];
}

export interface ExtraHoliday {
  code: string; // 나라 코드 (MN, KZ …)
  date: string; // YYYY-MM-DD
  name: string;
}

export interface Collections {
  members: Member[];
  companies: Company[];
  tasks: Task[];
  orders: Order[];
  attendance: Attendance[];
  config: ConfigDoc[];
  claims: Claim[];
  requests: TradeRequest[];
  tradeMembers: Member[];
  memDirectory: MemDirectory[];
  memAttendance: MemAttendance[];
}

/** 공용 mem 이름 목록: 공간(1조·2조·3조·개인 대시보드·무역사무)마다 한 문서 → 확장 프로그램이 모두의 근태를 같이 읽음 */
export interface MemDirectory {
  id: string; // '1' | '2' | '3' | 'p…' | 'trade'
  names: string[]; // mem 이름 (설정의 mem 이름, 없으면 대시보드 이름)
  updatedAt?: string;
  // id = '_status': 서버 자동 가져오기 마지막 결과
  lastRun?: { ok: boolean; at: string; date?: string; read?: number; saved?: number; names?: string[]; error?: string };
}

/** 공용 근태함: mem 이름 기준 (id = 날짜_이름). 각 대시보드가 자기 사람 것을 찾아서 보여줌 */
export interface MemAttendance extends Attendance {
  name: string;
}

export type CollectionName = keyof Collections;
export type Item<C extends CollectionName> = Collections[C][number];

export const ORDER_STEPS = [
  { key: 'realOrder', label: '실주문' },
  { key: 'erp', label: 'ERP 등록' },
  { key: 'inbound', label: '입고처리' },
  { key: 'invoice', label: '인보이스' },
  { key: 'shipped', label: '출고' },
] as const;

export type OrderStepKey = (typeof ORDER_STEPS)[number]['key'];

/* ------------------------------------------------------------------ */
/* 무역사무 요청 (2조 → 무역사무)                                       */
/* ------------------------------------------------------------------ */
export const PRIORITIES = ['초긴급', '마감일 오전', '마감일 퇴근 전', '이번주', '기한없음'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const WORK_TYPES = [
  '이메일 송부', '업무협조전', '선적서류작성(CI/PL등)', '재무팀 결재서류', '기타', '번역', '인수인계', '구매확인서',
  'Fedex 발송', '전자세금계산서', '외화정리', '회의', '전략물자비해당 자가판정서', '배차', '수출면장',
  '담당자에 진행상황 체크', '주문수동 생성', 'DHL 송부', '개발협력', '포워더 소통', '등기발송', '계약서류',
  'PO 수동 제작', '원산지 업무', '인증관련', '창고 소통', '미국법인(지사)', '중국창고', 'HS 코드 관련', '출고마감',
] as const;

export type RequestStatus = 'requested' | 'progress' | 'done' | 'cancelled';
export const REQUEST_STATUS: Record<RequestStatus, string> = { requested: '요청됨', progress: '진행중', done: '완료', cancelled: '취소' };

export interface RequestFile {
  name: string;
  url: string;
  path?: string; // Storage 경로 (지울 때)
}

export interface RequestLog {
  at: string; // ISO
  by: string; // 이메일 또는 이름
  text: string; // 예: "제목: A → B", "취소함"
  prev?: string; // 바뀌기 전 긴 내용 (내용 수정 시)
}

/** 무역사무 요청에 연결한 주문 (개별 또는 묶음). 이름 등은 연결할 때 적어 둠 (주문이 지워져도 보이게) */
export interface OrderLink {
  team: string; // 그 주문이 있는 공간 ('1'·'2'·'3'·'p…')
  orderId?: string;
  bundleId?: string;
  label: string; // '몽골 10월 주문' / '4번째 컨테이너 (주문 3개)'
  // 더 연결한 주문(moreLinks)마다 따로 적는 매장번호 · 주문일자 (처음 연결한 주문은 요청의 매장번호 · 주문일자 칸)
  storeCode?: string;
  orderDate?: string;
  orderDateTo?: string;
}

/** 무역사무 요청에 연결한 클레임 기록 */
export interface ClaimLink {
  team: string;
  claimId: string;
  label: string;
}

export interface TradeRequest {
  id: string;
  title: string; // 업무 내용(제목)
  body?: string; // 자세한 내용
  files?: RequestFile[]; // 사진
  storeCode?: string;
  orderDate?: string; // YYYY-MM-DD
  orderDateTo?: string; // 주문일자를 기간으로 쓸 때 끝 날짜
  orderLink?: OrderLink; // 연결한 주문 (요청한 조의 주문 관리) — 무역사무도 볼 수 있음
  moreLinks?: OrderLink[]; // 더 연결한 주문 (묶음이 아닌 여러 주문 · 여러 매장) — '+ 주문 추가하기'
  claimLinks?: ClaimLink[]; // 연결한 클레임 기록 (요청한 조의 클레임 관리)
  longTerm?: boolean; // 장기 업무: 세부 업무 + 진행률 (100% 면 완료)
  subtasks?: { id: string; title: string; done: boolean }[];
  progress?: number; // 0~100 (사람이 직접)
  requestedAt: string; // 의뢰일 YYYY-MM-DD
  team?: string; // 요청한 조 (없으면 2조) 또는 팀장님·이사님 개인 공간
  teamName?: string; // 화면에 보일 요청 쪽 이름 ('1조', '팀장님 (홍길동)')
  requesterName?: string; // 요청자 이름 (다른 공간 담당자 이름을 못 읽을 때 대신 보임)
  requesterId?: string; // 요청한 조의 담당자(members) id
  requesterEmail?: string;
  createdByEmail?: string; // 이 업무를 만든 사람 (지우기 권한)
  dueDate?: string;
  priority: Priority;
  workType?: string;
  tag?: TradeTag; // 무역사무가 고르는 구분 (ARTBOX USA / 재무 / 일반 서류)
  eta?: string; // 처리 예상일
  status: RequestStatus;
  assigneeId?: string; // 무역사무 담당자(tradeMembers) id
  assignees?: string[]; // 처리자 여러 명 (대시보드 사용자 이메일 · 이메일 없는 무역사무 카드는 'tm:카드id')
  doneAt?: string; // 완료(또는 취소)한 날 YYYY-MM-DD
  log?: RequestLog[];
  createdAt: string;
}

/** 무역사무 업무 구분 (무역사무 페이지에서 상태 옆에서 고름 · 홈은 이 구분별로 묶어 보여줌) */
export type TradeTag = 'usa' | 'finance' | 'docs';
export const TRADE_TAGS: { key: TradeTag; label: string }[] = [
  { key: 'usa', label: 'ARTBOX USA' },
  { key: 'finance', label: '재무' },
  { key: 'docs', label: '일반 서류' },
];
export const tradeTagLabel = (t?: string) => TRADE_TAGS.find((x) => x.key === t)?.label;

/** 주문의 인보이스 번호: 묶음이면 묶음 것 */
export const invoiceOf = (o: Order): string | undefined => o.bundle?.invoiceNo || o.invoiceNo || undefined;

/** 인보이스 번호 규칙: 업체 약자.매장 약자.주문일(yymmdd) — 주문일이 여러 날이면 주문일 = 첫날(yymmdd)-마지막날(mmdd)
 *   예) GSK.AMD.260501 · CSK.260918-1030 (매장 약자가 없으면 그 칸은 빠짐) */
export function invoiceRule(co: string, store: string, dates: string[]): string {
  const ds = [...new Set(dates.filter(Boolean).map((d) => d.slice(0, 10).replace(/-/g, '')))].sort();
  const C = co.trim().toUpperCase();
  if (!C || !ds.length) return '';
  const day = ds.length > 1 ? `${ds[0].slice(2, 8)}-${ds[ds.length - 1].slice(4, 8)}` : ds[0].slice(2, 8);
  const S = store.trim().toUpperCase();
  return [C, S, day].filter(Boolean).join('.');
}

/** 매장 약자: 설정 › 매장 설정의 지점 약자 (실제로 넣은 값만 — 없으면 '') */
//   branches = ERP 거래처 정보의 지점 약자 (BRANCH_NAME · storeBranches) — 이게 원래 약자라 먼저, 없으면 설정에 직접 넣은 약자
export function storeAbbrOfOrder(o: Order, co?: Company, branches?: Record<string, string>): string {
  const sc = o.storeCode?.trim() ?? '';
  if (!sc) return '';
  const erp = (branches?.[sc] ?? '').trim();
  if (/^[A-Za-z0-9]{2,6}$/.test(erp)) return erp.toUpperCase();
  return (co?.storeAbbr?.[sc] ?? '').trim().toUpperCase();
}
/** 저장한 번호가 없을 때 1차로 넣어주는 번호 (업체 약자 = 설정 > 매장 설정) — 업체 약자가 없으면 '' */
export function autoInvoiceOf(orders: Order[], co?: Company, branches?: Record<string, string>): string {
  if (!co?.invoiceCode) return '';
  const stores = [...new Set(orders.map((o) => storeAbbrOfOrder(o, co, branches)))];
  return invoiceRule(co.invoiceCode, stores.length === 1 ? stores[0] : '', orders.map((o) => o.orderDate ?? ''));
}

/** 국내 형태 수출 (구매확인서 · 특판): 외화정리 · 수출면장 · ON BOARD · C/O 없음, 통화 기본 KRW */
export const isDomesticExport = (f?: string) => f === '구매확인서' || f === '특판';

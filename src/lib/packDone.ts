// 관리부 패킹 완료일 (주문 관리 › 관리부 패킹 · 주문 리스트 '패킹 완료일' 같이 씀)
import type { Order } from '../types';

// 패킹리스트 등록일은 N → Y 로 바뀐 걸 본 날만 믿음 (API 를 처음 연결한 11.30 에 이미 Y 였던 것은 그날로 한꺼번에 찍혀서 빼고, 12.1 부터)
export const PACK_AT_FROM = '2026-12-01';
// 처음 연결한 날(11.30)에 이미 등록돼 있던 것 = 그 전에 끝난 것 → 지난 토요일(11.28) 완료로 봄 (관리자가 날짜를 고칠 수 있음)
const FIRST_RUN = '2026-11-30';
const FIRST_RUN_AS = '2026-11-28';
/** 이 주문의 실제 패킹 완료일: 관리자가 고친 날 → N→Y 를 본 날 → 처음 본 날 (11.30 이면 11.28) · 안 끝났으면 undefined */
export const packDoneOf = (o: Order): string | undefined => {
  if (!o.packListDone) return undefined;
  if (o.packDoneOn) return o.packDoneOn;
  if (o.packListAt && o.packListAt >= PACK_AT_FROM) return o.packListAt;
  const seen = o.packListAt ?? o.packListSeenAt;
  return seen === FIRST_RUN ? FIRST_RUN_AS : seen;
};

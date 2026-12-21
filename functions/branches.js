// 지점 이름 (getpartnerinfo.asp → BRANCH_NAME) + 매장코드 4자리로 시작하는 지점 목록
// 결과는 storeBranches/{매장코드 4자리} 에 저장: { code, branches: { [STORE_ID]: 이름 }, at }
// 4자리(점포코드)로 한 번 부르면 하위 매장 전체가 옴 (6자리 = 그 매장 하나) — 7일 보관
import { call } from './sync.js';

// 지점 약자(LDC 등)가 판매 API 의 BRANCH_ABBR 로 쓰임 → 약자 칸이 따로 있으면 그걸 먼저
const nameOf = (r) => String(r?.BRANCH_ABBR ?? r?.BRANCH_NAME ?? r?.STORE_NAME ?? r?.STORE_NM ?? '').trim();
const idOf = (r) => String(r?.STORE_ID ?? '').trim();
// 수출 형태: EXPORT_FORM_GUBN = '직수출' / '구매확인서'
const formOf = (r) => String(r?.EXPORT_FORM_GUBN ?? '').trim();
// 업체 약자 (인보이스 번호 앞 세자리): STORE_NICK_NAME = 'CAS'
const nickOf = (r) => String(r?.STORE_NICK_NAME ?? '').trim();
// 수출 통화: CURRENCY = 'USD' (새로 추가한 업체의 수출 통화를 여기서 자동으로)
const curOf = (r) => String(r?.CURRENCY ?? '').trim().toUpperCase();
// 리드타임(일): LEAD_TIME_DAYS = 30 — 오픈주문관리 '언제까지 주문' 계산
const leadOf = (r) => Number(r?.LEAD_TIME_DAYS);
// 출고율 정책: OUT_RATE_POLICY = '프랜차이즈 출고율' → 매장 설정에서 기본 로열티 매장
const policyOf = (r) => String(r?.OUT_RATE_POLICY ?? '').trim();
// 지역: REGION = '동부' / '서부' — 패킹스케줄 '동부/서부'
const regionOf = (r) => String(r?.REGION ?? '').trim();
// 나라: NATION — 주간보고에서 구매확인서 업체를 나라별로 나눠 쓰기
const nationOf = (r) => String(r?.NATION ?? '').trim();

async function safeCall(params, key, fetchImpl) {
  try {
    return await call('getpartnerinfo.asp', params, key, fetchImpl);
  } catch {
    return [];
  }
}

/** 매장코드 4자리 → { STORE_ID: 이름 } */
// forms 를 넘기면 { STORE_ID: 수출 형태 }, nicks 를 넘기면 { STORE_ID: 업체 약자 } 도 같이 채움
export async function branchesOf(code, key, { fetchImpl = fetch, forms, nicks, currencies, leads, policies, regions, nations } = {}) {
  const out = {};
  const add = (rows, fallbackId) => {
    for (const r of rows) {
      const id = idOf(r) || fallbackId;
      if (id && id.startsWith(code)) {
        out[id] = nameOf(r) || out[id] || '';
        if (forms && formOf(r)) forms[id] = formOf(r);
        if (nicks && nickOf(r)) nicks[id] = nickOf(r);
        if (currencies && /^[A-Z]{3}$/.test(curOf(r))) currencies[id] = curOf(r);
        if (policies && policyOf(r)) policies[id] = policyOf(r);
        if (regions && regionOf(r)) regions[id] = regionOf(r);
        if (nations && nationOf(r)) nations[id] = nationOf(r);
        if (leads && r?.LEAD_TIME_DAYS != null && Number.isFinite(leadOf(r)) && leadOf(r) >= 0) leads[id] = leadOf(r);
      }
    }
  };
  // 4자리로 부르면 하위 매장이 다 옴 (IT실 안내) — 01~99 하나씩 물어보던 건 없앰
  add(await safeCall({ STORE_ID: code }, key, fetchImpl));
  return out;
}

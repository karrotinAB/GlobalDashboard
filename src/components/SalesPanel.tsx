// 홈 맨 아래: 업체별 판매 데이터
//  업체 고르기 → 지점 × 월 합계 표 → 월(또는 지점의 그 월)을 누르면
//  왼쪽: 주차별 금액 꺾은선 (아래 작게 회색으로 평당 금액) · 오른쪽: 주차 × 요일 금액 (토·일 붉게)
import { useMemo, useState } from 'react';
import { useSpaceData, useStore } from '../data/store';
import { useAccess } from './AuthGate';
import { isPersonal, TEAMS } from '../lib/team';
import { countryCode, useWorldHolidays } from '../lib/worldHolidays';
import { fullAmt, rateOn, shortAmt, useFxRates, useSales, useStoreBranches, weeksOf, type FxTable, type SalesBranch } from '../lib/sales';

type Conv = (iso: string, amt: number) => number | null;
// 판매 통화별 짧은 금액: 달러·유로 등은 12.3k / 1.2M, 나머지(₮·₸·₩ …)는 만·억
const KM = new Set(['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'SGD', 'CHF', 'HKD', 'AED', 'SAR', 'MYR', 'BRL', 'TRY', 'PLN']);
let CUR_MONEY = '';
const sm = (n: number) => {
  if (!KM.has(CUR_MONEY)) return shortAmt(n);
  const a = Math.abs(n);
  return a >= 1e6 ? `${(n / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M` : a >= 1e3 ? `${(n / 1e3).toFixed(a >= 1e4 ? 0 : 1)}k` : `${Math.round(n)}`;
};

/** 현지 통화 → 원화 / 달러 (판매일 ECOS 환율, 주말·공휴일은 그 전 영업일) */
function makeConv(fx: FxTable, money: string | undefined, target: 'KRW' | 'USD'): Conv {
  return (iso, amt) => {
    if (!money) return null;
    if (money === target) return amt;
    const krw = money === 'KRW' ? amt : (() => {
      const r = rateOn(fx, money, iso);
      return r ? amt * r.rate : null;
    })();
    if (krw === null) return null;
    if (target === 'KRW') return krw;
    const u = rateOn(fx, 'USD', iso);
    return u ? krw / u.rate : null;
  };
}
const fmtConv = (n: number, t: 'KRW' | 'USD') => (t === 'USD' ? n.toLocaleString(undefined, { maximumFractionDigits: 2 }) : fullAmt(n));
const shortConv = (n: number, t: 'KRW' | 'USD') => (t === 'USD' ? (Math.abs(n) >= 1000 ? `${(n / 1000).toFixed(1)}k` : n.toFixed(0)) : shortAmt(n));
import type { Company, Order } from '../types';
import ExportPanel from './ExportPanel';
import { useIsMobile } from '../lib/useMobile';
import { CoSelect, LIST, MobileCoList } from './MobilePick';

const pad = (n: number) => String(n).padStart(2, '0');
const CMP = '__cmp'; // 업체 비교 (업체 고르기 자리)
const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k) ?? '';
    } catch {
      return '';
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* 무시 */
    }
  },
};

/** 판매데이터 ↔ 수출매출 슬라이드 버튼 */
export default function SalesPanel({ companies: myCos, allTeams }: { companies: Company[]; allTeams?: boolean }) {
  // 볼 조 고르기: 팀장님·이사님·무역사무(allTeams)는 전체 조가 기본, 각 조는 자기 조가 기본 (다른 조·전체도 볼 수 있음)
  const { viewTeam } = useAccess();
  const leaderSpace = isPersonal(viewTeam) || !!allTeams; // 업체에 조 표시가 이미 붙어 있는 화면
  const scopeKey = `gd:salesScope:${allTeams ? 'trade' : viewTeam}`;
  const [scope, setScope] = useState<string>(() => store.get(scopeKey) || (leaderSpace ? 'all' : viewTeam));
  const pickScope = (v: string) => {
    setScope(v);
    store.set(scopeKey, v);
  };
  // 조 화면에서 다른 조를 보면 그 조 업체를 불러옴 (읽기만)
  // 팀장님·이사님 개인 화면도 조 업체는 조 원본에서 (개인 공간에 복사된 업체는 매장코드가 빠져 있어서 판매 · 주문이 안 잡힘)
  const personal = isPersonal(viewTeam) && !allTeams;
  const needOf = (t: string) => (personal ? scope === 'all' || scope === t : !leaderSpace && t !== viewTeam && (scope === 'all' || scope === t));
  const s1 = useSpaceData('1', needOf('1') ? ['companies'] : []).data.companies;
  const s2 = useSpaceData('2', needOf('2') ? ['companies'] : []).data.companies;
  const s3 = useSpaceData('3', needOf('3') ? ['companies'] : []).data.companies;
  const companies0 = useMemo(() => {
    const other: Record<string, Company[] | undefined> = { '1': s1, '2': s2, '3': s3 };
    if (personal) {
      const ts = (scope === 'all' ? [...TEAMS] : [scope]).filter((t) => (TEAMS as readonly string[]).includes(t));
      const fromTeams = ts.flatMap((t) => (other[t] ?? []).map((c) => ({ ...c, team: t })));
      const ids = new Set(fromTeams.map((c) => c.id));
      const names = new Set(fromTeams.map((c) => `${c.team}|${c.name.trim()}`));
      // 조 원본에 있는 업체(같은 id · 같은 조+이름)는 원본으로, 내 공간에만 있는 업체는 그대로
      const mine = myCos.filter((c) => !ids.has(c.id) && !(c.team && names.has(`${c.team}|${c.name.trim()}`)) && (scope === 'all' || c.team === scope));
      return [...fromTeams, ...mine];
    }
    if (leaderSpace) return scope === 'all' ? myCos : myCos.filter((c) => c.team === scope);
    const tagged = (t: string) => (t === viewTeam ? myCos.map((c) => ({ ...c, team: t })) : (other[t] ?? []).map((c) => ({ ...c, team: t })));
    if (scope === viewTeam) return myCos;
    if (scope === 'all') return TEAMS.flatMap((t) => tagged(t));
    return tagged(scope);
  }, [leaderSpace, personal, scope, myCos, s1, s2, s3, viewTeam]);
  // 그외(구분)는 판매 · 수출에 안 나옴
  const companies = useMemo(() => companies0.filter((c) => c.kind !== 'other'), [companies0]);
  const scopeBox = (
    <select className="scope-pick" value={scope} onChange={(e) => pickScope(e.target.value)} title="볼 조 고르기">
      <option value="all">전체 조</option>
      {TEAMS.map((t) => (
        <option key={t} value={t}>
          {t}조{!leaderSpace && t === viewTeam ? ' (우리 조)' : ''}
        </option>
      ))}
    </select>
  );
  // 탭: 각 조·팀장님·이사님 = 판매데이터 / 수출매출 / 비중
  //      무역사무(allTeams) = 판매데이터 / 수출매출 (비중은 수출매출 안에서 [수출 금액 | 비중])
  const twoTabs = !!allTeams;
  type Mode = 'sales' | 'export' | 'share';
  const saved = store.get('gd:salesMode');
  const [mode, setMode] = useState<Mode>(() => (saved === 'export' || saved === 'share' ? saved : 'sales'));
  const pick = (m: Mode) => {
    setMode(m);
    store.set('gd:salesMode', m);
  };
  const mobile = useIsMobile();
  // 휴대폰: 처음엔 슬라이드 버튼만 → 하나 누르면 업체 목록 (같은 버튼 다시 누르면 목록으로)
  const [mMode, setMMode] = useState<Mode | null>(null);
  const [mKey, setMKey] = useState(0);
  const tap = (m: Mode) => {
    if (!mobile) return pick(m);
    setMMode(m);
    setMKey((k) => k + 1);
  };
  const shown = mobile ? mMode : mode;
  const pie = shown === 'share';
  // 두 탭일 때 슬라이드에서는 비중도 '수출매출'로 보임
  const slideOn = twoTabs && shown === 'share' ? 'export' : shown;
  return (
    <section className="card sales">
      <div className="section-head">
        <h2>{shown === 'export' ? '🚢 업체별 수출 매출' : shown === 'share' ? '🥧 총 수출 비중' : '📈 업체별 판매 데이터'}</h2>
        <div className={`mode-slide ${slideOn ?? 'none'} ${twoTabs ? '' : 'three'}`} role="tablist">
          <span className="mode-knob" />
          <button role="tab" aria-selected={slideOn === 'sales'} onClick={() => tap('sales')}>
            판매데이터
          </button>
          <button role="tab" aria-selected={slideOn === 'export'} onClick={() => tap(twoTabs && shown === 'share' ? 'share' : 'export')}>
            수출매출
          </button>
          {!twoTabs && (
            <button role="tab" aria-selected={shown === 'share'} onClick={() => tap('share')}>
              비중
            </button>
          )}
        </div>
        {(!mobile || shown) && scopeBox}
        {twoTabs && (shown === 'export' || shown === 'share') && (
          <div className="seg exp-sub">
            <button className={!pie ? 'on' : ''} onClick={() => tap('export')}>
              수출 금액
            </button>
            <button className={pie ? 'on' : ''} onClick={() => tap('share')}>
              비중
            </button>
          </div>
        )}
        {shown && (
          <span className="muted small sales-sub">
            {shown === 'sales' ? '월 · 수 · 금 + 매달 1일 아침 7시에 판매가 업데이트돼요 · 평수는 설정에서' : pie ? '그 달 총 수출(출고 + 패킹 중 + 로열티) 중 업체·조별 비중' : '주문 관리의 ERP 출고 데이터 + 로열티(판매의 5%)'}
          </span>
        )}
      </div>
      {!shown ? null : shown === 'sales' ? (
        <SalesView key={`${mKey}-${scope}`} companies={companies} mobile={mobile} />
      ) : (
        <ExportPanel key={`${mKey}-${scope}-${shown}`} companies={companies} view={pie ? 'pie' : 'table'} mobile={mobile} hideTeamSeg />
      )}
    </section>
  );
}

function SalesView({ companies, mobile }: { companies: Company[]; mobile?: boolean }) {
  const withCodes = companies.filter((c) => c.storeCodes?.length && c.salesOn);
  // 휴대폰은 매번 업체 목록부터
  const [coId, setCoId] = useState(() => (mobile ? '' : store.get('gd:salesCo')));
  const co = withCodes.find((c) => c.id === coId);
  const pickCo = (id: string) => {
    const next = id === coId ? '' : id;
    setCoId(next);
    setSel(null);
    store.set('gd:salesCo', next);
  };
  const { months, ready } = useSales(co?.storeCodes ?? []);
  const branchNames = useStoreBranches(co?.storeCodes ?? []); // ERP 거래처 정보의 지점 이름
  // 검색: 매장코드 4자리 / 업체·매장 이름 → 맞는 업체 추천 (코드가 딱 맞으면 바로 선택)
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const norm = (x: string) => x.toLowerCase().replace(/\s+/g, '');
  const nq = norm(q);
  const hits = nq
    ? withCodes.filter((c) => norm(`${c.name} ${c.country ?? ''}`).includes(nq) || (c.storeCodes ?? []).some((code) => code.startsWith(nq) || nq.startsWith(code)) || Object.keys(c.storeAreas ?? {}).some((sid) => sid.startsWith(nq)))
    : [];
  const choose = (id: string) => {
    setCoId(id);
    setSel(null);
    store.set('gd:salesCo', id);
    setQ('');
    setOpen(false);
  };
  const onType = (v: string) => {
    setQ(v);
    setOpen(true);
    const t = v.trim();
    if (/^\d{4}$/.test(t)) {
      const exact = withCodes.filter((c) => c.storeCodes?.includes(t));
      if (exact.length === 1) choose(exact[0].id);
    }
  };
  const [sel, setSel] = useState<{ month: string; branch: string | null } | null>(null);
  // 보기: 월별 (그 달 주·일) / 연간 (그 해 1~12월)
  const [span, setSpan] = useState<'month' | 'year'>(() => (store.get('gd:salesSpan') === 'year' ? 'year' : 'month'));
  const pickSpan = (v: 'month' | 'year') => {
    setSpan(v);
    store.set('gd:salesSpan', v);
  };
  const [yr, setYr] = useState<string | null>(null);

  // 월 → 지점 → 데이터 (매장코드가 여러 개여도 한데 모음)
  const byMonth = useMemo(() => {
    const m = new Map<string, Record<string, SalesBranch>>();
    for (const doc of months) m.set(doc.month, { ...(m.get(doc.month) ?? {}), ...doc.branches });
    return m;
  }, [months]);
  const monthList = [...byMonth.keys()].sort();
  const branchIds = [...new Set(monthList.flatMap((m) => Object.keys(byMonth.get(m) ?? {})))].sort();
  const nameOf = (sid: string) => {
    if (branchNames[sid]) return branchNames[sid];
    for (const m of [...monthList].reverse()) {
      const n = byMonth.get(m)?.[sid]?.name;
      if (n) return n;
    }
    return '';
  };
  const total = (m: string, sid?: string) => {
    const b = byMonth.get(m) ?? {};
    return (sid ? [sid] : Object.keys(b)).reduce((a, id) => a + Object.values(b[id]?.days ?? {}).reduce((x, n) => x + n, 0), 0);
  };
  const areaOf = (sid: string) => co?.storeAreas?.[sid];
  const cur = sel ?? (monthList.length ? { month: monthList[monthList.length - 1], branch: null } : null);
  // 판매 통화 → 원화 (판매일 ECOS 환율)
  const money = co?.salesCurrency;
  CUR_MONEY = money ?? '';
  const fxTable = useFxRates([money ?? '', 'USD'], monthList.length ? [prevMonth(monthList[0]), ...monthList] : []);
  // 현지 통화 금액 아래에 보여줄 환산 통화 (슬라이드 버튼: 원화 / 달러)
  const [target, setTarget] = useState<'KRW' | 'USD'>(() => (store.get('gd:salesConv') === 'USD' ? 'USD' : 'KRW'));
  const pickTarget = (t: 'KRW' | 'USD') => {
    setTarget(t);
    store.set('gd:salesConv', t);
  };
  const convDay = makeConv(fxTable, money, target);
  const tSym = target === 'USD' ? '$' : '₩';
  const krwOf = (m: string, sid?: string) => {
    const b = byMonth.get(m) ?? {};
    let sum = 0;
    for (const id of sid ? [sid] : Object.keys(b)) for (const [dd, v] of Object.entries(b[id]?.days ?? {})) {
      const r = convDay(`${m}-${dd}`, v);
      if (r === null) return null;
      sum += r;
    }
    return sum;
  };

  const pickItems = [
    ...(withCodes.length > 1 ? [{ id: CMP, label: '📊 업체 비교', sub: '원화·달러로 바꿔서 같이' }] : []),
    ...withCodes.map((c) => ({ id: c.id, label: c.name, color: c.color, tag: c.team ? `${c.team}조` : undefined, sub: c.storeCodes!.join(', ') })),
  ];
  const comparing = coId === CMP && withCodes.length > 1;
  const coSelect = (
    <CoSelect
      value={coId}
      items={pickItems}
      onChange={(v) => {
        if (v === LIST) {
          setCoId('');
          setSel(null);
        } else choose(v);
      }}
    />
  );
  if (mobile && !co && !comparing)
    return withCodes.length === 0 ? (
      <p className="muted small">판매 데이터를 수집 중인 업체가 없어요. 설정 &gt; 매장 설정에서 업체의 ⚙ 를 눌러 <b>판매데이터</b>를 켜 주세요.</p>
    ) : (
      <MobileCoList items={pickItems} onPick={choose} />
    );
  return (
    <>
      {mobile ? (
        !comparing && (!ready || monthList.length === 0) && <div className="sales-bar">{coSelect}</div>
      ) : withCodes.length === 0 ? (
        <p className="muted small">판매 데이터를 수집 중인 업체가 없어요. 설정 &gt; 매장 설정에서 업체의 ⚙ 를 눌러 <b>판매데이터</b>를 켜 주세요.</p>
      ) : (
        <>
        <div className="sales-search">
          <input
            value={q}
            onChange={(e) => onType(e.target.value)}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && hits[0]) choose(hits[0].id);
              if (e.key === 'Escape') setQ('');
            }}
            placeholder="🔍 매장코드 4자리 또는 매장 이름"
          />
          {open && nq && (
            <div className="sales-suggest">
              {hits.length === 0 ? (
                <div className="muted small pad">맞는 매장이 없어요</div>
              ) : (
                hits.map((c) => (
                  <button key={c.id} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(c.id)}>
                    <span className="dot" style={{ background: c.color }} />
                    <b>{c.name}</b>
                    <span className="muted small">{c.storeCodes!.join(', ')}</span>
                    {c.team && <span className="tag gray small">{c.team}조</span>}
                  </button>
                ))
              )}
            </div>
          )}
        </div>
        <div className="company-chips">
          {withCodes.length > 1 && (
            <button className={`cchip cmp-chip ${comparing ? 'on' : ''}`} onClick={() => pickCo(CMP)}>
              📊 업체 비교
            </button>
          )}
          {withCodes.map((c) => (
            <button key={c.id} className={`cchip ${coId === c.id ? 'on' : ''}`} onClick={() => pickCo(c.id)}>
              <span className="dot" style={{ background: c.color }} />
              {c.name}
              {c.team && <span className="tag gray small">{c.team}조</span>}
            </button>
          ))}
        </div>
        </>
      )}

      {comparing && <CompareView companies={withCodes} mobile={!!mobile} coSelect={mobile ? coSelect : null} target={target} onTarget={pickTarget} />}
      {co && !ready && <p className="muted small">불러오는 중…</p>}
      {co && ready && monthList.length === 0 && <p className="muted small">아직 들어온 판매 데이터가 없어요 (매장코드 {co.storeCodes!.join(', ')}).</p>}

      {co && ready && monthList.length > 0 && (
        <>
          {cur && (() => {
            // 달 고르기 (수출매출처럼) + 그 달 지점 표: 가로로 지점, 세로로 매장명 · 금액 (오른쪽으로 스크롤)
            const idx = monthList.indexOf(cur.month);
            const [cy, cm] = cur.month.split('-').map(Number);
            const ids = branchIds.filter((sid) => total(cur.month, sid));
            const k = krwOf(cur.month);
            const years = [...new Set(monthList.map((m) => m.slice(0, 4)))];
            const curYear = yr && years.includes(yr) ? yr : cur.month.slice(0, 4);
            const yIdx = years.indexOf(curYear);
            return (
              <>
                <div className="sales-bar">
                <div className={`mode-slide small span-pick ${span === 'month' ? 'sales' : 'export'}`} role="tablist">
                  <span className="mode-knob" />
                  <button role="tab" aria-selected={span === 'month'} onClick={() => pickSpan('month')}>
                    월별
                  </button>
                  <button role="tab" aria-selected={span === 'year'} onClick={() => pickSpan('year')}>
                    연간
                  </button>
                </div>
                {span === 'year' ? (
                  <div className="month-nav">
                    <button disabled={yIdx <= 0} onClick={() => setYr(years[yIdx - 1])} aria-label="이전 해">
                      ◀
                    </button>
                    <b>{curYear}년</b>
                    <button disabled={yIdx >= years.length - 1} onClick={() => setYr(years[yIdx + 1])} aria-label="다음 해">
                      ▶
                    </button>
                  </div>
                ) : (
                <div className="month-nav">
                  <button disabled={idx <= 0} onClick={() => setSel({ month: monthList[idx - 1], branch: null })} aria-label="이전 달">
                    ◀
                  </button>
                  <b>
                    {cy}년 {cm}월
                  </b>
                  <button disabled={idx >= monthList.length - 1} onClick={() => setSel({ month: monthList[idx + 1], branch: null })} aria-label="다음 달">
                    ▶
                  </button>
                  {!mobile && idx !== monthList.length - 1 && (
                    <button className="link" onClick={() => setSel({ month: monthList[monthList.length - 1], branch: null })}>
                      최근 달
                    </button>
                  )}
                </div>
                )}
                {mobile && coSelect}
                {money && money !== target && k === null && (
                  <span className="conv-missing" title="ECOS 환율이 이 달에 없어요">
                    {target === 'USD' ? '달러' : '원화'} 환산 없음 — 설정 › 판매 데이터 API 에서 ECOS 인증키 저장 후 [환율 가져오기 (올해 전체)]
                  </span>
                )}
                {money && (
                  <div className="conv-pick">
                    <span className="muted small">{money} 아래 환산</span>
                    <div className={`mode-slide small ${target === 'KRW' ? 'sales' : 'export'}`} role="tablist">
                      <span className="mode-knob" />
                      <button role="tab" aria-selected={target === 'KRW'} onClick={() => pickTarget('KRW')}>
                        원화 KRW
                      </button>
                      <button role="tab" aria-selected={target === 'USD'} onClick={() => pickTarget('USD')}>
                        외화 USD
                      </button>
                    </div>
                  </div>
                )}
                </div>
                {span === 'year' ? (
                  <YearView
                    year={curYear}
                    branchIds={branchIds}
                    total={total}
                    krwOf={krwOf}
                    nameOf={(sid) => nameOf(sid) || sid}
                    colorOf={(sid) => BR_COLORS[branchIds.indexOf(sid) % BR_COLORS.length]}
                    color={co.color ?? '#8c2f3c'}
                    money={money}
                    target={target}
                    tSym={tSym}
                    mobile={!!mobile}
                    has={(m) => byMonth.has(m)}
                    onPickMonth={(m) => {
                      setSel({ month: m, branch: null });
                      pickSpan('month');
                    }}
                  />
                ) : mobile ? (
                  <table className="sales-table vt-table">
                    <thead>
                      <tr>
                        <th className="l">매장명</th>
                        <th className="r">
                          금액 {money && <span className="cur-tag">{money}</span>}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="vt-total">
                        <th className="l">
                          <b>합계</b>
                          <span className="muted small"> {ids.length}개 지점</span>
                        </th>
                        <td className="r">
                          <b>
                            {money ? curSym(money) : ''}
                            {fullAmt(total(cur.month))}
                          </b>
                          {k !== null && <small className="krw">{tSym}{fmtConv(k, target)}</small>}
                        </td>
                      </tr>
                      {ids.map((sid) => {
                        const kk = krwOf(cur.month, sid);
                        return (
                          <tr key={sid} className={cur.branch === sid ? 'on' : ''} onClick={() => setSel({ month: cur.month, branch: cur.branch === sid ? null : sid })}>
                            <th className="l">
                              <span className="br-dot" style={{ background: BR_COLORS[branchIds.indexOf(sid) % BR_COLORS.length] }} />
                              <b>{nameOf(sid) || sid}</b>
                              <span className="muted small vt-sub">
                                {sid}
                                {areaOf(sid) ? ` · ${fmtArea(areaOf(sid)!)}평` : ''}
                              </span>
                            </th>
                            <td className="r">
                              {money ? curSym(money) : ''}
                              {fullAmt(total(cur.month, sid))}
                              {kk !== null && <small className="krw">{tSym}{fmtConv(kk, target)}</small>}
                              {areaOf(sid) ? <small className="per">평당 {fullAmt(total(cur.month, sid) / areaOf(sid)!)}</small> : null}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                <div className="sales-table-wrap hz-wrap">
                  <table className="sales-table hz-table">
                    <tbody>
                      <tr>
                        <th className="l">매장명</th>
                        <td className="hz-total">
                          <b>합계</b>
                          <span className="muted small"> {ids.length}개 지점</span>
                        </td>
                        {ids.map((sid) => (
                          <td key={sid} className={cur.branch === sid ? 'on' : ''}>
                            <button className="hz-name" onClick={() => setSel({ month: cur.month, branch: cur.branch === sid ? null : sid })} title="누르면 이 지점만">
                              <span className="br-dot" style={{ background: BR_COLORS[branchIds.indexOf(sid) % BR_COLORS.length] }} />
                              <b>{nameOf(sid) || sid}</b>
                              <span className="muted small">
                                {' '}
                                {sid}
                                {areaOf(sid) ? ` · ${fmtArea(areaOf(sid)!)}평` : ''}
                              </span>
                            </button>
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <th className="l">
                          금액 {money && <span className="cur-tag">{money}</span>}
                        </th>
                        <td className="hz-total r" title={fullAmt(total(cur.month))}>
                          <b>
                            {money ? curSym(money) : ''}
                            {fullAmt(total(cur.month))}
                          </b>
                          {k !== null && <small className="krw">{tSym}{fmtConv(k, target)}</small>}
                        </td>
                        {ids.map((sid) => {
                          const kk = krwOf(cur.month, sid);
                          return (
                            <td key={sid} className={`r ${cur.branch === sid ? 'on' : ''}`}>
                              {money ? curSym(money) : ''}
                              {fullAmt(total(cur.month, sid))}
                              {kk !== null && <small className="krw">{tSym}{fmtConv(kk, target)}</small>}
                              {areaOf(sid) ? <small className="per">평당 {fullAmt(total(cur.month, sid) / areaOf(sid)!)}</small> : null}
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
                )}
              </>
            );
          })()}

          {cur && span === 'month' && (
            <MonthDetail
              key={cur.month}
              month={cur.month}
              color={co.color ?? '#8c2f3c'}
              focus={cur.branch}
              money={money}
              convDay={convDay}
              target={target}
              holidayCode={countryCode(co.country || co.name, co.timezone)}
              coId={co.id}
              coTeam={co.team}
              branches={branchIds.flatMap((sid, bi) => {
                const data = byMonth.get(cur.month)?.[sid];
                return data ? [{ sid, name: nameOf(sid) || sid, color: BR_COLORS[bi % BR_COLORS.length], area: areaOf(sid), data } as Br] : [];
              })}
            />
          )}
        </>
      )}
    </>
  );
}

const BR_COLORS = ['#3b7dd8', '#e08a2e', '#3a9a5b', '#9b59b6', '#d64545', '#16a2a2', '#b5651d', '#7f8c8d', '#c2185b', '#5d6d7e'];
const fmtArea = (a: number) => String(Math.round(a * 10) / 10);
const prevMonth = (m: string) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 2, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
const SYM: Record<string, string> = { MNT: '₮', KZT: '₸', USD: '$', EUR: '€', GBP: '£', RUB: '₽', JPY: '¥', CNY: '¥', KRW: '₩', VND: '₫', THB: '฿', PHP: '₱', INR: '₹', TRY: '₺' };
const curSym = (c: string) => SYM[c] ?? `${c} `;
type Br = { sid: string; name: string; color: string; area?: number; data: SalesBranch };

/** 한 달 자세히: 왼쪽 주차별 그래프 (합계 + 지점별) · 오른쪽 날짜 × 지점 표 (주마다 합계·평당) */
function MonthDetail({
  month,
  color,
  branches,
  focus,
  money,
  convDay,
  target,
  holidayCode,
  coId,
  coTeam,
}: {
  month: string;
  color: string;
  branches: Br[];
  focus: string | null;
  money?: string;
  convDay: Conv;
  target: 'KRW' | 'USD';
  holidayCode?: string;
  coId?: string;
  coTeam?: string;
}) {
  const tSym = target === 'USD' ? '$' : '₩';
  const { data: storeData } = useStore();
  // ETA (제품 도착): 이 업체 주문의 출고 관리 ETA (묶음이면 묶음 ETA) → 그날 칸을 연두색 — 도착 뒤 판매가 늘었는지 보기
  const otherOrders = useSpaceData(coTeam ?? '', coTeam ? ['orders'] : []).data.orders;
  const etaOn = useMemo(() => {
    const m = new Map<string, string[]>();
    const list = (coTeam ? (otherOrders as Order[] | undefined) : storeData.orders) ?? [];
    const seen = new Set<string>();
    for (const o of list) {
      if (o.companyId !== coId) continue;
      const eta = (o.bundle?.ship?.eta || o.ship?.eta || '').slice(0, 10);
      if (!eta.startsWith(month)) continue;
      const k = o.bundle ? `b:${o.bundle.id}` : o.id;
      if (seen.has(k)) continue;
      seen.add(k);
      m.set(eta, [...(m.get(eta) ?? []), o.bundle ? o.bundle.name || '묶음' : o.name]);
    }
    return (d: number) => m.get(`${month}-${pad(d)}`);
  }, [coTeam, otherOrders, storeData.orders, coId, month]);
  const holiday = useWorldHolidays(holidayCode ? [holidayCode] : [], Number(month.slice(0, 4)), storeData.config.find((c) => c.id === 'holidays')?.holidays ?? []);
  const holidayOn = (d: number) => (holidayCode ? holiday(holidayCode, `${month}-${pad(d)}`) : undefined);
  const sym = money ? curSym(money) : '';
  const needKrw = !!money && money !== target;
  const [only, setOnly] = useState<string | null>(focus); // 표: 전체 / 지점 하나
  const [week, setWeek] = useState<number | null>(null); // 그래프 점(주)을 누르면 그 주 날짜 × 지점 표
  const [y, mo] = month.split('-').map(Number);
  const last = new Date(y, mo, 0).getDate();
  const v = (b: Br, d: number) => b.data.days[pad(d)];
  const c = (b: Br, d: number) => b.data.cnt?.[pad(d)] ?? 0;
  const dayTotal = (d: number) => branches.reduce((a, b) => a + (v(b, d) ?? 0), 0);
  const has = (d: number) => branches.some((b) => v(b, d) !== undefined);
  const weeks = weeksOf(month).map((w, i) => {
    const days = w.filter((d): d is number => d !== null);
    return { i, days, from: days[0], to: days[days.length - 1], hasData: days.some(has) };
  });
  const sumOf = (b: Br | null, days: number[]) => days.reduce((a, d) => a + (b ? v(b, d) ?? 0 : dayTotal(d)), 0);
  const allDays = Array.from({ length: last }, (_, i) => i + 1);
  const monthSum = sumOf(null, allDays);
  const receipts = allDays.reduce((a, d) => a + branches.reduce((x, b) => x + c(b, d), 0), 0);
  // 원화 환산 (판매일 환율). 환율이 없는 날이 있으면 null
  const krwOf = (b: Br | null, days: number[]) => {
    if (!needKrw) return null;
    let sum = 0;
    for (const d of days) {
      const amt = b ? v(b, d) ?? 0 : dayTotal(d);
      if (!amt) continue;
      const r = convDay(`${month}-${pad(d)}`, amt);
      if (r === null) return null;
      sum += r;
    }
    return sum;
  };
  const Krw = ({ b, days }: { b: Br | null; days: number[] }) => {
    const k = krwOf(b, days);
    return k !== null ? <small className="krw">{tSym}{fmtConv(k, target)}</small> : null;
  };
  const shown = only ? branches.filter((b) => b.sid === only) : branches;
  const one = only ? shown[0] : null;
  const dow = (d: number) => (new Date(y, mo - 1, d).getDay() + 6) % 7; // 월=0
  const DOWK = ['월', '화', '수', '목', '금', '토', '일'];

  return (
    <div className="sales-detail">
      <div className="sales-detail-head">
        <b>
          {y}년 {mo}월
        </b>
        <span className="muted small">
          합계 <b className="ink">{sym}{fullAmt(monthSum)}</b>
          {money && ` ${money}`}
          {krwOf(null, allDays) !== null && (
            <>
              {' '}≈ <b className="ink">{tSym}{fmtConv(krwOf(null, allDays)!, target)}</b> <span className="muted">(판매일 환율)</span>
            </>
          )}
          {receipts ? ` · 계산 ${receipts.toLocaleString()}건 · 객단가 ${fullAmt(monthSum / receipts)}` : ''}
        </span>
      </div>
      <div className="sales-detail-grid">
        <WeekChart
          weeks={weeks.filter((w) => w.hasData)}
          m={mo}
          color={color}
          branches={branches}
          sumOf={sumOf}
          sym={sym}
          convOf={needKrw ? krwOf : undefined}
          tSym={tSym}
          target={target}
          picked={week}
          onPick={(i) => setWeek(week === i ? null : i)}
        />
        <MonthCalendar
          month={month}
          weeks={weeks}
          branches={only ? branches.filter((b) => b.sid === only) : branches}
          holidayOn={holidayOn}
          etaOn={etaOn}
          sym={sym}
          conv={needKrw ? (d: number, amt: number) => convDay(`${month}-${pad(d)}`, amt) : undefined}
          tSym={tSym}
          target={target}
          picked={week}
          onPick={(i) => setWeek(week === i ? null : i)}
        />
      </div>
      {week !== null && (
        <div className="sales-sheet-wrap week-sheet">
          <div className="week-sheet-head">
            <b>
              {week + 1}주 자세히
            </b>
            <button className="link" onClick={() => setWeek(null)}>
              닫기 ✕
            </button>
          </div>
          <div className="company-chips sheet-chips">
            <button className={`cchip ${!only ? 'on' : ''}`} onClick={() => setOnly(null)}>
              전체
            </button>
            {branches.map((b) => (
              <button key={b.sid} className={`cchip ${only === b.sid ? 'on' : ''}`} onClick={() => setOnly(only === b.sid ? null : b.sid)}>
                <span className="br-dot" style={{ background: b.color }} />
                {b.name}
                {b.area ? <span className="muted small"> {fmtArea(b.area)}평</span> : null}
              </button>
            ))}
          </div>
          <div className="sales-sheet-scroll">
            <table className="sales-sheet">
              <thead>
                <tr>
                  <th className="l">날짜{money ? ` (${money})` : ''}</th>
                  {one ? (
                    <>
                      <th>판매</th>
                      <th>건수</th>
                      <th>객단가</th>
                    </>
                  ) : (
                    <>
                      {shown.map((b) => (
                        <th key={b.sid} style={{ color: b.color }}>
                          {b.name}
                        </th>
                      ))}
                      {shown.length > 1 && <th className="sep">합계</th>}
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {weeks.filter((w) => w.i === week).map((w) => (
                  <WeekBlock key={w.i}>
                    {w.days.map((d) => {
                      const we = dow(d) >= 5;
                      const hol = holidayOn(d);
                      if (!has(d) && new Date(y, mo - 1, d) > new Date()) return null; // 아직 안 온 날
                      return (
                        <tr key={d} className={`${we ? 'we' : ''} ${hol ? 'hol' : ''}`} title={hol ? `${hol} (공휴일)` : undefined}>
                          <th className="l">
                            {mo}/{d} <span className="dw">{DOWK[dow(d)]}</span>
                            {hol && <span className="hol-name">{hol}</span>}
                          </th>
                          {one ? (
                            <>
                              <td className="r">
                                {v(one, d) !== undefined ? `${sym}${fullAmt(v(one, d)!)}` : '—'}
                                {v(one, d) !== undefined && <Krw b={one} days={[d]} />}
                              </td>
                              <td className="r muted">{c(one, d) || ''}</td>
                              <td className="r muted">{c(one, d) && v(one, d) ? fullAmt(v(one, d)! / c(one, d)) : ''}</td>
                            </>
                          ) : (
                            <>
                              {shown.map((b) => (
                                <td key={b.sid} className="r">
                                  {v(b, d) !== undefined ? `${sym}${fullAmt(v(b, d)!)}` : '—'}
                                  {v(b, d) !== undefined && <Krw b={b} days={[d]} />}
                                </td>
                              ))}
                              {shown.length > 1 && (
                                <td className="r b sep">
                                  {has(d) ? `${sym}${fullAmt(dayTotal(d))}` : '—'}
                                  {has(d) && <Krw b={null} days={[d]} />}
                                </td>
                              )}
                            </>
                          )}
                        </tr>
                      );
                    })}
                    {w.hasData && (
                      <tr className="wk-sum">
                        <th className="l">
                          {w.i + 1}주 합계
                          <span className="muted small"> {mo}/{w.from}~{mo}/{w.to}</span>
                          {(() => {
                            // 평일 | 주말·공휴일 (지금 보는 지점 기준)
                            const pick = one ?? null;
                            const off = (d: number) => dow(d) >= 5 || !!holidayOn(d);
                            const wd = sumOf(pick, w.days.filter((d) => !off(d)));
                            const wkend = sumOf(pick, w.days.filter(off));
                            return (
                              <span className="wk-split">
                                평일 {sm(wd)} <i>|</i> <em>주말·공휴일 {sm(wkend)}</em>
                              </span>
                            );
                          })()}
                        </th>
                        {one ? (
                          <>
                            <td className="r">
                              {sym}
                              {fullAmt(sumOf(one, w.days))}
                              {one.area ? <small className="per">평당 {fullAmt(sumOf(one, w.days) / one.area)}</small> : null}
                              <Krw b={one} days={w.days} />
                            </td>
                            <td className="r muted">{w.days.reduce((a, d) => a + c(one, d), 0) || ''}</td>
                            <td />
                          </>
                        ) : (
                          <>
                            {shown.map((b) => (
                              <td key={b.sid} className="r">
                                {sym}
                                {fullAmt(sumOf(b, w.days))}
                                {b.area ? <small className="per">평당 {fullAmt(sumOf(b, w.days) / b.area)}</small> : null}
                                <Krw b={b} days={w.days} />
                              </td>
                            ))}
                            {shown.length > 1 && (
                              <td className="r sep">
                                {sym}
                                {fullAmt(sumOf(null, w.days))}
                                <Krw b={null} days={w.days} />
                              </td>
                            )}
                          </>
                        )}
                      </tr>
                    )}
                  </WeekBlock>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">
            <span className="legend-chip we" /> 주말 <span className="legend-chip hol" /> 공휴일{holidayCode ? ` (${holidayCode})` : ''} · 금액 단위 {money ?? '(설정 › 매장 설정에서 판매 통화를 골라 주세요)'}
            {needKrw ? ` · ${tSym} = 판매일 ECOS 환율로 환산` : ''} · 평당은 지점별 (설정에서 평수를 넣은 지점만)
          </p>
        </div>
      )}
    </div>
  );
}
const WeekBlock = ({ children }: { children: React.ReactNode }) => <>{children}</>;

type Wk = { i: number; days: number[]; from: number; to: number };
/** 주차별 꺾은선: 합계(굵게) + 지점별(가늘게) */
function WeekChart({
  weeks,
  m,
  color,
  branches,
  sumOf,
  sym,
  convOf,
  tSym,
  target,
  picked,
  onPick,
}: {
  weeks: Wk[];
  m: number;
  color: string;
  branches: Br[];
  sumOf: (b: Br | null, days: number[]) => number;
  sym: string;
  convOf?: (b: Br | null, days: number[]) => number | null;
  tSym: string;
  target: 'KRW' | 'USD';
  picked: number | null;
  onPick: (i: number) => void;
}) {
  // 지점이 많으면 처음엔 합계 선만 (범례에서 지점을 눌러 켜기)
  const [hide, setHide] = useState<Set<string>>(() => new Set(branches.length > 6 ? branches.map((b) => b.sid) : []));
  // 휴대폰: 그림 폭을 좁게 잡아서 (화면에 꽉 차게 늘어나니) 선·글씨가 더 크게 보이게
  const mobile = useIsMobile();
  const W = mobile ? 380 : 560;
  const L = mobile ? 46 : 50;
  const R = mobile ? 24 : 26;
  const top = 44;
  const bottom = mobile ? 236 : 210;
  const H = mobile ? 278 : 252;
  if (!weeks.length) return <div className="sales-chart muted small">이 달 판매 데이터가 없어요.</div>;
  const series = [
    { key: 'all', name: '합계', color, vals: weeks.map((w) => sumOf(null, w.days)), main: true, b: null as Br | null },
    ...(branches.length > 1 ? branches.map((b) => ({ key: b.sid, name: b.name, color: b.color, vals: weeks.map((w) => sumOf(b, w.days)), main: false, b: b as Br | null })) : []),
  ].filter((s) => !hide.has(s.key));
  const max = Math.max(1, ...series.flatMap((s) => s.vals));
  const x = (i: number) => (weeks.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (weeks.length - 1));
  const y = (v: number) => bottom - (v / max) * (bottom - top);
  const line = (vals: number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const toggle = (k: string) =>
    setHide((h) => {
      const n = new Set(h);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  return (
    <div className="sales-chart">
      <div className="chart-legend">
        {[{ key: 'all', name: '합계', color }, ...(branches.length > 1 ? branches.map((b) => ({ key: b.sid, name: b.name, color: b.color })) : [])].map((s) => (
          <button key={s.key} className={`lg ${hide.has(s.key) ? 'off' : ''}`} onClick={() => toggle(s.key)} title="눌러서 숨기기/보이기">
            <span className="lg-line" style={{ background: s.color, height: s.key === 'all' ? 3 : 2 }} />
            {s.name}
          </button>
        ))}
        {branches.length > 1 && (
          <span className="lg-all">
            <button className="link" onClick={() => setHide(new Set(branches.map((b) => b.sid)))} title="지점 선을 모두 숨겨요 (합계는 그대로)">
              지점 모두 끄기
            </button>
            <button className="link" onClick={() => setHide(new Set())} title="모든 선을 보여요">
              모두 켜기
            </button>
          </span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="주차별 판매 금액">
        {[0, 0.5, 1].map((g) => (
          <g key={g}>
            <line x1={L} x2={W - R} y1={y(max * g)} y2={y(max * g)} className="sc-grid" />
            <text x={L - 6} y={y(max * g) + 4} className="sc-axis" textAnchor="end">
              {sym}
              {sm(max * g)}
            </text>
          </g>
        ))}
        {/* 합계(굵고 옅게)를 먼저 그리고 지점 선을 위에 — 지점 하나가 합계와 거의 같아도 보이게 */}
        {series.map((s) => (
            <g key={s.key}>
              <path d={line(s.vals)} fill="none" stroke={s.color} strokeWidth={s.main ? 5 : 2} strokeLinejoin="round" strokeLinecap="round" opacity={s.main ? 0.45 : 0.95} />
              {s.vals.map((v, i) => (
                <circle key={i} cx={x(i)} cy={y(v)} r={s.main ? 4 : 2.6} fill="#fff" stroke={s.color} strokeWidth={s.main ? 2 : 1.5}>
                  <title>
                    {s.name} {weeks[i].i + 1}주: {fullAmt(v)}
                  </title>
                </circle>
              ))}
              {/* 금액 글씨: 합계 선, 또는 합계를 끄고 지점 1~2개만 보일 때 그 지점 */}
              {(s.main || (!series.some((x) => x.main) && series.length <= 2)) &&
                s.vals.map((v, i) => (
                  <text key={i} x={x(i)} y={y(v) - (convOf ? 20 : 9)} textAnchor="middle" className="sc-val">
                    {sym}
                    {sm(v)}
                    {convOf && convOf(s.b, weeks[i].days) !== null && (
                      <tspan x={x(i)} dy={11} className="sc-conv">
                        {tSym}
                        {shortConv(convOf(s.b, weeks[i].days)!, target)}
                      </tspan>
                    )}
                  </text>
                ))}
            </g>
          ))}
        {weeks.map((w, i) => (
          <g key={w.i} className={`wk-hit ${picked === w.i ? 'on' : ''}`} onClick={() => onPick(w.i)}>
            {/* 주 전체 세로 띠를 눌러도 됨 */}
            <rect x={x(i) - 22} y={top - 18} width={44} height={bottom - top + 52} rx={8} className="wk-band">
              <title>{w.i + 1}주 날짜별·지점별 보기</title>
            </rect>
            <text x={x(i)} y={bottom + 18} textAnchor="middle" className="sc-wk">
              {w.i + 1}주
            </text>
            <text x={x(i)} y={bottom + 31} textAnchor="middle" className="sc-range">
              {m}/{w.from}~{m}/{w.to}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/** 달력: 주 × 요일 금액 · 평일 / 주말 합 (주말 붉게 · 공휴일 보라) */
function MonthCalendar({
  month,
  weeks,
  branches,
  holidayOn,
  etaOn,
  sym,
  conv,
  tSym,
  target,
  picked,
  onPick,
}: {
  month: string;
  weeks: { i: number; days: number[] }[];
  branches: Br[];
  holidayOn: (d: number) => string | undefined;
  etaOn?: (d: number) => string[] | undefined;
  sym: string;
  conv?: (d: number, amt: number) => number | null;
  tSym: string;
  target: 'KRW' | 'USD';
  picked: number | null;
  onPick: (i: number) => void;
}) {
  const [y, mo] = month.split('-').map(Number);
  const val = (d: number) => branches.reduce((a, b) => a + (b.data.days[pad(d)] ?? 0), 0);
  const has = (d: number) => branches.some((b) => b.data.days[pad(d)] !== undefined);
  const dow = (d: number) => (new Date(y, mo - 1, d).getDay() + 6) % 7;
  const off = (d: number) => dow(d) >= 5 || !!holidayOn(d);
  const grid = weeksOf(month);
  const all = weeks.flatMap((w) => w.days).filter(has);
  const avg = (pred: (d: number) => boolean) => {
    const ds = all.filter(pred);
    return ds.length ? ds.reduce((a, d) => a + val(d), 0) / ds.length : 0;
  };
  const sumConv = (ds: number[]) => ds.reduce((a, d) => a + (has(d) ? conv?.(d, val(d)) ?? 0 : 0), 0);
  const wdAvg = avg((d) => !off(d));
  const offAvg = avg(off);
  return (
    <div className="sales-week-wrap">
      <table className="sales-week">
        <thead>
          <tr>
            <th />
            {['월', '화', '수', '목', '금', '토', '일'].map((d, i) => (
              <th key={d} className={i >= 5 ? 'we' : ''}>
                {d}
              </th>
            ))}
            <th className="sep">평일</th>
            <th className="we">주말</th>
          </tr>
        </thead>
        <tbody>
          {grid.map((w, wi) => {
            const days = w.filter((d): d is number => d !== null);
            const wd = days.filter((d) => !off(d)).reduce((a, d) => a + val(d), 0);
            const we = days.filter(off).reduce((a, d) => a + val(d), 0);
            return (
              <tr key={wi} className={picked === wi ? 'picked' : ''}>
                <th>
                  <button className="wk-btn" onClick={() => onPick(wi)} title="이 주 날짜 × 지점 표">
                    {wi + 1}주
                  </button>
                </th>
                {w.map((d, i) => {
                  const hol = d !== null ? holidayOn(d) : undefined;
                  const eta = d !== null ? etaOn?.(d) : undefined;
                  return (
                    <td
                      key={i}
                      className={`${i >= 5 ? 'we' : ''} ${hol ? 'hol' : ''} ${eta ? 'eta' : ''} ${d === null ? 'out' : ''}`}
                      title={[d !== null && has(d) ? `${mo}/${d}${hol ? ` ${hol}` : ''} ${sym}${fullAmt(val(d))}` : hol, eta ? `🚢 ETA (도착): ${eta.join(', ')}` : ''].filter(Boolean).join('\n') || undefined}
                    >
                      {d !== null && (
                        <>
                          <span className="sw-d">
                            {d}
                            {hol && <span className="sw-hol">{hol}</span>}
                          </span>
                          <span className="sw-v">{has(d) ? sm(val(d)) : ''}</span>
                          {conv && has(d) && conv(d, val(d)) !== null && <span className="sw-c">{tSym}{shortConv(conv(d, val(d))!, target)}</span>}
                        </>
                      )}
                    </td>
                  );
                })}
                <td className="sum sep" title={`${sym}${fullAmt(wd)}`}>
                  {wd ? sm(wd) : ''}
                  {conv && wd ? <span className="sw-c">{tSym}{shortConv(sumConv(days.filter((d) => !off(d))), target)}</span> : null}
                </td>
                <td className="sum we" title={`${sym}${fullAmt(we)}`}>
                  {we ? sm(we) : ''}
                  {conv && we ? <span className="sw-c">{tSym}{shortConv(sumConv(days.filter(off)), target)}</span> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="sales-avg">
        <span>
          평일 하루 평균 <b>{sym}{fullAmt(wdAvg)}</b>
        </span>
        <span className="we">
          주말·공휴일 하루 평균 <b>{sym}{fullAmt(offAvg)}</b>
        </span>
        {wdAvg > 0 && offAvg > 0 && <span className="muted small">주말이 평일의 {(offAvg / wdAvg).toFixed(1)}배</span>}
      </div>
      <p className="muted small">
        <span className="legend-chip we" /> 주말 <span className="legend-chip hol" /> 공휴일 (주말에 포함) <span className="legend-chip eta" /> ETA (주문 제품 도착) · 주 이름이나 그래프의 점을 누르면 그 주 자세히
      </p>
    </div>
  );
}

/** 연간 보기: 그 해 1~12월 판매 (합계 + 지점 선 그래프 · 월별 표, 달을 누르면 그 달 월별 보기로) */
function YearView({
  year,
  branchIds,
  total,
  krwOf,
  nameOf,
  colorOf,
  color,
  money,
  target,
  tSym,
  mobile,
  has,
  onPickMonth,
}: {
  year: string;
  branchIds: string[];
  total: (m: string, sid?: string) => number;
  krwOf: (m: string, sid?: string) => number | null;
  nameOf: (sid: string) => string;
  colorOf: (sid: string) => string;
  color: string;
  money?: string;
  target: 'KRW' | 'USD';
  tSym: string;
  mobile: boolean;
  has: (m: string) => boolean;
  onPickMonth: (m: string) => void;
}) {
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`);
  const withData = months.filter(has);
  const ids = branchIds.filter((sid) => withData.some((m) => total(m, sid)));
  const [hide, setHide] = useState<Set<string>>(() => new Set(ids.length > 6 ? ids : []));
  const sym = money ? curSym(money) : '';
  const yearTotal = withData.reduce((a, m) => a + total(m), 0);
  const convs = withData.map((m) => krwOf(m));
  const yearConv = convs.length && convs.every((x) => x !== null) ? convs.reduce((a, x) => a + (x ?? 0), 0) : null;
  const avg = withData.length ? yearTotal / withData.length : 0;
  // 그래프: 환산(원화 KRW / 외화 USD)을 고르면 그 돈으로 — 환율이 빠진 달이 있으면 현지 통화 그대로
  const useConv = !!money && money !== target && withData.every((m) => krwOf(m) !== null);
  const val = (m: string, sid?: string) => (useConv ? krwOf(m, sid) ?? 0 : total(m, sid));
  const unit = useConv ? tSym : sym;
  const fmtS = (v: number) => (useConv ? shortConv(v, target) : sm(v));
  const fmtF = (v: number) => (useConv ? fmtConv(v, target) : fullAmt(v));
  const [hot, setHot] = useState<string | null>(null); // 올린 지점 선 → 그 선 금액 보이기
  // 그래프 (월별 합계 + 지점)
  const W = mobile ? 380 : 1000;
  const L = mobile ? 46 : 54;
  const R = 16;
  const top = 30;
  const bottom = mobile ? 210 : 200;
  const H = bottom + 30;
  const series = [
    { key: 'all', name: '합계', color, vals: months.map((m) => (has(m) ? val(m) : null)), main: true },
    ...(ids.length > 1 ? ids.map((sid) => ({ key: sid, name: nameOf(sid), color: colorOf(sid), vals: months.map((m) => (has(m) ? val(m, sid) : null)), main: false })) : []),
  ].filter((x) => !hide.has(x.key));
  const max = Math.max(1, ...series.flatMap((x) => x.vals.filter((v): v is number => v !== null)));
  const x = (i: number) => L + (i * (W - L - R)) / 11;
  const y = (v: number) => bottom - (v / max) * (bottom - top);
  const path = (vals: (number | null)[]) => {
    let d = '';
    let pen = false;
    vals.forEach((v, i) => {
      if (v === null) {
        pen = false;
        return;
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
      pen = true;
    });
    return d;
  };
  const toggle = (k: string) =>
    setHide((h) => {
      const n = new Set(h);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  if (!withData.length) return <p className="muted small">{year}년 판매 데이터가 없어요.</p>;
  return (
    <div className="sales-year">
      <p className="muted small year-sum">
        {year}년 합계{' '}
        <b className="ink">
          {sym}
          {fullAmt(yearTotal)}
        </b>
        {money ? ` ${money}` : ''}
        {yearConv !== null && (
          <>
            {' '}≈ <b className="ink">{tSym}{fmtConv(yearConv, target)}</b>
          </>
        )}{' '}
        · {withData.length}개월 · 월평균 {sym}
        {fullAmt(Math.round(avg))}
      </p>
      <div className="sales-chart">
        <div className="chart-legend">
          {[{ key: 'all', name: '합계', color }, ...(ids.length > 1 ? ids.map((sid) => ({ key: sid, name: nameOf(sid), color: colorOf(sid) })) : [])].map((l) => (
            <button key={l.key} className={`lg ${hide.has(l.key) ? 'off' : ''}`} onClick={() => toggle(l.key)} onMouseEnter={() => setHot(l.key)} onMouseLeave={() => setHot(null)} title="눌러서 숨기기/보이기 · 올리면 그 선 금액">
              <span className="lg-line" style={{ background: l.color, height: l.key === 'all' ? 3 : 2 }} />
              {l.name}
            </button>
          ))}
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${year}년 월별 판매 금액`}>
          {[0, 0.5, 1].map((g) => (
            <g key={g}>
              <line x1={L} x2={W - R} y1={y(max * g)} y2={y(max * g)} className="sc-grid" />
              <text x={L - 6} y={y(max * g) + 4} className="sc-axis" textAnchor="end">
                {unit}
                {fmtS(max * g)}
              </text>
            </g>
          ))}
          {series.map((sr) => (
            <g key={sr.key} onMouseEnter={() => !sr.main && setHot(sr.key)} onMouseLeave={() => !sr.main && setHot(null)}>
              {!sr.main && <path d={path(sr.vals)} fill="none" stroke="transparent" strokeWidth={14} />}
              <path d={path(sr.vals)} fill="none" stroke={sr.color} strokeWidth={sr.main ? 5 : 2} strokeLinejoin="round" strokeLinecap="round" opacity={sr.main ? 0.45 : 0.95} />
              {sr.vals.map((v, i) =>
                v === null ? null : (
                  <circle key={i} cx={x(i)} cy={y(v)} r={sr.main ? 4 : 2.6} fill="#fff" stroke={sr.color} strokeWidth={sr.main ? 2 : 1.5} className="yr-pt" onClick={() => onPickMonth(months[i])}>
                    <title>
                      {sr.name} {i + 1}월: {unit}
                      {fmtF(v)} (누르면 그 달 보기)
                    </title>
                  </circle>
                ),
              )}
              {/* 금액: 합계는 늘 · 지점 선은 올렸을 때나 지점이 하나만 보일 때 */}
              {(sr.main ? !mobile && !(hot && hot !== 'all') : hot === sr.key || series.filter((z) => !z.main).length === 1) &&
                sr.vals.map((v, i) =>
                  v === null ? null : (
                    <text key={`t${i}`} x={x(i)} y={y(v) - (sr.main ? 9 : 7)} textAnchor="middle" className={`sc-val ${sr.main ? '' : 'sc-val-br'}`} style={sr.main ? undefined : { fill: sr.color }}>
                      {unit}
                      {fmtS(v)}
                    </text>
                  ),
                )}
            </g>
          ))}
          {months.map((m, i) => (
            <text key={m} x={x(i)} y={bottom + 18} textAnchor="middle" className="sc-wk">
              {i + 1}월
            </text>
          ))}
        </svg>
      </div>
      <div className="sales-table-wrap">
        <table className="sales-table yr-table">
          <thead>
            <tr>
              <th className="l">월</th>
              <th className="r">
                합계 {money && <span className="cur-tag">{money}</span>}
              </th>
              {!mobile &&
                ids.map((sid) => (
                  <th key={sid} className="r">
                    <span className="br-dot" style={{ background: colorOf(sid) }} />
                    {nameOf(sid)}
                  </th>
                ))}
            </tr>
          </thead>
          <tbody>
            {months.map((m, i) => {
              const ok = has(m);
              const kk = ok ? krwOf(m) : null;
              return (
                <tr key={m} className={ok ? 'yr-row' : 'yr-empty'} onClick={() => ok && onPickMonth(m)} title={ok ? '누르면 그 달 월별 보기' : undefined}>
                  <th className="l">{i + 1}월</th>
                  <td className="r">
                    {ok ? (
                      <>
                        <b>
                          {sym}
                          {fullAmt(total(m))}
                        </b>
                        {kk !== null && <small className="krw">{tSym}{fmtConv(kk, target)}</small>}
                      </>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  {!mobile &&
                    ids.map((sid) => (
                      <td key={sid} className="r">
                        {ok && total(m, sid) ? (
                          <>
                            {sym}
                            {fullAmt(total(m, sid))}
                            {/* 지점도 환산 금액 (외화 업체) */}
                            {kk !== null && (() => {
                              const kb = krwOf(m, sid);
                              return kb !== null ? <small className="krw">{tSym}{fmtConv(kb, target)}</small> : null;
                            })()}
                          </>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                    ))}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th className="l">합계</th>
              <td className="r">
                <b>
                  {sym}
                  {fullAmt(yearTotal)}
                </b>
                {yearConv !== null && <small className="krw">{tSym}{fmtConv(yearConv, target)}</small>}
              </td>
              {!mobile &&
                ids.map((sid) => (
                  <td key={sid} className="r">
                    {sym}
                    {fullAmt(withData.reduce((a, m) => a + total(m, sid), 0))}
                    {yearConv !== null && (() => {
                      const cs = withData.map((m) => (total(m, sid) ? krwOf(m, sid) : 0));
                      return cs.every((x) => x !== null) ? <small className="krw">{tSym}{fmtConv(cs.reduce<number>((a, x) => a + (x ?? 0), 0), target)}</small> : null;
                    })()}
                  </td>
                ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

/** 업체 비교: 판매데이터 업체들을 원화(또는 달러)로 바꿔서 그 해 월별로 같이 보기 */
function CompareView({
  companies,
  mobile,
  coSelect,
  target,
  onTarget,
}: {
  companies: Company[];
  mobile: boolean;
  coSelect: React.ReactNode;
  target: 'KRW' | 'USD';
  onTarget: (t: 'KRW' | 'USD') => void;
}) {
  const { months: docs, ready } = useSales(companies.flatMap((c) => c.storeCodes ?? []));
  // 업체 → 달 → 날 → 금액 (지점 합)
  const byCo = useMemo(() => {
    const coOf = new Map<string, Company>();
    for (const c of companies) for (const code of c.storeCodes ?? []) coOf.set(code, c);
    const m = new Map<string, Map<string, Record<string, number>>>();
    const cnt = new Map<string, Map<string, Set<string>>>();
    for (const d of docs) {
      const c = coOf.get(d.code);
      if (!c) continue;
      const mm = m.get(c.id) ?? new Map<string, Record<string, number>>();
      const days = { ...(mm.get(d.month) ?? {}) };
      const cm = cnt.get(c.id) ?? new Map<string, Set<string>>();
      const set = cm.get(d.month) ?? new Set<string>();
      for (const [sid, b] of Object.entries(d.branches)) {
        let any = false;
        for (const [dd, v] of Object.entries(b.days ?? {})) {
          days[dd] = (days[dd] ?? 0) + v;
          if (v) any = true;
        }
        if (any) set.add(sid);
      }
      mm.set(d.month, days);
      m.set(c.id, mm);
      cm.set(d.month, set);
      cnt.set(c.id, cm);
    }
    return { days: m, stores: cnt };
  }, [docs, companies]);
  // 비교 기준: 업체 합계 / 매장 평균 (그 달 판매가 있는 매장 수로 나눔)
  const [per, setPer] = useState<'total' | 'avg'>(() => (store.get('gd:cmpPer') === 'avg' ? 'avg' : 'total'));
  const pickPer = (v: 'total' | 'avg') => {
    setPer(v);
    store.set('gd:cmpPer', v);
  };
  const avg = per === 'avg';
  const storesOf = (c: Company, m: string) => byCo.stores.get(c.id)?.get(m)?.size ?? 0;
  const allMonths = [...new Set(docs.map((d) => d.month))].sort();
  const years = [...new Set(allMonths.map((m) => m.slice(0, 4)))];
  const [yr, setYr] = useState<string | null>(null);
  const year = yr && years.includes(yr) ? yr : years[years.length - 1] ?? String(new Date().getFullYear());
  const yIdx = years.indexOf(year);
  const fx = useFxRates([...companies.map((c) => c.salesCurrency ?? ''), 'USD'], allMonths.length ? [prevMonth(allMonths[0]), ...allMonths] : []);
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${pad(i + 1)}`);
  // 업체·달 → 환산 금액 (환율이 하루라도 없으면 null)
  const valOf = (c: Company, m: string, t: 'KRW' | 'USD' = target, perStore = avg): number | null | undefined => {
    const days = byCo.days.get(c.id)?.get(m);
    if (!days) return undefined;
    const conv = makeConv(fx, c.salesCurrency, t);
    let sum = 0;
    for (const [dd, v] of Object.entries(days)) {
      const r = conv(`${m}-${dd}`, v);
      if (r === null) return null;
      sum += r;
    }
    if (perStore) {
      const n = storesOf(c, m);
      return n ? sum / n : undefined;
    }
    return sum;
  };
  const rows = companies.map((c) => {
    const vals = months.map((m) => valOf(c, m));
    const ok = vals.filter((v): v is number => typeof v === 'number');
    // 그래프 점 위 글씨: 원화 · 달러 둘 다
    const raw = months.map((m) => valOf(c, m, target, false));
    const cnt = months.map((m) => storesOf(c, m));
    return { c, vals, raw, cnt, total: ok.reduce((a, v) => a + v, 0), missing: vals.some((v) => v === null) };
  });
  const grand = rows.reduce((a, r) => a + r.total, 0);
  // 매장 평균일 때 맨 아래 줄: 그 달 전체 판매 ÷ 전체 매장 수
  const allAvg = (i: number) => {
    const sum = rows.reduce((a, r) => a + (typeof r.raw[i] === 'number' ? (r.raw[i] as number) : 0), 0);
    const n = rows.reduce((a, r) => a + (typeof r.raw[i] === 'number' ? r.cnt[i] : 0), 0);
    return n ? sum / n : 0;
  };
  const lastCnt = (r: { cnt: number[] }) => [...r.cnt].reverse().find((n) => n > 0) ?? 0;
  // 표: 데이터가 있는 달만 칸으로
  const dataIdx = months.map((_, i) => i).filter((i) => rows.some((r) => r.vals[i] !== undefined));
  const tSym = target === 'USD' ? '$' : '₩';
  const short = (n: number) => `${tSym}${shortConv(n, target)}`;
  const [hide, setHide] = useState<Set<string>>(new Set());
  // 휴대폰: 점을 누르면 그 달 금액 말풍선 (다시 누르거나 빈 곳을 누르면 닫힘)
  const [tip, setTip] = useState<{ id: string; i: number } | null>(null);
  // 그래프
  const W = mobile ? 380 : 1000;
  const L = mobile ? 46 : 56;
  const R = 16;
  const top = mobile ? 24 : 32;
  const bottom = mobile ? 210 : 240;
  const H = bottom + 30;
  const shown = rows.filter((r) => !hide.has(r.c.id));
  const max = Math.max(1, ...shown.flatMap((r) => r.vals.filter((v): v is number => typeof v === 'number')));
  const x = (i: number) => L + (i * (W - L - R)) / 11;
  const y = (v: number) => bottom - (v / max) * (bottom - top);
  const path = (vals: (number | null | undefined)[]) => {
    let d = '';
    let pen = false;
    vals.forEach((v, i) => {
      if (typeof v !== 'number') {
        pen = false;
        return;
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
      pen = true;
    });
    return d;
  };
  return (
    <div className="sales-compare">
      <div className="sales-bar">
        <div className="month-nav">
          <button disabled={yIdx <= 0} onClick={() => setYr(years[yIdx - 1])} aria-label="이전 해">
            ◀
          </button>
          <b>{year}년</b>
          <button disabled={yIdx >= years.length - 1} onClick={() => setYr(years[yIdx + 1])} aria-label="다음 해">
            ▶
          </button>
        </div>
        {coSelect}
        <div className={`mode-slide small ${avg ? 'export' : 'sales'}`} role="tablist" title="매장 평균 = 그 달 판매가 있는 매장 수로 나눈 금액">
          <span className="mode-knob" />
          <button role="tab" aria-selected={!avg} onClick={() => pickPer('total')}>
            업체 합계
          </button>
          <button role="tab" aria-selected={avg} onClick={() => pickPer('avg')}>
            매장 평균
          </button>
        </div>
        <div className="conv-pick">
          <span className="muted small">비교 통화</span>
          <div className={`mode-slide small ${target === 'KRW' ? 'sales' : 'export'}`} role="tablist">
            <span className="mode-knob" />
            <button role="tab" aria-selected={target === 'KRW'} onClick={() => onTarget('KRW')}>
              원화 KRW
            </button>
            <button role="tab" aria-selected={target === 'USD'} onClick={() => onTarget('USD')}>
              외화 USD
            </button>
          </div>
        </div>
      </div>
      {!ready ? (
        <p className="muted small">불러오는 중…</p>
      ) : (
        <>
          <p className="muted small year-sum">
            {avg ? (
              <>
                {year}년 <b className="ink">매장 1곳당</b> 월 판매 비교 · 그 달 판매가 있는 매장 수로 나눔 · 판매일 환율로 {target === 'KRW' ? '원화' : '달러'} 환산
              </>
            ) : (
              <>
                {year}년 판매데이터 업체 {companies.length}곳 합계 <b className="ink">{tSym}{fmtConv(grand, target)}</b> · 판매일 환율로 {target === 'KRW' ? '원화' : '달러'} 환산
              </>
            )}
          </p>
          <div className="sales-chart">
            <div className="chart-legend">
              {rows.map((r) => (
                <button
                  key={r.c.id}
                  className={`lg ${hide.has(r.c.id) ? 'off' : ''}`}
                  onClick={() =>
                    setHide((h) => {
                      const n = new Set(h);
                      if (n.has(r.c.id)) n.delete(r.c.id);
                      else n.add(r.c.id);
                      return n;
                    })
                  }
                  title="눌러서 숨기기/보이기"
                >
                  <span className="lg-line" style={{ background: r.c.color ?? '#999', height: 3 }} />
                  {r.c.team && <span className="team-tag">{r.c.team}조</span>}
                  {r.c.name}
                </button>
              ))}
            </div>
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${year}년 업체별 월 판매 비교`} onClick={() => setTip(null)}>
              {[0, 0.5, 1].map((g) => (
                <g key={g}>
                  <line x1={L} x2={W - R} y1={y(max * g)} y2={y(max * g)} className="sc-grid" />
                  <text x={L - 6} y={y(max * g) + 4} className="sc-axis" textAnchor="end">
                    {short(max * g)}
                  </text>
                </g>
              ))}
              {shown.map((r) => (
                <g key={r.c.id}>
                  <path d={path(r.vals)} fill="none" stroke={r.c.color ?? '#999'} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
                  {r.vals.map((v, i) =>
                    typeof v === 'number' ? (
                      <g key={i}>
                        <circle cx={x(i)} cy={y(v)} r={tip?.id === r.c.id && tip.i === i ? 5 : 3} fill={tip?.id === r.c.id && tip.i === i ? (r.c.color ?? '#999') : '#fff'} stroke={r.c.color ?? '#999'} strokeWidth={1.8}>
                          <title>
                            {r.c.name} {i + 1}월: {tSym}
                            {fmtConv(v, target)}
                          </title>
                        </circle>
                        {!mobile && (
                          <text x={x(i)} y={y(v) - 9} textAnchor="middle" className="sc-val cmp-val" style={{ fill: r.c.color ?? '#3b2a28' }}>
                            {short(v)}
                          </text>
                        )}
                        {mobile && (
                          // 손가락으로 누르기 쉽게 보이지 않는 큰 원
                          <circle
                            cx={x(i)}
                            cy={y(v)}
                            r={13}
                            fill="transparent"
                            className="cmp-hit"
                            onClick={(e) => {
                              e.stopPropagation();
                              setTip((t) => (t && t.id === r.c.id && t.i === i ? null : { id: r.c.id, i }));
                            }}
                          />
                        )}
                      </g>
                    ) : null,
                  )}
                </g>
              ))}
              {months.map((m, i) => (
                <text key={m} x={x(i)} y={bottom + 18} textAnchor="middle" className="sc-wk">
                  {i + 1}월
                </text>
              ))}
              {/* 휴대폰: 누른 점의 금액 (맨 위에 그림) */}
              {mobile &&
                tip &&
                (() => {
                  const row = shown.find((x2) => x2.c.id === tip.id);
                  const v = row?.vals[tip.i];
                  if (!row || typeof v !== 'number') return null;
                  const label = `${tip.i + 1}월 ${tSym}${fmtConv(v, target)}`;
                  const name = row.c.name.length > 16 ? `${row.c.name.slice(0, 15)}…` : row.c.name;
                  const bw = Math.max(label.length * 7.4, name.length * 6.2) + 18;
                  const bh = 38;
                  const cx = Math.min(Math.max(x(tip.i), L + bw / 2), W - R - bw / 2 + 12);
                  const above = y(v) - bh - 10 > 0;
                  const by = above ? y(v) - bh - 10 : y(v) + 10;
                  return (
                    <g className="cmp-tip" pointerEvents="none">
                      <rect x={cx - bw / 2} y={by} width={bw} height={bh} rx={8} fill="#fff" stroke={row.c.color ?? '#999'} strokeWidth={1.5} />
                      <text x={cx} y={by + 15} textAnchor="middle" className="cmp-tip-name">
                        {name}
                      </text>
                      <text x={cx} y={by + 31} textAnchor="middle" className="cmp-tip-val" style={{ fill: row.c.color ?? '#3b2a28' }}>
                        {label}
                      </text>
                    </g>
                  );
                })()}
            </svg>
          </div>
          {/* 휴대폰: 업체별 연 합계 · 비중 / 컴퓨터: 월 × 업체 표 */}
          {mobile ? (
            <table className="sales-table vt-table cmp-table">
              <thead>
                <tr>
                  <th className="l">업체</th>
                  <th className="r">{avg ? '매장당 연 합계' : `${year}년 합계`}</th>
                  <th className="r">{avg ? '매장 수' : '비중'}</th>
                </tr>
              </thead>
              <tbody>
                {[...rows].sort((a, b) => b.total - a.total).map((r) => (
                  <tr key={r.c.id}>
                    <th className="l">
                      <span className="br-dot" style={{ background: r.c.color ?? '#999' }} />
                      {r.c.team && <span className="team-tag">{r.c.team}조</span>}
                      <b>{r.c.name}</b>
                      {r.missing && <span className="muted small vt-sub">환율 없는 달은 빠짐</span>}
                    </th>
                    <td className="r">{r.total ? `${tSym}${fmtConv(r.total, target)}` : '—'}</td>
                    <td className="r">{avg ? `${lastCnt(r)}곳` : grand ? `${((r.total / grand) * 100).toFixed(1)}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="sales-table-wrap">
              <table className="sales-table yr-table cmp-table">
                <thead>
                  <tr>
                    <th className="l">업체</th>
                    {dataIdx.map((i) => (
                      <th key={i} className="r">
                        {i + 1}월
                      </th>
                    ))}
                    <th className="r">{avg ? '매장당 연 합계' : '합계'}</th>
                    <th className="r">{avg ? '매장 수' : '비중'}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.c.id}>
                      <th className="l">
                        <span className="br-dot" style={{ background: r.c.color ?? '#999' }} />
                        {r.c.team && <span className="team-tag">{r.c.team}조</span>}
                        {r.c.name}
                      </th>
                      {dataIdx.map((i) => {
                        const v = r.vals[i];
                        return (
                          <td key={i} className="r">
                            {v === undefined ? <span className="muted">—</span> : v === null ? <span className="warn small">환율 없음</span> : `${tSym}${fmtConv(Math.round(v), target)}`}
                            {avg && v !== undefined && <small className="krw">{r.cnt[i]}곳</small>}
                          </td>
                        );
                      })}
                      <td className="r">
                        <b>{r.total ? `${tSym}${fmtConv(Math.round(r.total), target)}` : '—'}</b>
                      </td>
                      <td className="r">{avg ? `${lastCnt(r)}곳` : grand ? `${((r.total / grand) * 100).toFixed(1)}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th className="l">{avg ? '전체 매장 평균' : '합계'}</th>
                    {dataIdx.map((i) => (
                      <td key={i} className="r">
                        <b>
                          {tSym}
                          {fmtConv(
                            Math.round(avg ? allAvg(i) : rows.reduce((a, r) => a + (typeof r.vals[i] === 'number' ? (r.vals[i] as number) : 0), 0)),
                            target,
                          )}
                        </b>
                      </td>
                    ))}
                    <td className="r">
                      <b>
                        {tSym}
                        {fmtConv(Math.round(avg ? dataIdx.reduce((a, i) => a + allAvg(i), 0) : grand), target)}
                      </b>
                    </td>
                    <td className="r">{avg ? `${rows.reduce((a, r) => a + lastCnt(r), 0)}곳` : '100%'}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          {rows.some((r) => !r.c.salesCurrency) && <p className="warn small">판매 통화를 안 고른 업체는 환산이 안 돼서 빠져요 — 설정 › 매장 설정 ⚙ 에서 통화를 골라 주세요.</p>}
        </>
      )}
    </div>
  );
}

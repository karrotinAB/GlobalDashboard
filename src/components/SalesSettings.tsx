// 설정: 판매 데이터 — 매장(지점) 평수 입력 + 관리자용 API 연결
import { isDomesticExport } from '../types';
import { useIsMobile } from '../lib/useMobile';
import { useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { db, functions } from '../firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { DATA_MODE, useLookups, useStore } from '../data/store';
import { companyExportForm, companyNick, guessCurrency, SALES_CURRENCIES, useSales, useSalesStatus, useStoreBranches, useStoreCurrencies, useStoreForms, useStoreNicks, useStorePolicies, isFranchisePolicy } from '../lib/sales';
import type { Company } from '../types';
import { Modal } from './ui';
import { useAccess } from './AuthGate';

/** 판매 API 지점 약자처럼 생겼는지 (서버 규칙과 같게) */
const looksAbbr = (a?: string) => /^[A-Za-z0-9][A-Za-z0-9 ._\-&]{0,15}$/.test((a ?? '').trim());

/** 지점별 평수 (판매 데이터에 나온 지점 + 직접 추가) */
export function StoreAreaSection() {
  const { companies } = useLookups();
  const own = companies.filter((c) => !c.team && c.kind !== 'other' && c.storeCodes?.length); // 그외(구분)는 매장 설정에 안 나옴
  const allCodes = own.flatMap((c) => c.storeCodes ?? []);
  const { months } = useSales(allCodes);
  // 지점 목록·이름: ERP 거래처 정보(BRANCH_NAME). 서버가 7일 보관하니 들어올 때마다 불러도 괜찮음
  const branchNames = useStoreBranches(allCodes);
  // 수출 형태 (직수출 / 구매확인서): 거래처 정보에서 같이 불러옴 → 업체에 적어 둠. 구매확인서로 처음 잡히면 수출 통화 KRW
  const forms = useStoreForms(allCodes);
  const { save: saveCo } = useStore();
  // 업체 약자 (인보이스 번호 앞): 거래처 정보 STORE_NICK_NAME → 비어 있거나 예전에 자동으로 넣은 값이면 넣음 (직접 고친 건 그대로)
  const [nicks, nickCodes] = useStoreNicks(allCodes);
  const nicksSig = JSON.stringify(nicks);
  useEffect(() => {
    for (const c of own) {
      const n = companyNick(c.storeCodes, nicks);
      if (!n || n === c.invoiceCode) continue;
      if (c.invoiceCode && c.invoiceCode !== c.invoiceCodeAuto) continue;
      saveCo('companies', { ...c, invoiceCode: n, invoiceCodeAuto: n });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nicksSig]);
  // 수출 통화: 새로 추가한 업체(erpCurrency)만 거래처 정보 CURRENCY 로 — 예전 업체 · 직접 고른 건 그대로
  const currencies = useStoreCurrencies(allCodes);
  const curSig = JSON.stringify(currencies);
  useEffect(() => {
    for (const c of own) {
      if (!c.erpCurrency) continue;
      const cur = companyExportForm(c.storeCodes, currencies);
      if (!cur) continue;
      const v = cur === 'USD' ? undefined : cur;
      if (v !== c.exportCurrency) saveCo('companies', { ...c, exportCurrency: v });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curSig]);
  // 로열티: 거래처 정보 OUT_RATE_POLICY 가 '프랜차이즈 출고율' 인 매장이 있으면 기본으로 로열티 매장 (한 번만 켬 — ⚙ 에서 끄면 그대로)
  const [policies, policyCodes] = useStorePolicies(allCodes);
  const polSig = JSON.stringify(policies);
  useEffect(() => {
    for (const c of own) {
      if (c.royaltyErp) continue;
      const fr = Object.entries(policies).some(([sid, p]) => isFranchisePolicy(p) && (c.storeCodes ?? []).some((code) => sid.startsWith(code)));
      if (!fr) continue;
      saveCo('companies', { ...c, royalty: true, salesOn: true, royaltyErp: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [polSig]);
  const formsSig = JSON.stringify(forms);
  useEffect(() => {
    for (const c of own) {
      const f = companyExportForm(c.storeCodes, forms);
      if (!f || f === c.exportForm) continue;
      if (c.erpCurrency) {
        saveCo('companies', { ...c, exportForm: f }); // 통화는 ERP CURRENCY 를 따름
        continue;
      }
      saveCo('companies', { ...c, exportForm: f, ...(isDomesticExport(f) ? { exportCurrency: 'KRW' } : c.exportCurrency === 'KRW' && isDomesticExport(c.exportForm) ? { exportCurrency: undefined } : {}) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formsSig]);
  const [loading, setLoading] = useState<'' | 'busy' | string>('');
  const codesSig = [...new Set(allCodes)].sort().join(',');
  const loadBranches = (refresh = false) => {
    if (DATA_MODE === 'local' || !codesSig) return;
    setLoading('busy');
    httpsCallable(functions, 'storeBranches', { timeout: 300000 })({ codes: codesSig.split(','), refresh })
      .then(() => setLoading(''))
      .catch((e) => setLoading(`지점 목록을 못 불러왔어요: ${(e as Error).message} (서버 함수를 올렸는지 확인해 주세요 — deploy.bat)`));
  };
  useEffect(() => {
    loadBranches();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codesSig]);
  // 휴대폰: 업체를 선택 상자로 하나씩 (길게 쌓이지 않게)
  const mobile = useIsMobile();
  const [pickId, setPickId] = useState('');
  if (!own.length) return null;
  const shownCos = mobile ? own.filter((c) => c.id === (own.some((x) => x.id === pickId) ? pickId : own[0].id)) : own;
  return (
    <section className="card">
      <h2>🏬 매장 설정</h2>
      <p className="muted small">
        <b>판매데이터</b>를 켠 업체만 판매 데이터를 가져오고 홈에 보여요. 지점별 평수를 넣으면 홈 &gt; 업체별 판매 데이터에서 <b>주차별 평당 금액</b>이 회색 선으로 같이 보여요. 지점은 판매 데이터가 들어오면 자동으로 나타나요
        지점 목록과 이름은 ERP 거래처 정보에서 매장코드 4자리로 시작하는 지점을 자동으로 불러와요 (없으면 지점 코드로 직접 추가). 수출 형태(직수출 / 구매확인서)도 같이 불러오고, <b>구매확인서 · 특판</b> 업체는 수출 통화를 KRW 로 맞춰요 (업체 설정에서 바꿀 수 있어요).
        {DATA_MODE !== 'local' && (
          <>
            {' '}
            <button className="link" disabled={loading === 'busy'} onClick={() => loadBranches(true)}>
              {loading === 'busy' ? '지점 불러오는 중…' : '↻ 지점 다시 불러오기'}
            </button>
          </>
        )}
      </p>
      {loading && loading !== 'busy' && <p className="muted small">{loading}</p>}
      {mobile && (
        <select className="m-coselect area-pick" value={shownCos[0]?.id ?? ''} onChange={(e) => setPickId(e.target.value)} aria-label="업체 고르기">
          {own.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.salesOn ? ' · 판매데이터' : ''}
              {c.royalty ? ' · 로열티' : ''}
            </option>
          ))}
        </select>
      )}
      <div className="area-list">
        {shownCos.map((c) => {
          const seen = new Map<string, string>();
          for (const [sid, name] of Object.entries(branchNames)) if ((c.storeCodes ?? []).some((code) => sid.startsWith(code))) seen.set(sid, name);
          for (const m of months) if ((c.storeCodes ?? []).includes(m.code)) for (const [sid, b] of Object.entries(m.branches)) seen.set(sid, seen.get(sid) || b.name || '');
          const nickState = DATA_MODE === 'local' ? 'local' : loading === 'busy' ? 'busy' : (c.storeCodes ?? []).some((x) => nickCodes.includes(x)) ? 'done' : 'none';
          return <CompanyAreas key={c.id} c={c} seen={seen} forms={forms} nick={companyNick(c.storeCodes, nicks)} nickState={nickState} policy={(c.storeCodes ?? []).some((x) => policyCodes.includes(x)) ? companyExportForm(c.storeCodes, policies) ?? '' : undefined} />;
        })}
      </div>
    </section>
  );
}

// policy: ERP 출고율 정책 (undefined = 아직 못 불러옴 · '' = ERP 에 값 없음)
function CompanyAreas({ c, seen, forms, nick, nickState, policy }: { c: Company; seen: Map<string, string>; forms: Record<string, string>; nick?: string; nickState: 'local' | 'busy' | 'done' | 'none'; policy?: string }) {
  const { save } = useStore();
  const [adding, setAdding] = useState<string | null>(null); // 지점 직접 추가 (누르면 입력칸)
  const [addArea, setAddArea] = useState('');
  const ids = [...new Set([...seen.keys(), ...Object.keys(c.storeAreas ?? {})])].sort();
  const [editAbbr, setEditAbbr] = useState<string | null>(null);
  const [gear, setGear] = useState(false);
  const setAbbr = (sid: string, v: string) => {
    const a = v.trim().toUpperCase();
    const next = { ...(c.storeAbbr ?? {}) };
    if (a) next[sid] = a;
    else delete next[sid];
    if (JSON.stringify(next) !== JSON.stringify(c.storeAbbr ?? {})) save('companies', { ...c, storeAbbr: Object.keys(next).length ? next : undefined });
  };
  const setArea = (sid: string, v: string) => {
    const n = Number(v.replace(/[^\d.]/g, ''));
    const next = { ...(c.storeAreas ?? {}) };
    if (n > 0) next[sid] = Math.round(n * 10) / 10;
    else delete next[sid];
    if (JSON.stringify(next) !== JSON.stringify(c.storeAreas ?? {})) save('companies', { ...c, storeAreas: Object.keys(next).length ? next : undefined });
  };
  return (
    <div className="area-co">
      <div className="area-co-head">
        <span className="dot" style={{ background: c.color }} />
        <b>{c.name}</b>
        <label className="co-inv-code" title="인보이스 번호 앞 업체 세자리 — ERP 거래처 정보(STORE_NICK_NAME)에서 자동으로 불러와요. 고치면 고친 값을 써요">
          업체 약자
          <input
            key={`ic${c.invoiceCode ?? ''}`}
            defaultValue={c.invoiceCode ?? ''}
            placeholder="없음"
            maxLength={6}
            className={c.invoiceCode ? '' : 'need'}
            onBlur={(e) => {
              const v = e.target.value.trim().toUpperCase();
              if (v !== (c.invoiceCode ?? '')) save('companies', { ...c, invoiceCode: v || undefined });
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
          {nick && nick !== c.invoiceCode && (
            <button type="button" className="link small" title="ERP 거래처 정보의 약자로 바꾸기" onClick={() => save('companies', { ...c, invoiceCode: nick, invoiceCodeAuto: nick })}>
              ↻ ERP {nick}
            </button>
          )}
          {/* ERP 에서 불러왔는지 보이기 */}
          {nickState === 'busy' ? (
            <span className="nick-st">ERP 불러오는 중…</span>
          ) : nickState === 'done' ? (
            nick ? (
              nick === c.invoiceCode ? <span className="nick-st ok">✓ ERP 에서 불러옴</span> : <span className="nick-st">ERP 값 {nick} · 직접 고친 값 사용 중</span>
            ) : (
              <span className="nick-st warn">ERP 에 약자(STORE_NICK_NAME) 없음 — 직접 적어주세요</span>
            )
          ) : nickState === 'none' ? (
            <span className="nick-st warn" title="서버를 올린(deploy.bat) 뒤 위의 ↻ 지점 다시 불러오기를 누르면 불러와요">ERP 약자 아직 안 불러옴</span>
          ) : null}
        </label>
        {/* 밖에서는 보기만: 노랑 = 로열티 · 초록 = 판매데이터 · 통화 (바꾸려면 ⚙) */}
        <span className="co-flags">
          <span className={`flag-box royalty ${c.royalty ? 'on' : ''}`} title={c.royalty ? `로열티 받는 매장${c.royaltyFrom ? ` (${c.royaltyFrom.replace('-', '.')}부터)` : ''}${c.royaltyErp ? ' · ERP 출고율 정책: 프랜차이즈 출고율' : ''}` : '로열티 안 받음'}>
            {c.royalty ? '✓' : ''}
          </span>
          {c.royalty && c.royaltyErp && (
            <span className="royalty-erp" title="ERP 거래처 정보 출고율 정책(OUT_RATE_POLICY)이 '프랜차이즈 출고율' 이라 자동으로 켜졌어요">
              ERP
            </span>
          )}
          <span className={`flag-box sales ${c.salesOn ? 'on' : ''}`} title={c.salesOn ? '판매 데이터 가져오는 중' : '판매 데이터 안 가져옴'}>
            {c.salesOn ? '✓' : ''}
          </span>
          {(c.salesOn || c.royalty) && (
            <span className={`cur-tag ${c.salesCurrency ? '' : 'need'}`} title="판매 데이터 통화">
              {c.salesCurrency ?? '통화 미정'}
            </span>
          )}
          <button type="button" className="co-gear" title="이 업체 설정 (로열티 · 판매데이터 · 통화)" onClick={() => setGear(true)}>
            ⚙
          </button>
        </span>
        {c.exportForm && (
          <span className={`tag small ${isDomesticExport(c.exportForm) ? 'blue' : 'gray'}`} title={`거래처 정보의 수출 형태 · 수출 통화 ${c.exportCurrency || 'USD'}`}>
            {c.exportForm} · {c.exportCurrency || 'USD'}
          </span>
        )}
        <span className="muted small area-codes">
          매장코드 {c.storeCodes!.join(', ')}
          {c.royalty && c.royaltyFrom && ` · 로열티 ${c.royaltyFrom.replace('-', '.')}부터`}
          {c.royalty && (c.royaltyFx === 'monthEnd' || c.royaltyFxFrom) && ` · 로열티 ${c.royaltyFx === 'monthEnd' ? '월말' : '판매일'} 환율${c.royaltyFxFrom ? ` (${c.royaltyFxFrom.replace('-', '.')}부터)` : ''}`}
          {DATA_MODE !== 'local' && (
            <span title="ERP 거래처 정보 OUT_RATE_POLICY — '프랜차이즈 출고율' 이면 로열티 매장으로 켜요">
              {' · 출고율 정책: '}
              {policy === undefined ? '아직 못 불러옴 (deploy.bat 후 ↻ 지점 다시 불러오기)' : policy || 'ERP 에 없음'}
            </span>
          )}
        </span>
      </div>
      {gear && <CompanySalesSettings c={c} onSave={(x) => save('companies', x)} onClose={() => setGear(false)} />}
      {ids.length === 0 && <p className="muted small">아직 판매 데이터에 나온 지점이 없어요.</p>}
      <div className="area-rows">
      {ids.map((sid) => (
        <label key={sid} className="area-row">
          <span>
            {/* 판매 데이터를 불러올 때 쓰는 약자: 직접 넣은 게 있으면 그것 (자동 이름은 작게) */}
            <b>{seen.get(sid) || c.storeAbbr?.[sid] || '지점'}</b> <span className="muted small">{sid}</span>
            {forms[sid] && forms[sid] !== c.exportForm && <span className="tag small gray"> {forms[sid]}</span>}
            {c.storeAbbr?.[sid] && seen.get(sid) && seen.get(sid) !== c.storeAbbr[sid] && <span className="muted small"> (원래 {c.storeAbbr[sid]})</span>}
          </span>
          {c.storeAbbr?.[sid] || editAbbr === sid ? (
            // 약자 직접: 고른 지점만 (✎ 를 눌렀거나 이미 넣은 것)
            <input
              className={`abbr-in ${!c.storeAbbr?.[sid] && !looksAbbr(seen.get(sid)) ? 'need' : ''}`}
              key={`a${c.storeAbbr?.[sid] ?? ''}`}
              autoFocus={editAbbr === sid}
              defaultValue={c.storeAbbr?.[sid] ?? ''}
              placeholder={looksAbbr(seen.get(sid)) ? seen.get(sid) : '약자 필요'}
              title="판매 데이터를 불러올 때 쓰는 지점 약자 (비우면 자동으로 불러온 이름)"
              onBlur={(e) => {
                setAbbr(sid, e.target.value);
                setEditAbbr(null);
              }}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
          ) : (
            <button
              type="button"
              className={`abbr-edit ${looksAbbr(seen.get(sid)) ? '' : 'warn'}`}
              title={looksAbbr(seen.get(sid)) ? '약자 고치기 (판매 데이터를 불러올 때 쓰는 이름)' : '이 지점 이름은 약자가 아니라 판매 데이터를 못 불러와요 — 눌러서 약자를 넣어 주세요'}
              onClick={(e) => (e.preventDefault(), setEditAbbr(sid))}
            >
              {looksAbbr(seen.get(sid)) ? '✎ 약자' : '⚠ 약자'}
            </button>
          )}
          <input
            key={c.storeAreas?.[sid] ?? ''}
            defaultValue={c.storeAreas?.[sid] || ''}
            inputMode="decimal"
            placeholder="평수"
            onBlur={(e) => setArea(sid, e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
          <span className="muted small">평</span>
        </label>
      ))}
      </div>
      {adding === null ? (
        <button className="link area-add-btn" onClick={() => setAdding('')}>
          + 추가
        </button>
      ) : (
        <div className="area-add">
          <input autoFocus value={adding} onChange={(e) => setAdding(e.target.value.replace(/\D/g, ''))} placeholder="지점 코드 (예: 821201)" inputMode="numeric" />
          <input value={addArea} onChange={(e) => setAddArea(e.target.value.replace(/[^\d.]/g, ''))} placeholder="평수" inputMode="decimal" className="area-add-pyeong" />
          <button
            className="primary small"
            disabled={adding.length < 4}
            onClick={() => {
              const n = Number(addArea);
              save('companies', { ...c, storeAreas: { ...(c.storeAreas ?? {}), [adding]: n > 0 ? Math.round(n * 10) / 10 : 0 } });
              setAdding(null);
              setAddArea('');
            }}
          >
            추가
          </button>
          <button className="link" onClick={() => (setAdding(null), setAddArea(''))}>
            취소
          </button>
        </div>
      )}
    </div>
  );
}

type Cfg = { hasEcos?: boolean; hasUrl: boolean; masked: string; dateParam: string; endParam: string; storeParam?: string; dateFormat: string; fields: Record<string, string> };
type Inspect = { api?: string; attempts?: string[]; date: string; called?: string; total: number; keys: string[]; sample: Record<string, unknown>[]; fields: Record<string, string | undefined>; sums: { storeId: string; name: string; amount: number; count: number }[]; top?: string; split?: { byStore: Part[]; byDate: Part[]; dup: number; dupAmt: number; qtyKey?: string; amtXqty?: number | null; qtyCounts?: Part[]; zero?: number; zeroSample?: Record<string, unknown>[] } };
type Part = { value: string; count: number; amount: number };
const FIELD_LABEL: [string, string][] = [
  ['date', '날짜'],
  ['amount', '금액'],
  ['store', '지점 코드'],
  ['storeCode', '매장코드 4자리 (없으면 지점 코드 앞 4자리)'],
  ['name', '지점 이름'],
];

/** 관리자: 판매 데이터 API 주소·칸 이름, 지금 가져오기, 응답 확인 */
export function SalesApiAdmin() {
  const status = useSalesStatus();
  const backfill = useBackfillState();
  const salesBf = useDocState<{ done?: boolean; end?: string; next?: string; last?: { month: string; rows: number; errors: number; skipped?: string }[] }>('salesBackfill', 'state');
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [url, setUrl] = useState('');
  const [ecos, setEcos] = useState('');
  const [keyEdit, setKeyEdit] = useState(false); // 저장된 API 주소 · ECOS 인증키 바꾸기 (평소엔 숨김)
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [insp, setInsp] = useState<Inspect | null>(null);
  const [month, setMonth] = useState('');
  const { companies } = useLookups();
  const salesCos = companies.filter((c) => c.salesOn && c.storeCodes?.length);
  const [pickCo, setPickCo] = useState('');
  const pickCodes = pickCo ? salesCos.find((c) => c.id === pickCo)?.storeCodes : undefined;
  const [pickBranch, setPickBranch] = useState('');
  const [periodMode, setPeriodMode] = useState<'recent' | 'month' | 'range'>('recent');
  const [rFrom, setRFrom] = useState('');
  const [rTo, setRTo] = useState('');
  const pickedNames = useStoreBranches(pickCodes ?? []);
  const pickedCo = salesCos.find((c) => c.id === pickCo);
  const branchList = Object.entries({ ...Object.fromEntries(Object.keys(pickedCo?.storeAreas ?? {}).map((k) => [k, ''])), ...pickedNames }).sort(([a], [b]) => a.localeCompare(b));
  const thisMonthIso = () => new Date().toISOString().slice(0, 7);
  // 오래 걸릴 수 있어서 9분까지 기다림 (서버 함수 제한과 같게)
  const call = async <T,>(name: string, data?: unknown) => (await httpsCallable(functions, name, { timeout: 540000 })(data)).data as T;
  const [running, setRunning] = useState<{ label: string; at: number } | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [running]);
  const run = async (label: string, fn: () => Promise<string>) => {
    setBusy(true);
    setRunning({ label, at: Date.now() });
    setMsg('');
    try {
      const out = await fn();
      setMsg(out || `${label} 끝 ✓`);
    } catch (e) {
      setMsg(`${label} 실패: ${(e as Error).message} (서버 함수를 올렸는지 확인해 주세요 — deploy.bat)`);
    } finally {
      setBusy(false);
      setRunning(null);
    }
  };
  void tick;
  const busyBox = running && (
    <div className="busy-box" role="status">
      <span className="spinner" /> <b>{running.label} 중…</b> {Math.floor((Date.now() - running.at) / 1000)}초 지남
      <span className="muted small"> · 처음엔 지점 목록도 같이 찾느라 1~3분 걸릴 수 있어요. 창을 닫지 말고 기다려 주세요.</span>
    </div>
  );
  useEffect(() => {
    if (DATA_MODE !== 'local') call<Cfg>('salesConfig').then(setCfg).catch(() => setMsg('설정을 못 불러왔어요 (서버 함수를 올렸는지 확인해 주세요 — deploy.bat)'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const load = () => run('불러오기', async () => {
    setCfg(await call<Cfg>('salesConfig'));
    return '';
  });
  const set = (p: Partial<Cfg>) => setCfg((c) => (c ? { ...c, ...p } : c));
  // '약자로 못 써서 건너뜀' (회사 이름·동부/서부 같은 지점)은 늘 무시
  const ignoreErr = (e: string) => e.includes('약자로 못 써서 건너뜀');
  const errs = (status?.errors ?? []).filter((e) => !ignoreErr(e));
  const syncMsg = (r: { rows?: number; docs?: number; errors?: string[]; skipped?: string }) =>
    r.skipped ? r.skipped : `가져왔어요 ✓ 계산 ${r.rows ?? 0}건 → ${r.docs ?? 0}개 매장·월 갱신${r.errors?.filter((e) => !ignoreErr(e)).length ? `\n문제: ${r.errors.filter((e) => !ignoreErr(e)).join('\n')}` : ''}`;

  return (
    <section className="card">
      <h2>
        판매 데이터 API <span className="tag gray">관리자만 보이는 칸</span>
      </h2>
      {/* 상태 한 줄: 마지막 가져오기 · 매주 자동 */}
      <p className="muted small">
        월 · 수 · 금 + 매달 1일 7시 자동 (판매데이터 켠 업체의 지점마다 · 지난 달 + 이번 달)
        {status && ` · 마지막 ${status.at ? new Date(status.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'} ${status.skipped ? `· ${status.skipped}` : `· ${status.rows ?? 0}건`}`}
        {DATA_MODE !== 'local' &&
          (!salesBf ? ' · 1월부터 처음 받기: 아직 시작 전' : salesBf.done ? '' : ` · 1월부터 처음 받기: ${salesBf.next ?? '2026-01'} 부터 남음`)}
      </p>
      {!!errs.length && (
        <details className="status-errors" open>
          <summary className="small">문제 {errs.length}개 보기</summary>
          <ul className="small">
            {errs.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </details>
      )}
      {DATA_MODE === 'local' ? (
        <p className="muted small">로컬 테스트 모드에서는 예시 판매 데이터만 보여요.</p>
      ) : !cfg ? (
        <button onClick={load} disabled={busy}>
          설정 열기
        </button>
      ) : (
        <div className="sales-api">
          <div className="sa-step">
            <h3>판매 데이터 가져오기</h3>
            <p className="muted small" style={{ margin: 0 }}>
              빠졌거나 다시 받고 싶을 때만 골라서 가져와요 (필요한 것만 골라야 API 를 덜 불러요).
            </p>
            <div className="sa-pick">
              <label className="row-field">
                <span>업체</span>
                <select value={pickCo} onChange={(e) => (setPickCo(e.target.value), setPickBranch(''))}>
                  <option value="">판매데이터 켠 업체 전부</option>
                  {salesCos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({(c.storeCodes ?? []).join(', ')})
                    </option>
                  ))}
                </select>
              </label>
              <label className="row-field">
                <span>지점</span>
                <select value={pickBranch} disabled={!pickCo} onChange={(e) => setPickBranch(e.target.value)}>
                  <option value="">{pickCo ? '이 업체 지점 전부' : '(업체를 먼저 골라 주세요)'}</option>
                  {branchList.map(([sid, name]) => (
                    <option key={sid} value={sid}>
                      {name || '지점'} {sid}
                    </option>
                  ))}
                </select>
              </label>
              <label className="row-field">
                <span>기간</span>
                <select
                  value={periodMode}
                  onChange={(e) => {
                    const v = e.target.value as 'recent' | 'month' | 'range';
                    setPeriodMode(v);
                    setMonth(v === 'month' ? thisMonthIso() : '');
                  }}
                >
                  <option value="recent">최근 7일</option>
                  <option value="month">한 달 통째로</option>
                  <option value="range">기간 직접 (최대 93일)</option>
                </select>
              </label>
              {periodMode === 'month' && (
                <label className="row-field">
                  <span>달</span>
                  <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
                </label>
              )}
              {periodMode === 'range' && (
                <label className="row-field">
                  <span>시작 ~ 끝</span>
                  <span className="range-in">
                    <input type="date" value={rFrom} max={rTo || undefined} onChange={(e) => setRFrom(e.target.value)} />
                    ~
                    <input type="date" value={rTo} min={rFrom || undefined} onChange={(e) => setRTo(e.target.value)} />
                  </span>
                </label>
              )}
              <button
                className="primary sa-go"
                disabled={busy || !cfg.hasUrl || (periodMode === 'range' && (!rFrom || !rTo))}
                title={cfg.hasUrl ? '' : '아래 연결 설정에서 API 주소를 먼저 저장해 주세요'}
                onClick={() =>
                  run('가져오기', async () =>
                    syncMsg(
                      await call('syncSalesNow', {
                        ...(periodMode === 'range' ? { from: rFrom, to: rTo } : periodMode === 'month' ? { month } : { days: 7 }),
                        codes: pickCodes,
                        branches: pickBranch ? [pickBranch] : undefined,
                      }),
                    ),
                  )
                }
              >
                가져오기
              </button>
              <button
                disabled={busy || !cfg.hasUrl || (periodMode === 'range' && (!rFrom || !rTo))}
                title="고른 업체·지점·기간으로 API 가 뭘 돌려주는지 보기만 해요 (저장 안 함)"
                onClick={() =>
                  run('확인', async () => {
                    const m = periodMode === 'month' && month ? month : '';
                    const last = m ? new Date(Number(m.slice(0, 4)), Number(m.slice(5)), 0).getDate() : 0;
                    const range = periodMode === 'range' ? { from: rFrom, to: rTo } : m ? { from: `${m}-01`, to: `${m}-${String(Math.min(last, 7)).padStart(2, '0')}` } : {};
                    setInsp(await call<Inspect>('inspectSalesApi', { code: pickCodes?.[0], sid: pickBranch || undefined, ...range }));
                    return '';
                  })
                }
              >
                확인만 (저장 안 함)
              </button>
            </div>
          </div>

          <details className="sa-step" open={!cfg.hasUrl}>
            <summary>
              <b>연결 설정</b> <span className="muted small">처음 한 번만 · {cfg.hasUrl ? 'API 주소 저장됨 ✓' : 'API 주소를 넣어 주세요'}{cfg.hasEcos ? ' · ECOS 인증키 저장됨 ✓' : ''}</span>
            </summary>
            {cfg.hasUrl && cfg.hasEcos && !keyEdit ? (
              <p className="muted small">
                ✓ 판매 API 주소와 ECOS 인증키는 Firebase 서버에만 저장돼 있어요 (사이트에서는 안 보여요).{' '}
                <button className="link small" onClick={() => setKeyEdit(true)}>
                  바꾸기
                </button>
              </p>
            ) : (
            <>
            <label className="row-field">
              <span>판매 API 주소</span>
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={cfg.hasUrl ? `저장됨: ${cfg.masked} (바꿀 때만 입력)` : 'https://ex.artbox.kr/api/getExportSalesData.asp'} />
            </label>
            <label className="row-field">
              <span>ECOS 인증키 (한국은행 환율 — 로열티·원화 환산)</span>
              <input type="password" autoComplete="off" value={ecos} onChange={(e) => setEcos(e.target.value)} placeholder={cfg.hasEcos ? '저장됨 (바꿀 때만 입력)' : 'ecos.bok.or.kr 에서 받은 인증키'} />
            </label>
            </>
            )}
            <details>
              <summary className="small">고급 (보통은 안 건드려도 돼요)</summary>
              <div className="row-fields">
                <label className="row-field">
                  <span>매장코드 파라미터</span>
                  <input value={cfg.storeParam ?? ''} onChange={(e) => set({ storeParam: e.target.value })} placeholder="STORE_CODE" />
                </label>
                <label className="row-field">
                  <span>시작 날짜 파라미터</span>
                  <input value={cfg.dateParam} onChange={(e) => set({ dateParam: e.target.value })} placeholder="DATE_FROM" />
                </label>
                <label className="row-field">
                  <span>끝 날짜 파라미터</span>
                  <input value={cfg.endParam} onChange={(e) => set({ endParam: e.target.value })} placeholder="DATE_TO" />
                </label>
                <label className="row-field">
                  <span>날짜 모양</span>
                  <select value={cfg.dateFormat} onChange={(e) => set({ dateFormat: e.target.value })}>
                    <option value="dot">2026.11.12</option>
                    <option value="dash">2026-11-12</option>
                    <option value="compact">20261112</option>
                  </select>
                </label>
              </div>
              <p className="muted small">응답 칸 이름 — 비우면 자동으로 찾아요 (응답 JSON 의 칸 이름, 매장코드 숫자 아님)</p>
              <div className="row-fields">
                {FIELD_LABEL.map(([k, label]) => (
                  <label key={k} className="row-field">
                    <span>{label}</span>
                    <input value={cfg.fields[k] ?? ''} onChange={(e) => set({ fields: { ...cfg.fields, [k]: e.target.value } })} placeholder="자동" />
                  </label>
                ))}
              </div>
            </details>
            <div className="btn-row">
              <button
                className="primary"
                disabled={busy}
                onClick={() =>
                  run('저장', async () => {
                    await call('saveSalesConfig', { ecosKey: ecos || undefined, url: url || undefined, dateParam: cfg.dateParam, endParam: cfg.endParam, storeParam: cfg.storeParam, dateFormat: cfg.dateFormat, fields: cfg.fields });
                    setUrl('');
                    setEcos('');
                    setCfg(await call<Cfg>('salesConfig'));
                    return '저장했어요 ✓ [연결 확인]으로 잘 오는지 봐 주세요';
                  })
                }
              >
                저장
              </button>
              <button
                disabled={busy || !cfg.hasUrl}
                title="아무것도 안 넣어도 돼요 — 판매데이터 켠 첫 업체로 최근 7일을 불러서 보여주기만 해요 (저장 안 함)"
                onClick={() => run('연결 확인', async () => (setInsp(await call<Inspect>('inspectSalesApi', {})), ''))}
              >
                연결 확인 (저장 안 함)
              </button>
              <button
                disabled={busy || !cfg.hasEcos}
                title="이번 달과 지난 달 ECOS 환율을 가져와요 — 매주 판매 데이터와 같이 자동으로도 가져와요"
                onClick={() =>
                  run('환율 가져오기', async () => {
                    const r = await call<{ saved: number; errors?: string[] }>('syncFxNow', month ? { month } : {});
                    return `환율 가져왔어요 ✓ ${r.saved}개 (통화·달)${r.errors?.length ? `\n문제: ${r.errors.join('\n')}` : ''}`;
                  })
                }
              >
                환율 가져오기
              </button>
              <button
                disabled={busy || !cfg.hasEcos}
                title="올해 1월부터 이번 달까지 ECOS 환율을 한 번에 가져와요 (판매 통화 + 달러)"
                onClick={() =>
                  run('환율 가져오기 (올해 전체)', async () => {
                    const r = await call<{ saved: number; errors?: string[] }>('syncFxNow', { year: true });
                    return `환율 가져왔어요 ✓ ${r.saved}개 (통화·달)${r.errors?.length ? `\n문제: ${r.errors.join('\n')}` : ''}`;
                  })
                }
              >
                환율 가져오기 (올해 전체)
              </button>
            </div>
          </details>
        </div>
      )}
      {DATA_MODE !== 'local' && (
        // 다 채웠으면 접어 둠 (처음 한 번 하는 작업)
        <details className="backfill-box" open={!backfill?.backfillDone}>
          <summary>
            <b>지난 수출 데이터 채우기 (2026년 1월 ~ 오늘)</b>
            {backfill?.backfillDone && <span className="muted small"> · ✓ 다 채웠어요</span>}
          </summary>
          <span className="muted small">
            {' '}
            ERP 에서 매장코드별 지난 출고를 한 번 가져와요 (주문 관리에 없는 것). 새벽 4시부터 (4:00~5:50) 10분마다 자동으로 이어서 하고, 다 채우면 멈춰요. 나중에 업체를 새로 추가하면 그 매장코드만 다시 찾아요.
          </span>
          <div className="small">
            {!backfill
              ? '아직 시작 전'
              : backfill.backfillDone
                ? `✓ 다 채웠어요 (${backfill.last?.end ?? ''}까지 · 주문 ${backfill.last?.orders ?? 0}건)`
                : `진행 중: ${backfill.cursor ?? '2026-01-01'} 까지 날짜 확인 · 주문 ${backfill.last?.orders ?? 0}건 · 출고 확인 남음 ${backfill.last?.waiting ?? '?'}건`}
            {backfill?.last?.errors?.length ? ` · 문제: ${backfill.last.errors.slice(0, 3).join(' / ')}` : ''}
            {backfill?.last?.at && <span className="muted"> · 마지막 실행 {new Date(backfill.last.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>}
            {backfill?.pending?.length ? <span className="muted"> · 새로 찾는 매장코드 {backfill.pending.join(', ')}</span> : null}
          </div>
          <ImportOne disabled={busy || !backfill?.backfillDone} run={run} call={call} />
          <button disabled={busy} title="새로 추가한 업체가 있으면 그 매장코드의 지난 주문만 다시 찾아요" onClick={() => run('지난 수출 데이터 채우기', async () => {
            const r = await call<{ skipped?: string; scanned?: number; found?: number; checked?: number; backfillDone?: boolean }>('exportBackfillNow');
            return r.skipped ?? `이번에 날짜 ${r.scanned}일 확인 · 주문 ${r.found}건 · 출고 ${r.checked}건 확인${r.backfillDone ? ' · 다 채웠어요 ✓' : ' · 아직 남았어요 (한 번 더 누르거나 새벽 4시 자동)'}`;
          })}>
            지금 채우기
          </button>
          <ExpNoFinder />
          <UndoImport />
          <MergeDup />
          {/* 누른 뒤 진행 · 결과를 버튼 바로 아래에 (한 번에 최대 8분쯤) */}
          {running?.label === '지난 수출 데이터 채우기' && busyBox}
          {!running && msg && /지난 수출 데이터 채우기|날짜 .*일 확인|이미 다 채웠어요/.test(msg) && <pre className="sync-result">{msg}</pre>}
        </details>
      )}
      {busyBox}
      {msg && <pre className="sync-result">{msg}</pre>}
      {insp && (
        <div className="insp">
          <p className="small">
            {insp.date}{insp.called ? ` (${insp.called})` : ''} · 계산 {insp.total}건 · 찾은 칸: {FIELD_LABEL.map(([k, l]) => `${l.split(' ')[0]}=${insp.fields[k] ?? '없음'}`).join(' · ')}
          </p>
          {insp.api && <p className="small">불러온 API: <b>{insp.api}</b></p>}
          {!!insp.attempts?.length && (
            <ul className="small insp-tries">
              {insp.attempts.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          )}
          {insp.keys.length > 0 && <p className="muted small">응답 칸: {insp.keys.join(', ')}</p>}
          {insp.split && insp.total > 0 && (
            <div className="insp-split small">
              <p>
                <b>받은 {insp.total.toLocaleString()}줄 나눠 보기</b>
                {insp.split.dup > 0 ? (
                  <span className="warn"> · 완전히 똑같은 줄 {insp.split.dup.toLocaleString()}개 (금액 {Math.round(insp.split.dupAmt).toLocaleString()})</span>
                ) : (
                  <span className="muted"> · 똑같은 줄 없음</span>
                )}
              </p>
              {!!insp.split.zero && (
                <p className="warn">
                  ⚠ 금액이 0 이거나 빈 줄 {insp.split.zero.toLocaleString()}개 — 예: {JSON.stringify(insp.split.zeroSample?.[0] ?? {})}
                </p>
              )}
              {insp.split.qtyKey && insp.split.amtXqty != null && (
                <p>
                  <b>
                    {insp.fields.amount} × {insp.split.qtyKey} 합계: {Math.round(insp.split.amtXqty).toLocaleString()}
                  </b>
                  {insp.split.qtyCounts?.length ? <span className="muted"> · 수량별 줄 수: {insp.split.qtyCounts.map((x) => `${x.value}개 ${x.count}줄`).join(' / ')}</span> : null}
                </p>
              )}
              {([['지점 칸', insp.split.byStore], ['날짜 칸', insp.split.byDate]] as const).map(([t, list]) =>
                list.length ? (
                  <p key={t}>
                    {t}: {list.map((x) => `${x.value} ${x.count}줄 · ${Math.round(x.amount).toLocaleString()}`).join(' / ')}
                  </p>
                ) : null,
              )}
            </div>
          )}
          {insp.sums.length > 0 && (
            <table className="mini-table">
              <thead>
                <tr>
                  <th>지점</th>
                  <th>이름</th>
                  <th>건수</th>
                  <th>합계</th>
                </tr>
              </thead>
              <tbody>
                {insp.sums.map((s) => (
                  <tr key={s.storeId}>
                    <td>{s.storeId}</td>
                    <td>{s.name}</td>
                    <td className="r">{s.count}</td>
                    <td className="r">{Math.round(s.amount).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {insp.top && <pre className="sync-result">{insp.top}</pre>}
          <details>
            <summary className="small">원본 5줄</summary>
            <pre className="sync-result">{JSON.stringify(insp.sample, null, 2)}</pre>
          </details>
        </div>
      )}
    </section>
  );
}

type BackfillState = { backfillDone?: boolean; cursor?: string; pending?: string[] | null; runningAt?: string; last?: { end?: string; orders?: number; waiting?: number; errors?: string[]; at?: string } };
function useBackfillState() {
  const [s, setS] = useState<BackfillState | null>(null);
  useEffect(() => {
    if (DATA_MODE === 'local') return;
    return onSnapshot(
      doc(db, 'exportSync', 'state'),
      (d) => setS((d.data() as BackfillState) ?? null),
      () => {},
    );
  }, []);
  return s;
}

function useDocState<T>(col: string, id: string) {
  const [s, setS] = useState<T | null>(null);
  useEffect(() => {
    if (DATA_MODE === 'local') return;
    return onSnapshot(
      doc(db, col, id),
      (d) => setS((d.data() as T) ?? null),
      () => {},
    );
  }, [col, id]);
  return s;
}

/** ⚙ 업체 설정: 판매데이터 · 로열티 (언제부터) · 판매 통화 */
function CompanySalesSettings({ c, onSave, onClose }: { c: Company; onSave: (c: Company) => void; onClose: () => void }) {
  const [salesOn, setSalesOn] = useState(!!c.salesOn);
  const [royalty, setRoyalty] = useState(!!c.royalty);
  const [from, setFrom] = useState(c.royaltyFrom ?? '');
  const [rfx, setRfx] = useState<'' | 'monthEnd'>(c.royaltyFx ?? '');
  const [rfxFrom, setRfxFrom] = useState(c.royaltyFxFrom ?? '');
  const [cur, setCur] = useState(c.salesCurrency ?? '');
  const [co, setCo] = useState(!!c.coRequired);
  const [coType, setCoType] = useState<'' | '특혜' | '비특혜'>(c.coType ?? '');
  // 수출 통화가 바뀐 업체: 바뀐 달 전 주문은 예전 통화로 (예: 11월까지 EUR · 12월부터 USD)
  const nowCur = c.exportCurrency || 'USD';
  const [curChanged, setCurChanged] = useState(!!c.exportCurrencyPrev?.length);
  const [prevCur, setPrevCur] = useState(c.exportCurrencyPrev?.[0]?.cur ?? '');
  const [prevUntil, setPrevUntil] = useState(c.exportCurrencyPrev?.[0]?.until ?? '');
  const guess = guessCurrency(c.country);
  return (
    <Modal title={`${c.name} 설정`} onClose={onClose}>
      <div className="co-set">
        <label className="co-set-row">
          <input type="checkbox" checked={salesOn} onChange={(e) => setSalesOn(e.target.checked)} />
          <span>
            <b className="flag-word sales">판매데이터</b> 가져오기
            <span className="muted small"> — 켜면 매주 판매 데이터를 가져오고 홈에 보여요</span>
          </span>
        </label>
        <label className="co-set-row">
          <input
            type="checkbox"
            checked={royalty}
            onChange={(e) => {
              setRoyalty(e.target.checked);
              if (e.target.checked) setSalesOn(true); // 로열티는 판매 합계로 계산해서 판매데이터도 켬
            }}
          />
          <span>
            <b className="flag-word royalty">로열티</b> 받는 매장
            <span className="muted small"> — 매달 판매 합계의 5% (수출매출 ③)</span>
          </span>
        </label>
        {royalty && (
          <label className="co-set-row sub">
            <span>로열티 받기 시작한 달</span>
            <input type="month" value={from} onChange={(e) => setFrom(e.target.value)} />
            <span className="muted small">{from ? `${from.replace('-', '.')} 전 달은 로열티 자체가 안 보여요` : '비우면 처음부터'}</span>
          </label>
        )}
        {royalty && (
          <label className="co-set-row sub">
            <span>로열티 환율</span>
            <select value={rfx} onChange={(e) => setRfx(e.target.value as '' | 'monthEnd')}>
              <option value="">판매일마다 그날 환율</option>
              <option value="monthEnd">월말 마지막 환율 하나로</option>
            </select>
            <span className="muted small">{rfx === 'monthEnd' ? '그 달 말일 환율 (주말·공휴일이면 그 전 영업일)로 한 달 치를 한 번에' : '하루하루 판매일 환율로 바꿔서 더함'}</span>
          </label>
        )}
        {royalty && (
          <label className="co-set-row sub">
            <span>환율 방식 바뀐 달</span>
            <input type="month" value={rfxFrom} onChange={(e) => setRfxFrom(e.target.value)} />
            <span className="muted small">{rfxFrom ? `${rfxFrom.replace('-', '.')}부터 ${rfx === 'monthEnd' ? '월말' : '판매일'} 환율 · 그 전 달은 ${rfx === 'monthEnd' ? '판매일마다 그날' : '월말 마지막'} 환율` : '비우면 처음부터 위 방식'}</span>
          </label>
        )}
        {(salesOn || royalty) && (
          <label className="co-set-row sub">
            <span>판매 통화</span>
            <select value={cur} onChange={(e) => setCur(e.target.value)}>
              <option value="">{guess ? `선택 (추천 ${guess})` : '선택'}</option>
              {SALES_CURRENCIES.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
            <span className="muted small">판매 데이터 금액의 통화 (원화·달러 환산용)</span>
          </label>
        )}
        <label className="co-set-row">
          <input type="checkbox" checked={curChanged} onChange={(e) => setCurChanged(e.target.checked)} />
          <span>
            <b>수출 통화</b>가 바뀐 업체
            <span className="muted small"> — 바뀐 달 전 주문은 예전 통화로 계산 (지금 통화 {nowCur})</span>
          </span>
        </label>
        {curChanged && (
          <div className="co-set-row sub">
            <select value={prevCur} onChange={(e) => setPrevCur(e.target.value)}>
              <option value="">예전 통화</option>
              {[...new Set(['USD', 'EUR', 'JPY', ...SALES_CURRENCIES.filter((x) => x !== 'KRW')])].filter((x) => x !== nowCur).map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
            <span className="small">→ {nowCur} 로 바뀐 달</span>
            <input type="month" value={prevUntil} onChange={(e) => setPrevUntil(e.target.value)} />
            <span className="muted small">{prevCur && prevUntil ? `주문일 ${prevUntil.replace('-', '.')} 전 = ${prevCur} · 그 달부터 ${nowCur}` : '둘 다 고르면 적용'}</span>
          </div>
        )}
        <label className="co-set-row">
          <input type="checkbox" checked={co} onChange={(e) => setCo(e.target.checked)} />
          <span>
            <b className="flag-word co">C/O</b> 필요한 업체
            <span className="muted small"> — 원산지증명서 · 출고 관리에 C/O 칸이 생겨요</span>
          </span>
        </label>
        {co && (
          <div className="co-set-row sub co-type">
            <span className="muted small">C/O 종류</span>
            {(['특혜', '비특혜'] as const).map((t) => (
              <label key={t} className="small">
                <input type="radio" name="coType" checked={coType === t} onChange={() => setCoType(t)} /> {t}
              </label>
            ))}
            <span className="muted small">— 출고 관리 C/O 칸에 마우스를 올리면 보여요</span>
          </div>
        )}
      </div>
      <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
        <button onClick={onClose}>닫기</button>
        <button
          className="primary"
          onClick={() => {
            onSave({ ...c, salesOn: salesOn || undefined, royalty: royalty || undefined, royaltyFrom: royalty && from ? from : undefined, royaltyFx: royalty && rfx ? rfx : undefined, royaltyFxFrom: royalty && rfxFrom ? rfxFrom : undefined, salesCurrency: cur || undefined, coRequired: co || undefined, coType: co && coType ? coType : undefined, exportCurrencyPrev: curChanged && prevCur && prevUntil ? [{ cur: prevCur, until: prevUntil }] : undefined });
            onClose();
          }}
        >
          저장
        </button>
      </div>
    </Modal>
  );
}

type FindRes = { results: { expNo: string; exportOrder: { code: string; storeId: string; orderDate: string; outRows: number; checked: boolean } | null; where: { team: string; id: string; name: string; company: string; shipped: boolean }[] }[]; scanCodes: string[] | null; pending: string[] | null };
/** 관리자 확인용: 주문번호가 ERP 채우기 결과 · 주문 관리 어디에 있는지 */
function ExpNoFinder() {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<FindRes | null>(null);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true);
    setErr('');
    setRes(null);
    try {
      setRes((await httpsCallable(functions, 'findExpNo')({ expNo: q })).data as FindRes);
    } catch (e) {
      setErr(`못 찾았어요: ${(e as Error).message} (deploy.bat 를 돌렸는지 확인해 주세요)`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="small expno-find">
      <span className="muted">🔎 주문번호로 찾아보기</span>{' '}
      <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void go()} placeholder="예: 2260506001 (여러 개는 띄어서)" style={{ width: 260 }} />{' '}
      <button className="small" disabled={busy || !q.trim()} onClick={() => void go()}>
        {busy ? '찾는 중…' : '찾기'}
      </button>
      {err && <div className="danger-text">{err}</div>}
      {res && (
        <ul className="expno-res">
          {res.results.map((r) => (
            <li key={r.expNo}>
              <b>{r.expNo}</b> ·{' '}
              {r.exportOrder ? (
                <>
                  ERP 채우기 결과에 있음 (매장 {r.exportOrder.storeId || r.exportOrder.code} · 주문일 {r.exportOrder.orderDate} · 출고 {r.exportOrder.outRows}줄{r.exportOrder.checked ? '' : ' · 출고 아직 확인 전'})
                </>
              ) : (
                <span className="danger-text">ERP 채우기 결과에 없음</span>
              )}{' '}
              ·{' '}
              {r.where.length ? (
                r.where.map((w) => `${w.team}조 주문 관리: ${w.name} (${w.company}${w.shipped ? ' · 완료' : ''})`).join(' / ')
              ) : (
                <span className="danger-text">주문 관리에 없음</span>
              )}
            </li>
          ))}
          {res.scanCodes && <li className="muted">채우기로 찾는 매장코드: {res.scanCodes.join(', ')}</li>}
        </ul>
      )}
    </div>
  );
}

/** 📦 지난 주문 넣기: 고른 업체 하나만 (기본) · 모든 업체는 따로 확인 후 */
function ImportOne({ disabled, run, call }: { disabled: boolean; run: (label: string, fn: () => Promise<string>) => Promise<void>; call: <T>(name: string, data?: unknown) => Promise<T> }) {
  const { companies } = useLookups();
  const access = useAccess();
  const list = companies.filter((c) => (c.storeCodes ?? []).length > 0);
  const [co, setCo] = useState('');
  const team = access.viewTeam;
  const okTeam = ['1', '2', '3'].includes(team);
  const fmt = (r: { created: number; skipped: number; perTeam: Record<string, number> }) => {
    const per = Object.entries(r.perTeam ?? {}).map(([t, n]) => `${t}조 ${n}건`).join(', ');
    return `주문 관리에 넣었어요 ✓ ${r.created}건${per ? ` (${per})` : ''} · 이미 있어서 건너뜀 ${r.skipped}건`;
  };
  return (
    <div className="imp-one">
      {okTeam ? (
        <>
          <select value={co} onChange={(e) => setCo(e.target.value)}>
            <option value="">업체 고르기 ({access.viewLabel})</option>
            {list.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {(c.storeCodes ?? []).join(', ')}
              </option>
            ))}
          </select>
          <button
            disabled={disabled || !co}
            title="고른 업체 매장코드의 지난 주문만 주문 관리에 넣어요 (이미 있는 주문번호는 건너뜀, 다 출고된 건은 완료로)"
            onClick={() => {
              const name = list.find((c) => c.id === co)?.name ?? '';
              if (!window.confirm(`${name} 의 지난 주문만 ${access.viewLabel} 주문 관리에 넣을까요?`)) return;
              void run('주문 관리에 넣기', async () => fmt(await call('importExportOrders', { team, companyId: co })));
            }}
          >
            📦 이 업체만 주문 관리에 넣기
          </button>
        </>
      ) : (
        <span className="muted small">업체 하나만 넣으려면 위에서 1~3조 중 하나를 골라 주세요 · </span>
      )}
      <button
        className="link small"
        disabled={disabled}
        title="모든 조 · 모든 업체의 지난 주문을 넣어요 (이미 있는 주문번호는 건너뜀)"
        onClick={() => {
          if (!window.confirm('모든 조 · 모든 업체의 지난 주문을 주문 관리에 넣어요. 이미 정리해 둔 업체에도 예전 주문이 새로 생길 수 있어요. 계속할까요?')) return;
          void run('주문 관리에 넣기', async () => fmt(await call('importExportOrders')));
        }}
      >
        모든 업체 넣기
      </button>
    </div>
  );
}

/** ↩ '주문 관리에 넣기' 로 그날 들어온 주문 지우기 (미리보기 → 지우기) */
function UndoImport() {
  const { companies } = useLookups();
  const access = useAccess();
  const todayIso = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const [date, setDate] = useState(todayIso);
  const [co, setCo] = useState('');
  const [busy, setBusy] = useState(false);
  const [pv, setPv] = useState<{ count: number; groups: Record<string, number>; deleted: boolean } | null>(null);
  const [err, setErr] = useState('');
  const team = ['1', '2', '3'].includes(access.viewTeam) ? access.viewTeam : '';
  const go = async (really: boolean) => {
    setBusy(true);
    setErr('');
    try {
      const r = (await httpsCallable(functions, 'undoExportImport', { timeout: 300000 })({ date, ...(co && team ? { team, companyId: co } : {}), go: really })).data as { count: number; groups: Record<string, number>; deleted: boolean };
      setPv(r);
    } catch (e) {
      setErr(`못 했어요: ${(e as Error).message} (deploy.bat 를 돌렸는지 확인해 주세요)`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="small undo-imp">
      <summary>↩ 주문 관리에 넣기 되돌리기</summary>
      <p className="muted">'주문 관리에 넣기' 로 그날 새로 생긴 주문만 지워요 (직접 만든 주문 · 매일 자동으로 들어온 새 주문은 그대로). 먼저 미리보기로 몇 건인지 보고 지워요.</p>
      <input type="date" value={date} onChange={(e) => (setDate(e.target.value), setPv(null))} />{' '}
      <select value={co} onChange={(e) => (setCo(e.target.value), setPv(null))}>
        <option value="">모든 업체</option>
        {team &&
          companies
            .filter((c) => (c.storeCodes ?? []).length > 0)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({access.viewLabel})
              </option>
            ))}
      </select>{' '}
      <button className="small" disabled={busy} onClick={() => void go(false)}>
        {busy ? '보는 중…' : '미리보기'}
      </button>
      {err && <div className="danger-text">{err}</div>}
      {pv && (
        <div style={{ marginTop: 6 }}>
          {pv.deleted ? (
            <b>✓ {pv.count}건 지웠어요</b>
          ) : pv.count === 0 ? (
            <span className="muted">그날 넣기로 들어온 주문이 없어요</span>
          ) : (
            <>
              <div>
                지울 주문 <b>{pv.count}건</b>: {Object.entries(pv.groups).map(([k, n]) => `${k} ${n}건`).join(' · ')}
              </div>
              <button
                className="danger small"
                disabled={busy}
                onClick={() => window.confirm(`${pv.count}건을 지울까요? 되돌릴 수 없어요.`) && void go(true)}
              >
                🗑 {pv.count}건 지우기
              </button>
            </>
          )}
        </div>
      )}
    </details>
  );
}

/** 🔗 겹친 주문 합치기: ERP 에서 끌고 온 'ERP 번호' 주문 + 사람이 쓴 주문이 같은 매장코드 · 같은 주문일이면 하나로 */
type DupPair = { team: string; keep: string; keepName: string; drop: string; expNo: string; storeCode: string; orderDate: string };
function MergeDup() {
  const [busy, setBusy] = useState(false);
  const [pv, setPv] = useState<{ count: number; pairs: DupPair[]; done: boolean } | null>(null);
  const [err, setErr] = useState('');
  const go = async (really: boolean) => {
    setBusy(true);
    setErr('');
    try {
      setPv((await httpsCallable(functions, 'mergeDupOrders', { timeout: 300000 })({ go: really })).data as { count: number; pairs: DupPair[]; done: boolean });
    } catch (e) {
      setErr(`못 했어요: ${(e as Error).message} (deploy.bat 를 돌렸는지 확인해 주세요)`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="small undo-imp">
      <summary>🔗 겹친 주문 합치기</summary>
      <p className="muted">
        ERP 에서 끌고 온 <b>'ERP 주문번호'</b> 주문과 직접 쓴 주문이 <b>같은 매장코드 · 같은 주문일</b>이면 같은 주문이에요. 직접 쓴 주문에 주문번호를 옮기고 'ERP …' 쪽을 지워요. 직접 쓴 주문에 다른 주문번호가 있으면 다른 주문이라 안 건드려요.
      </p>
      <button className="small" disabled={busy} onClick={() => void go(false)}>
        {busy ? '찾는 중…' : '겹친 주문 찾기'}
      </button>
      {err && <div className="danger-text">{err}</div>}
      {pv && (
        <div style={{ marginTop: 6 }}>
          {pv.done ? (
            <b>✓ {pv.count}건 합쳤어요</b>
          ) : pv.count === 0 ? (
            <span className="muted">겹친 주문이 없어요</span>
          ) : (
            <>
              <ul className="dup-list">
                {pv.pairs.map((p) => (
                  <li key={p.team + p.drop}>
                    {p.team}조 · {p.storeCode} · {p.orderDate.replaceAll('-', '.')} : <b>{p.keepName || '(이름 없음)'}</b> ← ERP {p.expNo}
                  </li>
                ))}
              </ul>
              <button className="danger small" disabled={busy} onClick={() => window.confirm(`${pv.count}건을 합칠까요? 'ERP …' 주문은 지워져요.`) && void go(true)}>
                🔗 {pv.count}건 합치기
              </button>
            </>
          )}
        </div>
      )}
    </details>
  );
}

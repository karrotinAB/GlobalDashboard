// 📊 마케팅 › Insights / Analytics = 자료실 (인수인계용)
//   🗂 Data Archive (원본 데이터) · 📈 Analysis Reports (기간별 분석) · 🔬 Research (공부한 것)
//   자료 하나 = 노션에서 가져온 페이지 · CSV 표 · 크리에이터 표 연결 · 링크
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNameOf } from './AddressBook';
import { deleteManual, drivePreview, sanitizeHtml, uploadManualImage, useManuals, type ManualPage } from '../lib/manuals';
import { deleteMkt, saveMkt, saveMktConfig, useMktConfig, type MktItem } from '../lib/marketing';
import { RichEdit, RichView, textOfHtml } from './MktRich';
import { toggleFilePreview } from '../pages/Manual';
import { MarkArea, MarkView } from './MarkText';
import { MktTableBox, parseCsv, readCsvFile, saveMktTable, useMktTable } from './MktTable';

type SecKey = NonNullable<MktItem['section']>;
export const SECTIONS: { key: SecKey; icon: string; label: string; desc: string; color: string }[] = [
  { key: 'archive', icon: '🗂', label: 'Data Archive', desc: '원본 데이터 · 명단 (표로 보기)', color: '#5b4a42' },
  { key: 'report', icon: '📈', label: 'Analysis Reports', desc: '기간별 분석 · 계정 운영 보고서', color: '#8f2d3c' },
  { key: 'research', icon: '🔬', label: 'Research', desc: '공부한 것 · 알고리즘 · 노하우', color: '#2f6fb5' },
];
/** 크리에이터 메뉴의 표 (자료실에서 연결) */
export const CREATOR_TABLES = [
  { id: 'creators_outreach', label: '전체 크리에이터 관리', file: 'Outreach List' },
  { id: 'creators_active', label: '진행된 크리에이터 관리', file: 'Active Creator List' },
];
/** 섹션 안내: 카드에 보이는 짧은 줄 + 눌러서 보는 자세한 안내 (mktConfig/insightGuide) */
type Guide = { lines?: string; body?: string };
const GUIDE_DEFAULT: Record<SecKey, string> = {
  archive: 'CSV · export · 수기 정리 데이터\n월별 · 캠페인별 누적\n원본 / 정리본 보관',
  report: '분석 결과 정리\n채널별 · 캠페인별 리포트\n핵심 인사이트와 다음 액션',
  research: '웹 검색 리서치\n트렌드 · 경쟁사 · 시장 조사\n레퍼런스 · 벤치마킹 · 아이디어',
};
function SecGuide({ s, g, canEdit, onSave }: { s: (typeof SECTIONS)[number]; g: Guide; canEdit: boolean; onSave: (g: Guide) => Promise<void> }) {
  const [edit, setEdit] = useState<Guide | null>(null);
  const [n, setN] = useState(0);
  const has = !!textOfHtml(g.body).trim();
  if (edit)
    return (
      <div className="mki-guide edit" style={{ '--sc': s.color } as React.CSSProperties}>
        <label className="mki-g-f">
          <span>카드에 보이는 짧은 설명 (한 줄에 하나)</span>
          <textarea rows={4} value={edit.lines ?? ''} onChange={(e) => setEdit({ ...edit, lines: e.target.value })} />
        </label>
        <label className="mki-g-f">
          <span>자세한 안내 (어떤 자료를 · 어떻게 넣는지 · 채널 · 데이터 종류 · 주의할 점)</span>
        </label>
        <RichEdit docKey={`g-${s.key}-${n}`} fileKey="mkt-guide" value={edit.body ?? ''} onChange={(body) => setEdit({ ...edit, body })} placeholder="노션 안내 페이지를 복사해 붙여 넣어도 돼요" />
        <div className="mkm2-foot">
          <span style={{ flex: 1 }} />
          <button onClick={() => setEdit(null)}>취소</button>
          <button className="primary mk-new" onClick={() => void onSave(edit).then(() => setEdit(null))}>
            💾 저장
          </button>
        </div>
      </div>
    );
  if (!has && !canEdit) return null;
  return (
    <details className="mki-guide" style={{ '--sc': s.color } as React.CSSProperties}>
      <summary>
        <b>📌 {s.label} 안내</b>
        <span className="muted small">{has ? '눌러서 펼치기' : '아직 안내가 없어요'}</span>
        {canEdit && (
          <button
            className="mkp-edit"
            onClick={(e) => {
              e.preventDefault();
              setEdit({ lines: g.lines ?? GUIDE_DEFAULT[s.key], body: g.body ?? '' });
              setN((x) => x + 1);
            }}
          >
            ✏️ 수정
          </button>
        )}
      </summary>
      {has && <RichView html={g.body!} />}
    </details>
  );
}

const SRC_LABEL = { page: '📄 페이지', table: '📊 표', link: '🔗 링크', text: '📝 페이지' } as const;
export type GroupOpt = { id: string; label: string };
const textOf = (html: string) => {
  const d = new DOMParser().parseFromString(html.replace(/<\/(p|h[1-6]|li|div|tr|td|blockquote)>/gi, ' $&').replace(/<br\s*\/?>/gi, ' '), 'text/html');
  return (d.body.textContent ?? '').replace(/\s+/g, ' ').trim();
};
/** 노션에서 받은 CSV 이름 정리: '기본 인스타 데이터 csv 33c7…eba_all' → '기본 인스타 데이터' */
export const cleanCsvName = (n: string) =>
  n
    .replace(/\.csv$/i, '')
    .replace(/[\s_]*[0-9a-f]{32}(_all)?$/i, '')
    .replace(/[\s_]+csv$/i, '')
    .trim() || n;
const ymd = (iso?: string) => (iso ? iso.slice(2, 10).replace(/-/g, '.') : '');

export default function MktInsights({ items, canEdit, me, myName }: { items: MktItem[]; canEdit: boolean; me: string; myName: string }) {
  const pages = useManuals('mkt');
  const nameOf = useNameOf();
  const [sec, setSec] = useState<'' | SecKey>('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<(Partial<MktItem> & { section: SecKey }) | null>(null);
  const guides = useMktConfig<Partial<Record<SecKey, Guide>>>('insightGuide') ?? {};
  const saveGuide = (k: SecKey, g: Guide) => saveMktConfig('insightGuide', { ...Object.fromEntries(SECTIONS.map((x) => [x.key, guides[x.key] ?? {}])), [k]: g });
  const pageById = useMemo(() => new Map((pages ?? []).map((p) => [p.id, p])), [pages]);
  const titleOf = (it: MktItem) => it.title || (it.pageId ? pageById.get(it.pageId)?.title : '') || '제목 없음';
  const summaryOf = (it: MktItem) => {
    if (it.note) return it.note;
    if (it.src === 'page') {
      const p = it.pageId ? pageById.get(it.pageId) : undefined;
      return p ? textOf(p.html).slice(0, 110) : '';
    }
    if (it.src === 'link') return (it.link ?? '').replace(/^https?:\/\/(www\.)?/, '').slice(0, 60);
    return '';
  };
  const ql = q.trim().toLowerCase();
  const shown = items.filter((it) => (!sec || it.section === sec) && (!ql || `${titleOf(it)} ${it.period ?? ''} ${summaryOf(it)}`.toLowerCase().includes(ql)));
  const cur = open ? items.find((x) => x.id === open) : undefined;
  if (cur) return <Reader it={{ ...cur, title: titleOf(cur) }} pages={pages ?? []} canEdit={canEdit} nameOf={nameOf} onBack={() => setOpen(null)} onEdit={() => setAdding({ ...cur, section: cur.section ?? 'archive' })} adding={adding} setAdding={setAdding} me={me} myName={myName} />;
  return (
    <>
      <h2 className="mk-h">Insights / Analytics</h2>
      <p className="muted small mki-intro">데이터를 모으고(🗂) → 분석하고(📈) → 공부한 것(🔬)까지 한 번에 보는 인수인계 자료실이에요. 카드를 누르면 그 칸만 보고, 안내도 볼 수 있어요.</p>
      <div className="mki-over">
        {SECTIONS.map((s) => {
          const lines = (guides[s.key]?.lines ?? GUIDE_DEFAULT[s.key]).split('\n').map((x) => x.trim()).filter(Boolean);
          return (
            <button key={s.key} className={`mki-oc ${sec === s.key ? 'on' : ''} ${sec && sec !== s.key ? 'dim' : ''}`} style={{ '--sc': s.color } as React.CSSProperties} onClick={() => setSec(sec === s.key ? '' : s.key)}>
              <span className="mki-oc-h">
                <b>
                  {s.icon} {s.label}
                </b>
                <small>{items.filter((x) => x.section === s.key).length}</small>
              </span>
              <ul>
                {lines.slice(0, 4).map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>
      <div className="mki-bar">
        {sec ? (
          <button className="link small" onClick={() => setSec('')}>
            ← 전체 보기
          </button>
        ) : (
          <span className="muted small">전체 {items.length}개</span>
        )}
        <input className="mkt-q" placeholder="🔍 자료 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {SECTIONS.filter((s) => !sec || s.key === sec).map((s, si) => {
        const list = shown.filter((x) => x.section === s.key).sort((a, b) => (b.period || b.at || '').localeCompare(a.period || a.at || ''));
        return (
          <section key={s.key} className="mki-sec" style={{ '--sc': s.color } as React.CSSProperties}>
            <div className="mki-sec-h">
              <span className="mki-step">{si + 1}</span>
              <b>
                {s.icon} {s.label}
              </b>
              <span className="muted small">{s.desc}</span>
            </div>
            {sec && <SecGuide s={s} g={guides[s.key] ?? {}} canEdit={canEdit} onSave={(g) => saveGuide(s.key, g)} />}
            <div className="mki-grid">
              {list.map((it) => (
                <button key={it.id} className="mki-card" onClick={() => setOpen(it.id)}>
                  <span className="mki-ic">{it.icon || (it.src === 'table' ? '📊' : it.src === 'link' ? '🔗' : '📄')}</span>
                  <b className="mki-t" title={titleOf(it)}>{titleOf(it)}</b>
                  <span className="mki-meta">
                    <span className="mki-src">{SRC_LABEL[it.src ?? 'page']}</span>
                    {it.period && <span className="mki-period">🗓 {it.period}</span>}
                    {!!it.files?.length && <span className="mki-src">📎 {it.files.length}</span>}
                    {!!it.extraTables?.length && <span className="mki-src">📊 {it.extraTables.length}</span>}
                  </span>
                  {summaryOf(it) && <span className="mki-sum">{summaryOf(it)}</span>}
                  {it.src === 'table' && <TableCount id={it.tableId} />}
                  <span className="mki-by muted small">
                    {nameOf(it.createdBy) || ''} · {ymd(it.updatedAt || it.at)}
                  </span>
                </button>
              ))}
              {canEdit && (
                <button className="mki-card mki-add" onClick={() => setAdding({ section: s.key, src: 'page' })}>
                  ＋ 자료 추가
                </button>
              )}
              {!list.length && !canEdit && <p className="muted small">아직 자료가 없어요</p>}
            </div>
          </section>
        );
      })}
      {adding && <AddModal it={adding} onClose={() => setAdding(null)} me={me} myName={myName} onDone={(id) => (setAdding(null), id && setOpen(id))} />}
    </>
  );
}

/** 붙인 표: 누르면 크게 열리는 카드 */
function TableCard({ id, name, onOpen }: { id: string; name: string; onOpen: () => void }) {
  const t = useMktTable(id);
  const head = t?.csv ? parseCsv(t.csv).head.slice(0, 4) : [];
  return (
    <button className="mki-tcard" onClick={onOpen}>
      <span className="mki-tcard-ic">📊</span>
      <b>{name}</b>
      <small>{t ? `${t.rows ?? 0}줄 · ${t.cols ?? 0}칸` : '불러오는 중…'}</small>
      {head.length > 0 && <span className="mki-tcard-cols">{head.join(' · ')}{(t?.cols ?? 0) > 4 ? ' …' : ''}</span>}
    </button>
  );
}

function TableCount({ id }: { id?: string }) {
  const t = useMktTable(id);
  if (!t) return <span className="mki-sum muted">표가 아직 없어요</span>;
  return (
    <span className="mki-sum">
      {t.rows ?? 0}줄 · {t.cols ?? 0}칸
    </span>
  );
}

/* ---------- 자료 보기 ---------- */
export function Reader({ it, pages, canEdit, nameOf, onBack, onEdit, adding, setAdding, me, myName, where, back = '← 자료실', groups }: { it: MktItem; pages: ManualPage[]; canEdit: boolean; nameOf: (e?: string) => string; onBack: () => void; onEdit: () => void; adding: (Partial<MktItem> & { section?: SecKey }) | null; setAdding: (v: null) => void; me: string; myName: string; where?: string; back?: string; groups?: GroupOpt[] }) {
  const [pageId, setPageId] = useState(it.pageId);
  useEffect(() => setPageId(it.pageId), [it.pageId]);
  const page = pages.find((p) => p.id === pageId);
  const kids = pages.filter((p) => p.parentId === pageId).sort((a, b) => a.order - b.order);
  const trail: ManualPage[] = [];
  for (let p = page; p && p.id !== it.pageId; p = pages.find((x) => x.id === p!.parentId)) trail.unshift(p);
  const sec = SECTIONS.find((s) => s.key === it.section);
  const del = async () => {
    if (!confirm(`'${it.title}' 자료를 지울까요?`)) return;
    if (it.src === 'page' && it.pageId) {
      const all: string[] = [];
      const walk = (id: string) => (all.push(id), pages.filter((p) => p.parentId === id).forEach((p) => walk(p.id)));
      walk(it.pageId);
      for (const id of all) await deleteManual(id).catch(() => {});
    }
    await deleteMkt(it.id);
    onBack();
  };
  return (
    <>
      <div className="mki-read-bar">
        <button className="link" onClick={onBack}>
          {back}
        </button>
        <span className="muted small">
          {where ?? `${sec?.icon ?? ''} ${sec?.label ?? ''}`}
          {[it.period && `🗓 ${it.period}`, nameOf(it.createdBy), ymd(it.updatedAt || it.at)].filter(Boolean).map((x) => ` · ${x}`).join('')}
        </span>
        <span style={{ flex: 1 }} />
        {canEdit && (
          <>
            <button onClick={onEdit}>✏️ 정보 고치기</button>
            <button className="danger" onClick={() => void del()}>
              🗑 지우기
            </button>
          </>
        )}
      </div>
      <h2 className="mki-read-h">
        <span>{it.icon || '📄'}</span> {it.title}
      </h2>
      {it.note && <p className="mki-note">{it.note}</p>}
      {it.src === 'text' && !!it.body?.trim() && (
        <div className="mn-body mn-read mki-body mki-text">
          <MarkView text={it.body ?? ''} />
        </div>
      )}
      {it.src === 'table' && it.tableId && <MktTableBox id={it.tableId} name={it.title} canEdit={canEdit && !CREATOR_TABLES.some((c) => c.id === it.tableId)} by={me} />}
      {it.src === 'link' && it.link && (
        <div className="mki-link">
          <a className="primary-link" href={it.link} target="_blank" rel="noreferrer">
            🔗 새 창에서 열기
          </a>
          {drivePreview(it.link) && <iframe src={drivePreview(it.link)} title={it.title} className="mki-frame" />}
        </div>
      )}
      {it.src === 'page' && (
        <>
          {trail.length > 0 && (
            <div className="mki-trail small">
              <button className="link small" onClick={() => setPageId(it.pageId)}>
                {it.title}
              </button>
              {trail.map((p) => (
                <span key={p.id}>
                  {' › '}
                  <button className="link small" onClick={() => setPageId(p.id)}>
                    {p.title}
                  </button>
                </span>
              ))}
            </div>
          )}
          {page ? (
            <>
              {trail.length > 0 && (
                <h3 className="mki-sub-h">
                  {page.icon} {page.title}
                </h3>
              )}
              <div
                className="mn-body mn-read mki-body"
                onClick={(e) => {
                  const el = e.target as HTMLElement;
                  const fa = el.closest('a.mn-file') as HTMLAnchorElement | null;
                  if (fa) {
                    e.preventDefault();
                    toggleFilePreview(fa);
                    return;
                  }
                  const th = el.closest('.mn-toggle-h') as HTMLElement | null;
                  const t = th?.parentElement;
                  if (t?.classList.contains('mn-toggle')) t.setAttribute('data-open', t.getAttribute('data-open') === 'true' ? 'false' : 'true');
                }}
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(page.html) }}
              />
              {kids.length > 0 && (
                <div className="mki-kids">
                  <b className="small">하위 페이지</b>
                  {kids.map((k) => (
                    <button key={k.id} className="mki-kid" onClick={() => setPageId(k.id)}>
                      {k.icon || '📄'} {k.title}
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="muted small">페이지를 불러오는 중이거나 지워졌어요</p>
          )}
        </>
      )}
      {!groups && <Extras it={it} canEdit={canEdit} me={me} />}
      {adding && <AddModal it={adding} groups={groups} onClose={() => setAdding(null)} me={me} myName={myName} onDone={() => setAdding(null)} />}
    </>
  );
}

/** 자료 하나에 메모 · CSV 표 여러 개 · 파일 · 드라이브 링크 더 붙이기 */
function Extras({ it, canEdit, me }: { it: MktItem; canEdit: boolean; me: string }) {
  const [memo, setMemo] = useState<string | null>(null);
  const [n, setN] = useState(0);
  const [busy, setBusy] = useState('');
  const [openT, setOpenT] = useState<string | null>(null); // 누른 표 (크게 보기)
  const csvIn = useRef<HTMLInputElement>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  const tables = it.extraTables ?? [];
  const files = it.files ?? [];
  const patch = (p: Partial<MktItem>) => saveMkt({ ...it, ...p } as MktItem, me);
  const run = async (label: string, f: () => Promise<unknown>) => {
    setBusy(label);
    try {
      await f();
    } catch (e) {
      alert(`${label.replace('…', '')} 실패: ${(e as Error).message}`);
    }
    setBusy('');
  };
  const addCsv = (list: File[]) =>
    run('표 올리는 중…', async () => {
      const add: { id: string; name: string }[] = [];
      for (const f of list) {
        const csv = await readCsvFile(f);
        const p = parseCsv(csv);
        if (!p.rows.length) continue;
        const id = `ins_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
        const name = cleanCsvName(f.name);
        await saveMktTable(id, { name, csv, rows: p.rows.length, cols: p.head.length, by: me });
        add.push({ id, name });
      }
      if (add.length) await patch({ extraTables: [...tables, ...add] });
    });
  const addFiles = (list: File[]) =>
    run('파일 올리는 중…', async () => {
      const big = list.filter((f) => f.size > 50 * 1024 * 1024);
      if (big.length) alert(`50MB 넘는 파일은 못 올려요: ${big.map((f) => f.name).join(', ')}\n구글 드라이브에 올리고 '＋ 드라이브 링크'로 붙여 주세요.`);
      const add: { name: string; url: string; size: number }[] = [];
      for (const f of list.filter((x) => x.size <= 50 * 1024 * 1024)) add.push({ name: f.name, url: await uploadManualImage(`mkt-${it.id}`, f), size: f.size });
      if (add.length) await patch({ files: [...files, ...add] });
    });
  const addLink = () => {
    const url = prompt('구글 드라이브 · 문서 링크')?.trim();
    if (!url) return;
    if (!/^https:\/\//i.test(url)) return alert('https:// 로 시작하는 링크를 넣어 주세요');
    const name = prompt('보일 이름', '드라이브 파일')?.trim() || '링크';
    void run('저장 중…', () => patch({ files: [...files, { name, url }] }));
  };
  const kb = (b?: number) => (b == null ? '' : b >= 1048576 ? `${(b / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(b / 1024))}KB`);
  const hasMemo = !!textOfHtml(it.bodyHtml).trim();
  if (!canEdit && !hasMemo && !tables.length && !files.length) return null;
  return (
    <div className="mki-extras">
      {memo !== null ? (
        <div className="mki-x-memo">
          <RichEdit docKey={`x-${it.id}-${n}`} fileKey={`mkt-${it.id}`} value={memo} onChange={setMemo} placeholder="메모 · 분석 기준 · 설명 (노션에서 붙여 넣어도 돼요)" />
          <div className="mkm2-foot">
            <span style={{ flex: 1 }} />
            <button onClick={() => setMemo(null)}>취소</button>
            <button className="primary mk-new" onClick={() => void run('저장 중…', () => patch({ bodyHtml: memo })).then(() => setMemo(null))}>
              💾 저장
            </button>
          </div>
        </div>
      ) : !hasMemo ? (
        canEdit && (
          <button className="mki-x-memo-add" onClick={() => (setMemo(''), setN((x) => x + 1))}>
            ＋ 메모 쓰기 <small>설명 · 분석 기준 · 노션 붙여넣기</small>
          </button>
        )
      ) : (
        hasMemo && (
          <div className="mki-x-memo mki-body">
            {canEdit && (
              <button className="mkp-edit mki-x-ed" onClick={() => (setMemo(it.bodyHtml ?? ''), setN((x) => x + 1))}>
                ✏️ 메모 수정
              </button>
            )}
            <RichView html={it.bodyHtml!} />
          </div>
        )
      )}
      {files.length > 0 && (
        <div className="mki-x-files">
          {files.map((f, i) => (
            <span key={f.url + i} className="mki-x-file">
              <a className="mn-file" href={f.url} target="_blank" rel="noreferrer noopener">
                {f.size == null ? '🔗' : '📎'} {f.name}
                {f.size != null && <small> · {kb(f.size)}</small>}
              </a>
              {canEdit && (
                <button className="link small" title="빼기" onClick={() => confirm(`'${f.name}'을(를) 뺄까요?`) && void run('저장 중…', () => patch({ files: files.filter((_, j) => j !== i) }))}>
                  ✕
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      {tables.length > 0 && (
        <div className="mki-x-tcards">
          {tables.map((t) => (
            <TableCard key={t.id} id={t.id} name={cleanCsvName(t.name)} onOpen={() => setOpenT(t.id)} />
          ))}
        </div>
      )}
      {openT &&
        (() => {
          const t = tables.find((x) => x.id === openT);
          if (!t) return null;
          const nm = cleanCsvName(t.name);
          return (
            <div className="modal-backdrop" onClick={() => setOpenT(null)}>
              <div className="modal mki-tmodal" onClick={(e) => e.stopPropagation()}>
                <div className="mki-x-th">
                  <b>📊 {nm}</b>
                  <span style={{ flex: 1 }} />
                  {canEdit && (
                    <>
                      <button
                        className="link small"
                        onClick={() => {
                          const v = prompt('표 이름', nm)?.trim();
                          if (v) void run('저장 중…', () => patch({ extraTables: tables.map((x) => (x.id === t.id ? { ...x, name: v } : x)) }));
                        }}
                      >
                        ✏️ 이름
                      </button>
                      <button className="link small" onClick={() => confirm(`'${nm}' 표를 뺄까요?`) && void run('저장 중…', () => patch({ extraTables: tables.filter((x) => x.id !== t.id) })).then(() => setOpenT(null))}>
                        ✕ 빼기
                      </button>
                    </>
                  )}
                  <button onClick={() => setOpenT(null)}>닫기</button>
                </div>
                <MktTableBox id={t.id} name={nm} canEdit={canEdit} by={me} />
              </div>
            </div>
          );
        })()}
      {canEdit && (
        <div className="mki-x-add">
          <input ref={csvIn} type="file" accept=".csv,text/csv" multiple hidden onChange={(e) => (void addCsv([...(e.target.files ?? [])]), (e.target.value = ''))} />
          <input ref={fileIn} type="file" multiple hidden onChange={(e) => (void addFiles([...(e.target.files ?? [])]), (e.target.value = ''))} />
          <button onClick={() => csvIn.current?.click()}>＋ CSV 표</button>
          <button onClick={() => fileIn.current?.click()}>＋ 파일 (PDF 등 · 50MB까지)</button>
          <button onClick={addLink}>＋ 드라이브 링크</button>
          {busy && <span className="small">⏳ {busy}</span>}
        </div>
      )}
    </div>
  );
}

/* ---------- 자료 추가 · 정보 고치기 ---------- */
export function AddModal({ it, onClose, onDone, me, myName, groups }: { it: Partial<MktItem> & { section?: SecKey }; onClose: () => void; onDone: (id?: string) => void; me: string; myName: string; groups?: GroupOpt[] }) {
  const guide = !!groups; // 🔖 브랜드 가이드 게시물
  const [v, setV] = useState(it);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const fileIn = useRef<HTMLInputElement>(null);
  const editing = !!it.id;
  const set = (p: Partial<MktItem>) => setV({ ...v, ...p });
  const go = async () => {
    setErr('');
    try {
      let next: Partial<MktItem> = { ...v, kind: guide ? 'guide' : 'insight' };
      if (!editing) {
        if (next.src === 'page') {
          if (!files.length) throw new Error('노션에서 내보낸 파일(zip · html · md)을 골라 주세요');
          setBusy('가져오는 중…');
          const { importNotion } = await import('../lib/notionImport');
          const r = await importNotion(files, { me, myName, parentId: null, startOrder: 0, scope: 'mkt', onProgress: setBusy });
          if (!r.rootIds.length) throw new Error(r.failed || '페이지를 못 가져왔어요');
          next = { ...next, pageId: r.rootIds[0] };
        } else if (next.src === 'table' && !CREATOR_TABLES.some((c) => c.id === next.tableId)) {
          const f = files[0];
          if (!f) throw new Error('CSV 파일을 골라 주세요');
          setBusy('표 올리는 중…');
          const csv = await readCsvFile(f);
          const p = parseCsv(csv);
          if (!p.rows.length) throw new Error('표 내용이 없어요');
          const tableId = `ins_${Date.now().toString(36)}`;
          await saveMktTable(tableId, { name: next.title || f.name, csv, rows: p.rows.length, cols: p.head.length, by: me });
          next = { ...next, tableId };
          if (!next.title?.trim()) next.title = cleanCsvName(f.name);
        } else if (next.src === 'link' && !next.link?.trim()) throw new Error('링크를 넣어 주세요');
        else if (guide && next.src === 'text' && !next.body?.trim()) throw new Error('내용을 써 주세요');
      }
      if (!next.title?.trim() && next.src !== 'page') {
        const ct = CREATOR_TABLES.find((c) => c.id === next.tableId);
        if (ct) next.title = ct.file;
        else throw new Error('제목을 써 주세요');
      }
      const id = await saveMkt({ ...next, title: (next.title ?? '').trim() } as MktItem, me); // 노션 페이지는 비워 두면 그 페이지 제목
      onDone(editing ? undefined : id);
    } catch (e) {
      setErr((e as Error).message || '못 했어요 — deploy.bat 를 돌린 뒤 다시 해 주세요');
    }
    setBusy('');
  };
  const f = (label: string, el: React.ReactNode) => (
    <label className="mk-f">
      <span>{label}</span>
      {el}
    </label>
  );
  const linked = CREATOR_TABLES.some((c) => c.id === v.tableId);
  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div className="modal mk-modal" onClick={(e) => e.stopPropagation()}>
        <h3>{guide ? (editing ? '게시물 고치기' : '게시물 추가') : editing ? '자료 정보 고치기' : '자료 추가'}</h3>
        <div className="mk-fs">
          {guide &&
            f(
              '어디에',
              <select value={v.group ?? ''} onChange={(e) => set({ group: e.target.value })}>
                {groups!.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>,
            )}
          {!guide && f(
            '칸',
            <span className="mk-opts">
              {SECTIONS.map((s) => (
                <button type="button" key={s.key} className={`mk-type ${v.section === s.key ? 'on' : ''}`} style={{ '--t': s.color } as React.CSSProperties} onClick={() => set({ section: s.key })}>
                  {s.icon} {s.label}
                </button>
              ))}
            </span>,
          )}
          {!editing &&
            f(
              '가져올 것',
              <span className="mk-opts">
                {(
                  [
                    ['text', guide ? '✍️ 직접 쓰기' : '📝 빈 페이지 (메모 · 파일 여러 개)'],
                    ['page', '📥 노션 페이지'],
                    ['table', '📊 CSV 표'],
                    ['creators', '👥 크리에이터 표 연결'],
                    ['link', '🔗 링크'],
                  ] as const
                )
                  .filter(([k]) => (guide ? k !== 'table' && k !== 'creators' : true))
                  .map(([k, l]) => {
                  const on = k === 'creators' ? v.src === 'table' && linked : k === 'table' ? v.src === 'table' && !linked : v.src === k;
                  return (
                    <button type="button" key={k} className={`mk-type ${on ? 'on' : ''}`} style={{ '--t': '#8f2d3c' } as React.CSSProperties} onClick={() => (setFiles([]), set(k === 'creators' ? { src: 'table', tableId: CREATOR_TABLES[1].id } : { src: k, tableId: undefined }))}>
                      {l}
                    </button>
                  );
                })}
              </span>,
            )}
          {!editing && v.src === 'page' && f('노션 파일', <FilePick files={files} accept=".zip,.html,.htm,.md" multiple onPick={setFiles} input={fileIn} hint="노션 › ⋯ › 내보내기 (HTML · 하위 페이지 포함) 로 받은 zip" />)}
          {!editing && v.src === 'table' && !linked && f('CSV 파일', <FilePick files={files} accept=".csv,text/csv" onPick={setFiles} input={fileIn} hint="노션 데이터베이스 › 내보내기 › CSV" />)}
          {!editing &&
            v.src === 'table' &&
            linked &&
            f(
              '어느 표',
              <select value={v.tableId} onChange={(e) => set({ tableId: e.target.value })}>
                {CREATOR_TABLES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} ({c.file})
                  </option>
                ))}
              </select>,
            )}
          {v.src === 'link' && f('링크', <input value={v.link ?? ''} onChange={(e) => set({ link: e.target.value })} placeholder="구글 드라이브 · 노션 공개 링크 등" />)}
          {!guide && !editing && v.src === 'text' && <p className="muted small">추가한 뒤 그 페이지에서 메모를 쓰고 CSV 표 · 파일 · 드라이브 링크를 여러 개 붙일 수 있어요.</p>}
          {guide && v.src === 'text' && f('내용', <MarkArea value={v.body ?? ''} onChange={(body) => set({ body })} rows={10} placeholder="글자를 고르고 굵게 · 기울임 · 형광펜" />)}
          {f('제목', <input value={v.title ?? ''} onChange={(e) => set({ title: e.target.value })} placeholder={editing ? '' : '비워 두면 노션 페이지 · 파일 제목으로'} />)}
          {f('아이콘', <input value={v.icon ?? ''} onChange={(e) => set({ icon: e.target.value })} placeholder="📈 (이모지 하나)" maxLength={4} />)}
          {!guide && f('한 줄 요약', <textarea rows={2} value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} placeholder="카드에 보일 요약 — 비워 두면 본문 앞부분" />)}
        </div>
        {busy && <p className="small">⏳ {busy}</p>}
        {err && <p className="danger-text small">{err}</p>}
        <div className="mk-actions">
          <span style={{ flex: 1 }} />
          <button onClick={onClose} disabled={!!busy}>
            취소
          </button>
          <button className="primary" onClick={() => void go()} disabled={!!busy}>
            {editing ? '저장' : '추가'}
          </button>
        </div>
      </div>
    </div>
  );
}

function FilePick({ files, accept, multiple, onPick, input, hint }: { files: File[]; accept: string; multiple?: boolean; onPick: (f: File[]) => void; input: React.RefObject<HTMLInputElement | null>; hint: string }) {
  return (
    <span className="mki-file">
      <input ref={input} type="file" accept={accept} multiple={multiple} hidden onChange={(e) => onPick([...(e.target.files ?? [])])} />
      <button type="button" onClick={() => input.current?.click()}>
        파일 고르기
      </button>
      <span className="muted small">{files.length ? files.map((f) => f.name).join(', ') : hint}</span>
    </span>
  );
}

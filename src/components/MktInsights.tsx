// 📊 마케팅 › Insights / Analytics = 자료실 (인수인계용)
//   🗂 Data Archive (원본 데이터) · 📈 Analysis Reports (기간별 분석) · 🔬 Research (공부한 것)
//   자료 하나 = 노션에서 가져온 페이지 · CSV 표 · 크리에이터 표 연결 · 링크
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNameOf } from './AddressBook';
import { deleteManual, drivePreview, sanitizeHtml, useManuals, type ManualPage } from '../lib/manuals';
import { deleteMkt, saveMkt, type MktItem } from '../lib/marketing';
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
const SRC_LABEL = { page: '📄 페이지', table: '📊 표', link: '🔗 링크', text: '✍️ 글' } as const;
export type GroupOpt = { id: string; label: string };
const textOf = (html: string) => {
  const d = new DOMParser().parseFromString(html.replace(/<\/(p|h[1-6]|li|div|tr|td|blockquote)>/gi, ' $&').replace(/<br\s*\/?>/gi, ' '), 'text/html');
  return (d.body.textContent ?? '').replace(/\s+/g, ' ').trim();
};
const ymd = (iso?: string) => (iso ? iso.slice(2, 10).replace(/-/g, '.') : '');

export default function MktInsights({ items, canEdit, me, myName }: { items: MktItem[]; canEdit: boolean; me: string; myName: string }) {
  const pages = useManuals('mkt');
  const nameOf = useNameOf();
  const [sec, setSec] = useState<'' | SecKey>('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<(Partial<MktItem> & { section: SecKey }) | null>(null);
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
      <p className="muted small mki-intro">인수인계 자료실이에요. 처음 오신 분은 🗂 원본 데이터 → 📈 분석 보고서 → 🔬 리서치 순서로 보면 흐름이 잡혀요.</p>
      <div className="mki-bar">
        <span className="mk-views">
          <button className={!sec ? 'on' : ''} onClick={() => setSec('')}>
            전체 {items.length}
          </button>
          {SECTIONS.map((s) => (
            <button key={s.key} className={sec === s.key ? 'on' : ''} onClick={() => setSec(s.key)}>
              {s.icon} {s.label} {items.filter((x) => x.section === s.key).length}
            </button>
          ))}
        </span>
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
            <div className="mki-grid">
              {list.map((it) => (
                <button key={it.id} className="mki-card" onClick={() => setOpen(it.id)}>
                  <span className="mki-ic">{it.icon || (it.src === 'table' ? '📊' : it.src === 'link' ? '🔗' : '📄')}</span>
                  <b className="mki-t">{titleOf(it)}</b>
                  <span className="mki-meta">
                    <span className="mki-src">{SRC_LABEL[it.src ?? 'page']}</span>
                    {it.period && <span className="mki-period">🗓 {it.period}</span>}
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
      {it.src === 'text' && (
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
              <div className="mn-body mn-read mki-body" dangerouslySetInnerHTML={{ __html: sanitizeHtml(page.html) }} />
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
      {adding && <AddModal it={adding} groups={groups} onClose={() => setAdding(null)} me={me} myName={myName} onDone={() => setAdding(null)} />}
    </>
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
          if (!next.title?.trim()) next.title = f.name.replace(/\.csv$/i, '');
        } else if (next.src === 'link' && !next.link?.trim()) throw new Error('링크를 넣어 주세요');
        else if (next.src === 'text' && !next.body?.trim()) throw new Error('내용을 써 주세요');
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
                    ['page', '📥 노션 페이지'],
                    ['table', '📊 CSV 표'],
                    ['creators', '👥 크리에이터 표 연결'],
                    ['link', '🔗 링크'],
                    ['text', '✍️ 직접 쓰기'],
                  ] as const
                )
                  .filter(([k]) => (guide ? k !== 'table' && k !== 'creators' : k !== 'text'))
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
          {v.src === 'text' && f('내용', <MarkArea value={v.body ?? ''} onChange={(body) => set({ body })} rows={10} placeholder="글자를 고르고 굵게 · 기울임 · 형광펜" />)}
          {f('제목', <input value={v.title ?? ''} onChange={(e) => set({ title: e.target.value })} placeholder={editing ? '' : '비워 두면 노션 페이지 · 파일 제목으로'} />)}
          {f('아이콘', <input value={v.icon ?? ''} onChange={(e) => set({ icon: e.target.value })} placeholder="📈 (이모지 하나)" maxLength={4} />)}
          {!guide && f('기간', <input value={v.period ?? ''} onChange={(e) => set({ period: e.target.value })} placeholder="예) 2026.04.10 ~ 05.08 (분석 보고서면 꼭)" />)}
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

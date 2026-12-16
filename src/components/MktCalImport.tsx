// 📥 마케팅 달력: 예전 기록 CSV 한 번에 넣기 (관리자만 · 1회성)
//   노션 › 데이터베이스 › 내보내기 › CSV → 칸 짝짓기(자동으로 짐작) → 미리 보기 → 넣기 · 방금 넣은 묶음 되돌리기
import { useMemo, useRef, useState } from 'react';
import { deleteMkt, saveMkt, type EType, type MktItem } from '../lib/marketing';
import { dateKey, parseCsv, readCsvFile } from './MktTable';

type Field = 'title' | 'date' | 'etype' | 'platforms' | 'formats' | 'done' | 'link' | 'attendees' | 'place' | 'owner' | 'project' | 'note';
const FIELDS: { key: Field; label: string; guess: RegExp }[] = [
  { key: 'title', label: '제목 *', guess: /^(name|title|제목|이름|콘텐츠|content)$/i },
  { key: 'date', label: '날짜 *', guess: /date|날짜|일자|업로드일|게시일/i },
  { key: 'etype', label: '일정 종류', guess: /^(category|일정|종류|구분|분류|일정 종류)$/i },
  { key: 'platforms', label: '플랫폼', guess: /platform|플랫폼|sns|채널|channel/i },
  { key: 'formats', label: '형태', guess: /^type$|format|형태|타입|형식/i }, // 노션 플래너는 Type 칸에 Reels · Post
  { key: 'done', label: '업로드 여부', guess: /^posted$|status|상태|업로드 ?여부|완료|done|^uploaded$/i },
  { key: 'link', label: '링크', guess: /url|link|링크/i },
  { key: 'attendees', label: '참석자', guess: /참석|attendee/i },
  { key: 'place', label: '장소', guess: /장소|place|location/i },
  { key: 'owner', label: '담당자', guess: /assignee|담당|owner/i },
  { key: 'project', label: '프로젝트', guess: /프로젝트|project/i },
  { key: 'note', label: '메모', guess: /note|memo|메모|비고|설명/i },
];
const typeOf = (v: string): EType => {
  const t = v.toLowerCase();
  if (/미팅|회의|meet/.test(t)) return 'meeting';
  if (/촬영|shoot|film/.test(t)) return 'shoot';
  if (/이벤트|event|캠페인|campaign/.test(t)) return 'event';
  return 'upload';
};
const split = (v: string) => v.split(/[,/·]\s*/).map((x) => x.trim()).filter(Boolean);
const platOf = (v: string) => split(v).map((x) => (/tik|틱톡/i.test(x) ? '틱톡' : /insta|인스타/i.test(x) ? '인스타' : x));
const fmtOf = (v: string) => split(v).map((x) => (/reel|릴스/i.test(x) ? '릴스' : /stor|스토리/i.test(x) ? '스토리' : /post|포스트|피드|feed/i.test(x) ? '포스트' : x));
const doneOf = (v: string) => /^(yes|y|true|o|✓|✔|done|완료|업로드 ?완료|uploaded|posted|published|게시|live)/i.test(v.trim());
const endOf = (v: string) => {
  const m = v.split(/→|->|~/);
  return m.length > 1 ? dateKey(m[1]) : '';
};

// 노션 관계 칸: "이름 (https://www.notion.so/…)" 여러 개면 쉼표로 → 앞 이름만
const relNames = (v: string) => v.split(/,(?![^(]*\))/).map((x) => x.replace(/\s*\(https?:[^)]*\)\s*$/, '').trim()).filter(Boolean);
const norm = (v: string) => v.replace(/\s+/g, '').toLowerCase();

export default function MktCalImport({ me, onClose, projects }: { me: string; onClose: () => void; projects: MktItem[] }) {
  const input = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState<{ head: string[]; rows: string[][]; name: string } | null>(null);
  const [map, setMap] = useState<Partial<Record<Field, number>>>({});
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [last, setLast] = useState<string[]>([]);
  const pick = async (f?: File) => {
    if (!f) return;
    const p = parseCsv(await readCsvFile(f));
    const head = p.head.map((h) => h.replace(/^﻿/, '').trim());
    const m: Partial<Record<Field, number>> = {};
    for (const fd of FIELDS) {
      const i = head.findIndex((h, j) => fd.guess.test(h) && !Object.values(m).includes(j));
      if (i >= 0) m[fd.key] = i;
    }
    if (m.title === undefined) m.title = 0;
    setCsv({ head, rows: p.rows, name: f.name });
    setMap(m);
    setMsg('');
  };
  const items = useMemo(() => {
    if (!csv) return [];
    const g = (r: string[], k: Field) => (map[k] !== undefined ? (r[map[k]!] ?? '').trim() : '');
    return csv.rows
      .map((r): Omit<MktItem, 'id'> | null => {
        const date = dateKey(g(r, 'date'));
        const title = g(r, 'title');
        if (!date || !title) return null;
        const etype = map.etype !== undefined ? typeOf(g(r, 'etype')) : 'upload';
        const end = endOf(g(r, 'date'));
        const pj = relNames(g(r, 'project')).map((n) => projects.find((x) => norm(x.title) === norm(n))).find(Boolean);
        return {
          kind: 'post',
          etype,
          title,
          date,
          ...(end && end !== date ? { end } : {}),
          ...(g(r, 'platforms') ? { platforms: platOf(g(r, 'platforms')) } : {}),
          ...(g(r, 'formats') ? { formats: fmtOf(g(r, 'formats')) } : {}),
          ...(map.done !== undefined ? { done: doneOf(g(r, 'done')) } : {}),
          ...(pj ? { project: pj.id } : {}),
          ...(g(r, 'link') ? { link: g(r, 'link') } : {}),
          ...(g(r, 'attendees') ? { attendees: g(r, 'attendees') } : {}),
          ...(g(r, 'place') ? { place: g(r, 'place') } : {}),
          ...(g(r, 'note') || g(r, 'owner') ? { note: [g(r, 'owner') && `담당: ${g(r, 'owner')}`, g(r, 'note')].filter(Boolean).join('\n') } : {}),
        } as Omit<MktItem, 'id'>;
      })
      .filter((x): x is Omit<MktItem, 'id'> => !!x);
  }, [csv, map, projects]);
  const skipped = csv ? csv.rows.length - items.length : 0;
  const run = async () => {
    if (!items.length || !confirm(`달력에 ${items.length}개를 넣을까요?`)) return;
    const ids: string[] = [];
    try {
      for (const [i, it] of items.entries()) {
        setBusy(`넣는 중… ${i + 1} / ${items.length}`);
        ids.push(await saveMkt(it, me));
      }
      setMsg(`✓ ${ids.length}개 넣었어요`);
      setLast(ids);
      setCsv(null);
    } catch (e) {
      setLast(ids);
      setMsg(`${ids.length}개까지 넣고 멈췄어요 — ${(e as Error).message || 'deploy.bat 를 돌린 뒤 다시 해 주세요'}`);
    }
    setBusy('');
  };
  const undo = async () => {
    if (!confirm(`방금 넣은 ${last.length}개를 다 지울까요?`)) return;
    for (const [i, id] of last.entries()) {
      setBusy(`지우는 중… ${i + 1} / ${last.length}`);
      await deleteMkt(id).catch(() => {});
    }
    setBusy('');
    setLast([]);
    setMsg('되돌렸어요');
  };
  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div className="modal mk-modal mkci" onClick={(e) => e.stopPropagation()}>
        <h3>📥 예전 기록 CSV로 넣기</h3>
        <p className="muted small">노션 › 데이터베이스 › ⋯ › 내보내기 › CSV 로 받은 파일. 관리자에게만 보이는 1회용 기능이에요.</p>
        <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={(e) => (void pick(e.target.files?.[0]), (e.target.value = ''))} />
        <button onClick={() => input.current?.click()} disabled={!!busy}>
          📄 {csv ? `${csv.name} · ${csv.rows.length}줄 (다른 파일)` : 'CSV 파일 고르기'}
        </button>
        {csv && (
          <>
            <p className="small mkci-h">칸 짝짓기 — 자동으로 짐작했어요, 틀리면 바꿔 주세요</p>
            <div className="mkci-map">
              {FIELDS.map((fd) => (
                <label key={fd.key} className="mk-f">
                  <span>{fd.label}</span>
                  <select value={map[fd.key] ?? ''} onChange={(e) => setMap({ ...map, [fd.key]: e.target.value === '' ? undefined : +e.target.value })}>
                    <option value="">— 없음 —</option>
                    {csv.head.map((h, i) => (
                      <option key={i} value={i}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <p className="small">
              넣을 것 <b>{items.length}</b>개{skipped ? ` · 제목이나 날짜가 없어서 빼는 줄 ${skipped}개` : ''}
              {map.project !== undefined && ` · 프로젝트 연결 ${items.filter((x) => x.project).length}개 (Projects 에 같은 이름이 있는 것만)`}
            </p>
            <ul className="mkci-prev small">
              {items.slice(0, 6).map((it, i) => (
                <li key={i}>
                  <span className="mono">{it.date}</span> {it.title} <span className="muted">· {it.etype}{it.platforms?.length ? ` · ${it.platforms.join(', ')}` : ''}{it.formats?.length ? ` · ${it.formats.join(', ')}` : ''}{it.done ? ' · ✓' : ''}{it.project ? ` · ▦ ${projects.find((x) => x.id === it.project)?.title ?? ''}` : ''}</span>
                </li>
              ))}
              {items.length > 6 && <li className="muted">… 외 {items.length - 6}개</li>}
            </ul>
          </>
        )}
        {busy && <p className="small">⏳ {busy}</p>}
        {msg && <p className="small">{msg}</p>}
        <div className="mk-actions">
          {last.length > 0 && !busy && (
            <button className="danger" onClick={() => void undo()}>
              ↩ 방금 넣은 {last.length}개 되돌리기
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button onClick={onClose} disabled={!!busy}>
            닫기
          </button>
          <button className="primary mk-new" disabled={!items.length || !!busy} onClick={() => void run()}>
            달력에 넣기
          </button>
        </div>
      </div>
    </div>
  );
}

// 📣 마케팅 (도구함 › 마케팅): 콘텐츠 달력 · 프로젝트 · 크리에이터 · 미팅 · 이달 목표 · 브랜드 가이드
//   mkt/{id}            = { kind: 'post'(달력 일정) | 'project' | 'creator' | 'meeting' | 'goal', title, … , createdBy, at, updatedAt }
//   mktConfig/members   = { emails: [마케팅 담당자 이메일…] }   ← 관리자 설정 › 사용자 · 권한
//   mktConfig/brand     = { text }                              ← 브랜드 가이드 (자유 글)
//   관리자 + 마케팅 담당자 (MKT_OPEN 을 false 로 바꾸면 다시 관리자만)
import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';

/** 마케팅 담당자에게도 페이지를 열지 (확정 전에는 관리자만) */
export const MKT_OPEN = true;

export type MktKind = 'post' | 'project' | 'creator' | 'meeting' | 'goal' | 'insight' | 'guide';
export interface MktItem {
  id: string;
  kind: MktKind;
  title: string;
  date?: string; // post · meeting: yyyy-mm-dd
  status?: string; // project: 준비 · 진행 · 끝
  etype?: EType; // post(달력 일정): 업로드 · 미팅 · 촬영 · 이벤트
  platforms?: string[]; // 업로드 · 이벤트: 틱톡 · 인스타
  formats?: string[]; // 업로드: 릴스 · 포스트 · 스토리
  attendees?: string; // 미팅 참석자 · 촬영 출연자
  place?: string; // 미팅 · 촬영 장소
  prep?: string; // 촬영 준비물
  creator?: string;
  project?: string;
  link?: string;
  note?: string;
  start?: string; // project
  end?: string;
  handle?: string; // creator
  channel?: string;
  contact?: string;
  month?: string; // goal: yyyy-mm
  done?: boolean; // 업로드: 올렸는지
  section?: 'archive' | 'report' | 'research'; // insight: 자료실 칸
  src?: 'page' | 'table' | 'link' | 'text'; // insight · guide: 노션 페이지 · 표 · 링크 · 직접 쓰기
  group?: string; // guide: 브랜드 가이드의 어느 구분(소제목) 아래
  body?: string; // src 'text': 직접 쓴 본문
  bodyHtml?: string; // 회의록: 서식 있는 본문 (HTML)
  order?: number;
  pageId?: string; // 매뉴얼 저장소(scope 'mkt')의 페이지
  tableId?: string; // mktTables
  extraTables?: { id: string; name: string }[]; // insight: 더 붙인 CSV 표들
  files?: { name: string; url: string; size?: number }[]; // insight: 붙인 파일 · 드라이브 링크
  icon?: string;
  author?: string; // 회의록 · 프로젝트: 실제로 쓴 사람 (올린 사람과 다를 때)
  period?: string; // 예) 4/10 ~ 5/8
  createdBy?: string;
  at?: string;
  updatedAt?: string;
}

/** 일정 종류 (달력 칸에서 고름) — 종류마다 쓰는 칸이 다름 */
export const ETYPES = [
  { key: 'upload', label: '업로드', icon: '📤', color: '#8f2d3c' },
  { key: 'meeting', label: '미팅', icon: '🤝', color: '#2f6fb5' },
  { key: 'shoot', label: '촬영', icon: '🎬', color: '#c27a12' },
  { key: 'event', label: '이벤트', icon: '🎉', color: '#2c8a4b' },
] as const;
export type EType = (typeof ETYPES)[number]['key'];
export const PLATFORMS = [
  { key: '틱톡', color: '#d3e7fb', ink: '#1f5d99' },
  { key: '인스타', color: '#fbd9e6', ink: '#a32a5c' },
] as const;
export const FORMATS = [
  { key: '릴스', color: '#fde3cc', ink: '#a5520f' },
  { key: '포스트', color: '#e9e6e4', ink: '#5b4a42' },
  { key: '스토리', color: '#f6dfe2', ink: '#8f2d3c' },
] as const;
export const etypeOf = (k?: string) => ETYPES.find((t) => t.key === k) ?? ETYPES[0];
export const tagOf = (k: string) => [...PLATFORMS, ...FORMATS].find((c) => c.key === k) ?? { key: k, color: '#eee', ink: '#555' };

// ---------- 로컬 (테스트용 · 브라우저에만) ----------
const LS = 'gd:mkt';
const LSC = 'gd:mktConfig';
const readLocal = <T,>(k: string, d: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(k) ?? 'null') as T) ?? d;
  } catch {
    return d;
  }
};
const writeLocal = (k: string, v: unknown) => {
  localStorage.setItem(k, JSON.stringify(v));
  window.dispatchEvent(new Event('gd-mkt'));
};
const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** 마케팅 항목 전부 (이 화면을 열었을 때만 읽음) */
export function useMkt(): MktItem[] | null {
  const [list, setList] = useState<MktItem[] | null>(null);
  useEffect(() => {
    if (DATA_MODE === 'local') {
      const load = () => setList(readLocal<MktItem[]>(LS, []));
      load();
      window.addEventListener('gd-mkt', load);
      return () => window.removeEventListener('gd-mkt', load);
    }
    return onSnapshot(
      collection(db, 'mkt'),
      (snap) => setList(snap.docs.map((d) => ({ ...(d.data() as Omit<MktItem, 'id'>), id: d.id }))),
      () => setList([]),
    );
  }, []);
  return list;
}

export async function saveMkt(item: Omit<MktItem, 'id'> & { id?: string }, by: string) {
  const now = new Date().toISOString();
  const id = item.id || `${item.kind}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const { id: _drop, ...rest } = item; // eslint-disable-line @typescript-eslint/no-unused-vars
  const data = clean({ ...rest, updatedAt: now, ...(item.id ? {} : { createdBy: by, at: now }) });
  if (DATA_MODE === 'local') {
    const l = readLocal<MktItem[]>(LS, []);
    const i = l.findIndex((x) => x.id === id);
    if (i >= 0) l[i] = { ...l[i], ...data, id };
    else l.push({ ...(data as Omit<MktItem, 'id'>), id });
    writeLocal(LS, l);
    return id;
  }
  if (item.id) await setDoc(doc(db, 'mkt', id), data, { merge: true });
  else await setDoc(doc(db, 'mkt', id), data);
  return id;
}

export async function deleteMkt(id: string) {
  if (DATA_MODE === 'local') return writeLocal(LS, readLocal<MktItem[]>(LS, []).filter((x) => x.id !== id));
  await deleteDoc(doc(db, 'mkt', id));
}

/** 설정 문서 (members · brand) */
export function useMktConfig<T extends object>(key: 'members' | 'brand' | 'brandOutline' | 'insightGuide', on = true): T | null {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => {
    if (!on) return;
    if (DATA_MODE === 'local') {
      const load = () => setV((readLocal<Record<string, T>>(LSC, {})[key] ?? {}) as T);
      load();
      window.addEventListener('gd-mkt', load);
      return () => window.removeEventListener('gd-mkt', load);
    }
    return onSnapshot(
      doc(db, 'mktConfig', key),
      (d) => setV((d.data() ?? {}) as T),
      () => setV({} as T),
    );
  }, [key, on]);
  return v;
}

export async function saveMktConfig(key: 'members' | 'brand' | 'brandOutline' | 'insightGuide', data: object) {
  if (DATA_MODE === 'local') {
    const all = readLocal<Record<string, object>>(LSC, {});
    all[key] = data;
    return writeLocal(LSC, all);
  }
  await setDoc(doc(db, 'mktConfig', key), { ...data, updatedAt: new Date().toISOString() });
}

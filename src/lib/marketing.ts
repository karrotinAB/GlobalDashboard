// 📣 마케팅 (도구함 › 마케팅): 콘텐츠 달력 · 프로젝트 · 크리에이터 · 미팅 · 이달 목표 · 브랜드 가이드
//   mkt/{id}            = { kind: 'post' | 'project' | 'creator' | 'meeting' | 'goal', title, … , createdBy, at, updatedAt }
//   mktConfig/members   = { emails: [마케팅 담당자 이메일…] }   ← 관리자 설정 › 사용자 · 권한
//   mktConfig/brand     = { text }                              ← 브랜드 가이드 (자유 글)
//   지금은 관리자만 볼 수 있음 (MKT_OPEN 을 true 로 바꾸면 마케팅 담당자에게도 열림)
import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';

/** 마케팅 담당자에게도 페이지를 열지 (확정 전에는 관리자만) */
export const MKT_OPEN = false;

export type MktKind = 'post' | 'project' | 'creator' | 'meeting' | 'goal';
export interface MktItem {
  id: string;
  kind: MktKind;
  title: string;
  date?: string; // post · meeting: yyyy-mm-dd
  status?: string; // post: Idea · Draft · Ready · Posted / project: 준비 · 진행 · 끝
  channels?: string[]; // post
  creator?: string; // post: 크리에이터 이름
  project?: string; // post: 프로젝트 이름
  link?: string;
  note?: string;
  start?: string; // project
  end?: string;
  handle?: string; // creator
  channel?: string;
  contact?: string;
  month?: string; // goal: yyyy-mm
  done?: boolean; // goal
  createdBy?: string;
  at?: string;
  updatedAt?: string;
}

export const POST_STATUS = [
  { key: 'Idea', label: 'Idea', color: '#e8e4e2', ink: '#6b5d58' },
  { key: 'Draft', label: 'Draft', color: '#fbd9d5', ink: '#b3392c' },
  { key: 'Ready', label: 'Ready', color: '#fdf0c4', ink: '#8a6510' },
  { key: 'Posted', label: 'Posted', color: '#d8f0dc', ink: '#23703a' },
] as const;
export const CHANNELS = [
  { key: 'Tiktok', color: '#d3e7fb', ink: '#1f5d99' },
  { key: 'Instagram', color: '#fbd9e6', ink: '#a32a5c' },
  { key: 'YouTube', color: '#fde0e0', ink: '#b0201c' },
  { key: 'Blog', color: '#dff3e4', ink: '#2c6b3c' },
  { key: 'Facebook', color: '#dde4fb', ink: '#2f4a9e' },
  { key: 'X', color: '#e6e6e6', ink: '#333' },
] as const;
export const statusOf = (k?: string) => POST_STATUS.find((s) => s.key === k) ?? POST_STATUS[0];
export const channelOf = (k: string) => CHANNELS.find((c) => c.key === k) ?? { key: k, color: '#eee', ink: '#555' };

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
export function useMktConfig<T extends object>(key: 'members' | 'brand', on = true): T | null {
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

export async function saveMktConfig(key: 'members' | 'brand', data: object) {
  if (DATA_MODE === 'local') {
    const all = readLocal<Record<string, object>>(LSC, {});
    all[key] = data;
    return writeLocal(LSC, all);
  }
  await setDoc(doc(db, 'mktConfig', key), { ...data, updatedAt: new Date().toISOString() });
}

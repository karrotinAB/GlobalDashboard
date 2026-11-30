// 광장 › 마을 게시판 › 📢 공지사항: 누구나 씀 · 쓰면 모두에게 알림 · 각자 '확인했어요' 를 눌러야 확인 완료
//   notices/{id} = { title, body, authorEmail, authorName, createdAt, readBy: { 이메일: 확인한 때 } }
//   주간 할일 '📋 게시판' 칸: 내가 아직 확인 안 한 공지 = 내 할일 (확인하면 완료)
import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, FieldPath, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';
import { canSee, type Audience } from './audience';

export interface Notice {
  id: string;
  title: string;
  body: string;
  authorEmail?: string;
  authorName?: string;
  createdAt: string; // ISO
  readBy?: Record<string, string>; // 이메일 → 확인한 때 (ISO)
  audience?: Audience; // 볼 사람 (없으면 전체)
  files?: { name: string; url: string; path?: string }[]; // 사진 · 파일
  link?: string; // 연결한 기능 · 페이지 (lib/features 의 key) — 관리자만 고름 · 보는 사람마다 자기 화면 위치로
  due?: string; // 이 날(YYYY-MM-DD)까지 꼭 확인 — 주간 할일 마감 · 지나면 빨갛게 (없으면 기한 없음)
}

const LS = 'gd:notices';
const readLocal = (): Notice[] => {
  try {
    return JSON.parse(localStorage.getItem(LS) ?? '[]') as Notice[];
  } catch {
    return [];
  }
};
const writeLocal = (l: Notice[]) => {
  localStorage.setItem(LS, JSON.stringify(l));
  window.dispatchEvent(new Event('gd-notices'));
};

/** 공지 전부 (새 것부터) */
export function useNotices(): Notice[] | null {
  const [list, setList] = useState<Notice[] | null>(null);
  useEffect(() => {
    if (DATA_MODE === 'local') {
      const load = () => setList(readLocal());
      load();
      window.addEventListener('gd-notices', load);
      return () => window.removeEventListener('gd-notices', load);
    }
    return onSnapshot(
      collection(db, 'notices'),
      (snap) => setList(snap.docs.map((d) => ({ ...(d.data() as Omit<Notice, 'id'>), id: d.id }))),
      () => setList([]),
    );
  }, []);
  return list ? [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : null;
}

/** 나에게 보이는 공지만 (볼 사람 설정) */
export const visibleNotices = (list: Notice[] | null, me: { email?: string; role?: string | null; team?: string }) =>
  list ? list.filter((n) => canSee(n.audience, { ...me, author: n.authorEmail })) : null;

/** 이 사람이 확인했나 (쓴 사람은 처음부터 확인한 걸로) */
export const isRead = (n: Notice, email?: string) => {
  const e = (email ?? '').toLowerCase() || 'local';
  return !!n.readBy?.[e] || (!!n.authorEmail && n.authorEmail.toLowerCase() === e);
};

export async function saveNotice(n: Notice) {
  const clean = JSON.parse(JSON.stringify(n)) as Notice;
  if (DATA_MODE === 'local') return writeLocal([...readLocal().filter((x) => x.id !== n.id), clean]);
  const { id, ...rest } = clean;
  await setDoc(doc(db, 'notices', id), rest);
}

/** '확인했어요': 내 칸만 (readBy.내이메일) */
export async function markNoticeRead(n: Notice, email?: string) {
  const e = (email ?? '').toLowerCase() || 'local';
  const at = new Date().toISOString();
  if (DATA_MODE === 'local') return writeLocal(readLocal().map((x) => (x.id === n.id ? { ...x, readBy: { ...(x.readBy ?? {}), [e]: at } } : x)));
  // 이메일에 점(.)이 있어서 FieldPath 로 (readBy 안의 그 이메일 칸 하나만)
  await updateDoc(doc(db, 'notices', n.id), new FieldPath('readBy', e), at);
}

export async function deleteNotice(id: string) {
  if (DATA_MODE === 'local') return writeLocal(readLocal().filter((x) => x.id !== id));
  await deleteDoc(doc(db, 'notices', id));
}

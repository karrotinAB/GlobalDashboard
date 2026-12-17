// 광장 › 마을 게시판 › 🗳 투표 · 📝 설문 (누구나 만듦)
//   polls/{id} = { kind: 'vote' | 'survey', title, desc, questions, audience(볼 사람), voters(참여할 사람), endsAt, anonymous, files(사진), links,
//                  responses: { 이메일: { at, answers: { 질문id: [보기id…] | '주관식 답' } } } }
//   익명: 화면에 누가 골랐는지 안 보여줌 (한 사람 한 번만 하려고 이메일로 저장은 함)
import { nameMeta } from './fileMeta';
import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, FieldPath, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { db, storage } from '../firebase';
import { DATA_MODE } from '../data/store';
import { canSee, type Audience } from './audience';
import type { RequestFile } from '../types';

export type QType = 'single' | 'multi' | 'text'; // 객관식 하나 · 객관식 여러 개 · 주관식
export interface PollOption {
  id: string;
  text: string;
  by?: string; // 다른 사람이 더한 보기면 그 사람 이메일
}
export interface PollQuestion {
  id: string;
  text: string;
  type: QType;
  options: PollOption[];
  allowAdd?: boolean; // 참여하는 사람도 보기를 더할 수 있음
}
export interface PollResponse {
  at: string;
  answers: Record<string, string[] | string>;
}
export interface Poll {
  id: string;
  kind: 'vote' | 'survey';
  title: string;
  desc?: string;
  questions: PollQuestion[];
  audience?: Audience; // 볼 사람 (없으면 전체)
  voters?: Audience; // 참여할 사람 (없으면 볼 사람과 같음)
  endsAt?: string; // 마감 (ISO) — 없으면 계속
  closed?: boolean; // 만든 사람이 일찍 마감
  anonymous?: boolean;
  files?: RequestFile[]; // 사진
  links?: string[];
  authorEmail?: string;
  authorName?: string;
  createdAt: string;
  responses?: Record<string, PollResponse>;
}

const LS = 'gd:polls';
const readLocal = (): Poll[] => {
  try {
    return JSON.parse(localStorage.getItem(LS) ?? '[]') as Poll[];
  } catch {
    return [];
  }
};
const writeLocal = (l: Poll[]) => {
  localStorage.setItem(LS, JSON.stringify(l));
  window.dispatchEvent(new Event('gd-polls'));
};

export function usePolls(): Poll[] | null {
  const [list, setList] = useState<Poll[] | null>(null);
  useEffect(() => {
    if (DATA_MODE === 'local') {
      const load = () => setList(readLocal());
      load();
      window.addEventListener('gd-polls', load);
      return () => window.removeEventListener('gd-polls', load);
    }
    return onSnapshot(
      collection(db, 'polls'),
      (snap) => setList(snap.docs.map((d) => ({ ...(d.data() as Omit<Poll, 'id'>), id: d.id }))),
      () => setList([]),
    );
  }, []);
  return list ? [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : null;
}

type Me = { email?: string; role?: string | null; team?: string };
export const meKey = (email?: string) => (email ?? '').toLowerCase() || 'local';
export const canSeePoll = (p: Poll, me: Me) => canSee(p.audience, { ...me, author: p.authorEmail });
export const canVote = (p: Poll, me: Me) => canSee(p.voters ?? p.audience, { ...me, author: p.authorEmail });
export const isOpen = (p: Poll) => !p.closed && (!p.endsAt || p.endsAt > new Date().toISOString());
export const myResponse = (p: Poll, email?: string) => p.responses?.[meKey(email)];

export async function savePoll(p: Poll) {
  const clean = JSON.parse(JSON.stringify(p)) as Poll;
  if (DATA_MODE === 'local') return writeLocal([...readLocal().filter((x) => x.id !== p.id), clean]);
  const { id, ...rest } = clean;
  await setDoc(doc(db, 'polls', id), rest);
}
/** 내 답 (이메일 칸 하나만) */
export async function answerPoll(p: Poll, email: string | undefined, answers: Record<string, string[] | string>) {
  const r: PollResponse = { at: new Date().toISOString(), answers };
  const k = meKey(email);
  if (DATA_MODE === 'local') return writeLocal(readLocal().map((x) => (x.id === p.id ? { ...x, responses: { ...(x.responses ?? {}), [k]: r } } : x)));
  await updateDoc(doc(db, 'polls', p.id), new FieldPath('responses', k), JSON.parse(JSON.stringify(r)));
}
/** 참여하는 사람이 보기 더하기 */
export async function addOption(p: Poll, qid: string, text: string, email?: string) {
  const questions = p.questions.map((q) => (q.id === qid ? { ...q, options: [...q.options, { id: Math.random().toString(36).slice(2, 10), text: text.trim(), by: meKey(email) }] } : q));
  if (DATA_MODE === 'local') return writeLocal(readLocal().map((x) => (x.id === p.id ? { ...x, questions } : x)));
  await updateDoc(doc(db, 'polls', p.id), { questions: JSON.parse(JSON.stringify(questions)) });
}
export async function closePoll(p: Poll) {
  if (DATA_MODE === 'local') return writeLocal(readLocal().map((x) => (x.id === p.id ? { ...x, closed: true } : x)));
  await updateDoc(doc(db, 'polls', p.id), { closed: true });
}
export async function deletePoll(id: string) {
  if (DATA_MODE === 'local') return writeLocal(readLocal().filter((x) => x.id !== id));
  await deleteDoc(doc(db, 'polls', id));
}
/** 사진 올리기 (polls/{id}/…) */
export const uploadPollFile = (pollId: string, file: File) => uploadBoardFile('polls', pollId, file);
/** 광장 게시판 사진 · 파일 올리기 ({folder}/{id}/…) — 로컬 모드는 1.5MB 까지 브라우저에 */
export async function uploadBoardFile(folder: 'polls' | 'notices', pollId: string, file: File): Promise<RequestFile> {
  if (DATA_MODE === 'local') {
    if (file.size > 1.5 * 1024 * 1024) throw new Error('로컬 모드에서는 1.5MB 이하만 넣을 수 있어요');
    const url = await new Promise<string>((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.onerror = () => rej(fr.error);
      fr.readAsDataURL(file);
    });
    return { name: file.name, url };
  }
  const name = file.name || `사진-${Date.now()}.png`;
  const path = `${folder}/${pollId}/${Date.now()}-${name.replace(/[^\w.\-가-힣]/g, '_')}`;
  const r = storageRef(storage, path);
  await uploadBytes(r, file, nameMeta(name));
  return { name, url: await getDownloadURL(r), path };
}

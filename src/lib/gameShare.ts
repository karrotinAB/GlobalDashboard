// 🎮 게임 결과 공유: gameShares/{id} = { game, topic, data, audience, authorEmail, authorName, createdAt }
//   받은 사람은 '#/plaza?game=id' 로 열면 공유한 사람이 본 결과를 그대로 다시 봄 (같은 사다리 · 같은 당첨)
import { useEffect, useState } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';
import type { Audience } from './audience';

export interface WheelData {
  items: string[];
  pick: number;
}
export interface LadderData {
  names: string[];
  results: string[];
  rungs: string[]; // 줄마다 '0101…' (Firestore 는 배열 안 배열을 못 넣음)
  chars: string[]; // 사람마다 캐릭터 id
}
export interface DrawData {
  names: string[];
  winners: string[];
}
export type GameShare = { id: string; topic: string; audience?: Audience; authorEmail?: string; authorName?: string; createdAt: string } & (
  | { game: 'wheel'; data: WheelData }
  | { game: 'ladder'; data: LadderData }
  | { game: 'draw'; data: DrawData }
);

const LS = 'gd:gameShares';
const readLocal = (): GameShare[] => {
  try {
    return JSON.parse(localStorage.getItem(LS) ?? '[]') as GameShare[];
  } catch {
    return [];
  }
};

export async function saveGameShare(s: GameShare) {
  const clean = JSON.parse(JSON.stringify(s)) as GameShare;
  if (DATA_MODE === 'local') return localStorage.setItem(LS, JSON.stringify([...readLocal().filter((x) => x.id !== s.id), clean]));
  const { id, ...rest } = clean;
  await setDoc(doc(db, 'gameShares', id), rest);
}

/** 공유된 결과 하나 (한 번만 읽음) · undefined = 읽는 중 · null = 없음 */
export function useGameShare(id: string | null | undefined): GameShare | null | undefined {
  const [s, setS] = useState<GameShare | null | undefined>(id ? undefined : null);
  useEffect(() => {
    if (!id) return setS(null);
    if (DATA_MODE === 'local') return setS(readLocal().find((x) => x.id === id) ?? null);
    let live = true;
    getDoc(doc(db, 'gameShares', id))
      .then((d) => live && setS(d.exists() ? ({ ...(d.data() as Omit<GameShare, 'id'>), id: d.id } as GameShare) : null))
      .catch(() => live && setS(null));
    return () => {
      live = false;
    };
  }, [id]);
  return s;
}

export const shareLink = (id: string) => `${window.location.origin}${window.location.pathname}#/plaza?game=${id}`;

// 🎨 텔레스트레이션 (광장 게시판 › 게임): 오늘의 단어를 그림 → 다음 사람은 그림만 보고 그림 → … → 마지막 사람이 단어 맞히기
//   teleGames/{id}          = { creator, creatorName, chain: [이메일…] (0 = 만든 사람 · 끝 = 맞히는 사람), names, turn (지금 할 사람 번호), status: 'play' | 'done', guess?, date, createdAt, updatedAt }
//   teleGames/{id}/steps/{n} = { n, by, img? (그림) | guess? (마지막 답) , at }
//   teleGames/{id}/secret/word = { word }   ← 만든 사람만 · 끝나면 모두 (진행 중에 단어가 새지 않게)
//   보안 규칙: 내 차례일 때 바로 앞 그림만 볼 수 있음 · 끝나면 모두 다 보임
import { useEffect, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, onSnapshot, query, where, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';

export interface TeleGame {
  id: string;
  creator: string;
  creatorName?: string;
  chain: string[];
  names: string[];
  turn: number;
  status: 'play' | 'done';
  guess?: string;
  date: string;
  createdAt: string;
  updatedAt?: string;
}
export interface TeleStep {
  n: number;
  by: string;
  img?: string;
  guess?: string;
  at: string;
}

// 그리기 쉬운 단어 (매일 사람마다 하나씩)
export const TELE_WORDS = [
  '사과', '바나나', '수박', '포도', '딸기', '파인애플', '당근', '옥수수', '버섯', '고구마',
  '김밥', '라면', '피자', '햄버거', '케이크', '아이스크림', '떡볶이', '치킨', '도넛', '팝콘',
  '고양이', '강아지', '토끼', '판다', '기린', '코끼리', '펭귄', '문어', '해파리', '거북이',
  '달팽이', '공룡', '부엉이', '고래', '상어', '나비', '꿀벌', '개구리', '사자', '돼지',
  '자동차', '자전거', '비행기', '기차', '배', '로켓', '트럭', '헬리콥터', '잠수함', '버스',
  '우산', '안경', '모자', '신발', '가방', '시계', '열쇠', '가위', '연필', '책',
  '컴퓨터', '전화기', '텔레비전', '냉장고', '선풍기', '전구', '카메라', '헤드폰', '마이크', '리모컨',
  '집', '성', '등대', '텐트', '다리', '분수', '놀이터', '엘리베이터', '계단', '창문',
  '해', '달', '별', '구름', '무지개', '번개', '눈사람', '화산', '섬', '폭포',
  '나무', '꽃', '선인장', '해바라기', '단풍잎', '산', '바다', '사막', '정글', '동굴',
  '축구', '야구', '농구', '수영', '스키', '볼링', '낚시', '캠핑', '등산', '요가',
  '산타', '크리스마스트리', '선물', '풍선', '생일', '불꽃놀이', '유령', '해적', '마법사', '로봇',
  '왕관', '반지', '다이아몬드', '보물상자', '지도', '나침반', '망원경', '현미경', '자석', '저울',
  '택배상자', '컨테이너', '지게차', '여권', '공항', '도장', '계산기', '복사기', '명함', '달력',
  // 어려운 단어 (그리기 어려운 것 · 가끔 나와요)
  '월요병', '야근', '데자뷔', '번아웃', '시간여행', '블랙홀', '중력', '메아리', '그림자', '와이파이',
  '딸꾹질', '재채기', '멀미', '알레르기', '첫사랑', '질투', '거짓말', '소문', '향수병', '꿈',
  '환율', '관세', '인플레이션', '눈치', '사춘기', '자유', '추억', '미세먼지', '택배 지연', '마감 임박',
];

const seoulDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(d);
export const todayKey = () => seoulDate();
/** 오늘 내 단어: 날짜 + 이메일로 정해짐 (매일 바뀜 · 다시 열어도 같음) */
export function wordOf(email: string, date = todayKey()) {
  let h = 2166136261;
  for (const ch of `${date}|${email.toLowerCase()}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return TELE_WORDS[Math.abs(h) % TELE_WORDS.length];
}
/** 맞혔나: 띄어쓰기 · 대소문자 무시 */
export const sameWord = (a?: string, b?: string) => !!a && !!b && a.replace(/\s/g, '').toLowerCase() === b.replace(/\s/g, '').toLowerCase();

/** 게임 목록: 내가 낀 게임만 (최근 60개 · 실시간) — 끼지 않은 게임은 진행 중이든 끝났든 안 보임 */
export function useTeleGames(me: string | undefined): TeleGame[] | null {
  const [list, setList] = useState<TeleGame[] | null>(null);
  useEffect(() => {
    if (DATA_MODE === 'local' || !me) {
      setList([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'teleGames'), where('chain', 'array-contains', me), limit(60)),
      (snap) => setList(snap.docs.map((d) => ({ ...(d.data() as TeleGame), id: d.id })).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))),
      () => setList([]),
    );
  }, [me]);
  return list;
}
/** 🔔 알림용: 내가 낀 진행 중 게임 (초대 · 내 차례) — 내가 낀 게임만 읽어서 가볍게 */
export function useMyTeleTurns(me: string | undefined, on: boolean): TeleGame[] {
  const [list, setList] = useState<TeleGame[]>([]);
  useEffect(() => {
    if (DATA_MODE === 'local' || !on || !me) {
      setList([]);
      return;
    }
    return onSnapshot(
      query(collection(db, 'teleGames'), where('chain', 'array-contains', me), limit(40)),
      (snap) => setList(snap.docs.map((d) => ({ ...(d.data() as TeleGame), id: d.id })).filter((g) => g.status === 'play')),
      () => setList([]),
    );
  }, [me, on]);
  return list;
}
export const myTurn = (g: TeleGame, me: string) => g.status === 'play' && g.chain[g.turn] === me;
export const isLastTurn = (g: TeleGame) => g.turn === g.chain.length - 1;

/** 새 게임: 만든 사람의 첫 그림과 같이 한 번에 */
export async function startTele(me: string, myName: string, chain: string[], names: string[], word: string, img: string) {
  const ref = doc(collection(db, 'teleGames'));
  const now = new Date().toISOString();
  const b = writeBatch(db);
  b.set(ref, { creator: me, creatorName: myName, chain, names, turn: 1, status: 'play', date: todayKey(), createdAt: now, updatedAt: now });
  b.set(doc(db, 'teleGames', ref.id, 'steps', '0'), { n: 0, by: me, img, at: now });
  b.set(doc(db, 'teleGames', ref.id, 'secret', 'word'), { word });
  await b.commit();
  return ref.id;
}
/** 내 차례: 그림 (중간 사람) 또는 답 (마지막 사람) */
export async function playTele(g: TeleGame, me: string, v: { img?: string; guess?: string }) {
  const now = new Date().toISOString();
  const b = writeBatch(db);
  b.set(doc(db, 'teleGames', g.id, 'steps', String(g.turn)), { n: g.turn, by: me, ...(v.img ? { img: v.img } : { guess: v.guess ?? '' }), at: now });
  const last = isLastTurn(g);
  b.update(doc(db, 'teleGames', g.id), { turn: g.turn + 1, updatedAt: now, ...(last ? { status: 'done', guess: v.guess ?? '', doneAt: now } : {}) });
  await b.commit();
}
/** 내 차례에 볼 앞 사람 그림 */
export async function prevStep(g: TeleGame): Promise<TeleStep | null> {
  const s = await getDoc(doc(db, 'teleGames', g.id, 'steps', String(g.turn - 1)));
  return s.exists() ? (s.data() as TeleStep) : null;
}
/** 끝난 게임: 모든 그림 · 답 · 단어 */
/** 끝난 게임의 처음 단어만 (목록에 보여주기 · 한 번 읽으면 기억) */
const wordCache = new Map<string, Promise<string>>();
export function doneWord(id: string): Promise<string> {
  if (!wordCache.has(id))
    wordCache.set(
      id,
      getDoc(doc(db, 'teleGames', id, 'secret', 'word')).then(
        (w) => (w.data()?.word as string) ?? '',
        () => '',
      ),
    );
  return wordCache.get(id)!;
}
export async function fullGame(g: TeleGame): Promise<{ steps: TeleStep[]; word: string }> {
  const [ss, w] = await Promise.all([getDocs(collection(db, 'teleGames', g.id, 'steps')), getDoc(doc(db, 'teleGames', g.id, 'secret', 'word'))]);
  return { steps: ss.docs.map((d) => d.data() as TeleStep).sort((a, b) => a.n - b.n), word: (w.data()?.word as string) ?? '' };
}
/** 만든 사람 · 관리자: 게임 지우기 */
export async function deleteTele(g: TeleGame) {
  const b = writeBatch(db);
  for (let n = 0; n < Math.min(g.turn, g.chain.length); n++) b.delete(doc(db, 'teleGames', g.id, 'steps', String(n)));
  b.delete(doc(db, 'teleGames', g.id, 'secret', 'word'));
  b.delete(doc(db, 'teleGames', g.id));
  await b.commit();
}

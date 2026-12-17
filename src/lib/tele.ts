// 🎨 텔레스트레이션 (광장 게시판 › 게임): 오늘의 단어를 그림 → 다음 사람은 그림만 보고 그림 → … → 마지막 사람이 단어 맞히기
//   teleGames/{id}          = { creator, creatorName, chain: [이메일…] (0 = 만든 사람 · 끝 = 맞히는 사람), names, turn (지금 할 사람 번호), status: 'play' | 'done', guess?, date, createdAt, updatedAt }
//   teleGames/{id}/steps/{n} = { n, by, img? (그림) | guess? (마지막 답) , at }
//   teleGames/{id}/secret/word = { word }   ← 만든 사람만 · 끝나면 모두 (진행 중에 단어가 새지 않게)
//   보안 규칙: 내 차례일 때 바로 앞 그림만 볼 수 있음 · 끝나면 모두 다 보임
import { useEffect, useState } from 'react';
import { arrayRemove, arrayUnion, collection, doc, getDoc, getDocs, limit, onSnapshot, query, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';

/** ⭐ 끝난 게임 즐겨찾기 켜기/끄기 (나만의 표시) */
export async function toggleTeleStar(g: TeleGame, me: string) {
  if (DATA_MODE === 'local') return;
  const on = g.stars?.includes(me);
  await updateDoc(doc(db, 'teleGames', g.id), { stars: on ? arrayRemove(me) : arrayUnion(me) });
}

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
  doneAt?: string;
  stars?: string[]; // ⭐ 즐겨찾기한 사람 이메일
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
  '사과', '바나나', '수박', '포도', '딸기', '파인애플', '당근', '옥수수', '버섯', '고구마', '김밥', '라면',
  '피자', '햄버거', '케이크', '아이스크림', '떡볶이', '치킨', '도넛', '팝콘', '고양이', '강아지', '토끼', '판다',
  '기린', '코끼리', '펭귄', '문어', '해파리', '거북이', '달팽이', '공룡', '부엉이', '고래', '상어', '나비',
  '꿀벌', '개구리', '사자', '돼지', '자동차', '자전거', '비행기', '기차', '배', '로켓', '트럭', '헬리콥터',
  '잠수함', '버스', '우산', '안경', '모자', '신발', '가방', '시계', '열쇠', '가위', '연필', '책',
  '컴퓨터', '전화기', '텔레비전', '냉장고', '선풍기', '전구', '카메라', '헤드폰', '마이크', '리모컨', '집', '성',
  '등대', '텐트', '다리', '분수', '놀이터', '엘리베이터', '계단', '창문', '해', '달', '별', '구름',
  '무지개', '번개', '눈사람', '화산', '섬', '폭포', '나무', '꽃', '선인장', '해바라기', '단풍잎', '산',
  '바다', '사막', '정글', '동굴', '축구', '야구', '농구', '수영', '스키', '볼링', '낚시', '캠핑',
  '등산', '요가', '산타', '크리스마스트리', '선물', '풍선', '생일', '불꽃놀이', '유령', '해적', '마법사', '로봇',
  '왕관', '반지', '다이아몬드', '보물상자', '지도', '나침반', '망원경', '현미경', '자석', '저울', '택배상자', '컨테이너',
  '지게차', '여권', '공항', '도장', '계산기', '복사기', '명함', '달력', '월요병', '야근', '데자뷔', '번아웃',
  '시간여행', '블랙홀', '중력', '메아리', '그림자', '와이파이', '딸꾹질', '재채기', '멀미', '알레르기', '첫사랑', '질투',
  '거짓말', '소문', '향수병', '꿈', '환율', '관세', '인플레이션', '눈치', '사춘기', '자유', '추억', '미세먼지',
  '택배 지연', '마감 임박', '코알라', '하마', '캥거루', '다람쥐', '고슴도치', '너구리', '여우', '늑대', '곰', '얼룩말',
  '낙타', '원숭이', '고릴라', '박쥐', '독수리', '앵무새', '공작새', '홍학', '오리', '닭', '병아리', '소',
  '말', '양', '염소', '쥐', '뱀', '악어', '도마뱀', '카멜레온', '오징어', '게', '새우', '조개',
  '불가사리', '해마', '돌고래', '물개', '북극곰', '개미', '거미', '모기', '무당벌레', '잠자리', '반딧불이', '지렁이',
  '애벌레', '사슴', '유니콘', '용', '짜장면', '짬뽕', '비빔밥', '불고기', '삼겹살', '김치', '만두', '순대',
  '어묵', '붕어빵', '호떡', '떡', '송편', '식빵', '크루아상', '마카롱', '쿠키', '젤리', '사탕', '초콜릿',
  '솜사탕', '핫도그', '샌드위치', '스파게티', '스테이크', '초밥', '타코', '감자튀김', '계란후라이', '우유', '커피', '콜라',
  '주스', '버블티', '와인', '맥주', '레몬', '체리', '복숭아', '귤', '키위', '망고', '감', '밤',
  '호박', '오이', '토마토', '양파', '마늘', '브로콜리', '가지', '고추', '감자', '땅콩', '아보카도', '코코넛',
  '옥수수빵', '팬케이크', '냄비', '프라이팬', '주전자', '컵', '숟가락', '젓가락', '포크', '칼', '접시', '도마',
  '전자레인지', '토스터', '믹서기', '세탁기', '청소기', '다리미', '드라이기', '칫솔', '치약', '비누', '수건', '거울',
  '빗', '베개', '이불', '침대', '소파', '의자', '책상', '옷장', '커튼', '화분', '액자', '촛불',
  '성냥', '손전등', '건전지', '플러그', '콘센트', '휴지', '노트북', '키보드', '마우스', '모니터', '프린터', '태블릿',
  '스마트폰', '이어폰', '충전기', 'USB', '공유기', '스피커', '게임기', '조이스틱', '드론', '로봇청소기', 'VR', '큐알코드',
  '바코드', '택시', '경찰차', '소방차', '구급차', '오토바이', '스쿠터', '킥보드', '유모차', '지하철', '케이블카', '열기구',
  '요트', '카누', '뗏목', '우주선', '인공위성', '트랙터', '굴착기', '크레인', '기차역', '학교', '병원', '은행',
  '우체국', '경찰서', '소방서', '편의점', '마트', '카페', '식당', '도서관', '박물관', '미술관', '영화관', '수영장',
  '동물원', '수족관', '놀이공원', '공원', '교회', '피라미드', '에펠탑', '자유의여신상', '만리장성', '남산타워', '한옥', '초가집',
  '이글루', '풍차', '신호등', '횡단보도', '가로등', '우체통', '벤치', '쓰레기통', '소화기', '비상구', '주차장', '터널',
  '고속도로', '눈', '비', '바람', '태풍', '회오리', '안개', '우박', '얼음', '고드름', '이슬', '서리',
  '노을', '일출', '오로라', '은하수', '유성', '혜성', '행성', '지구', '화성', '기타', '피아노', '드럼',
  '바이올린', '트럼펫', '하모니카', '마라카스', '리코더', '탬버린', '실로폰', '음표', '노래방', '콘서트', '발레', '탭댄스',
  '줄넘기', '훌라후프', '그네', '미끄럼틀', '시소', '테니스', '배드민턴', '탁구', '골프', '배구', '권투', '태권도',
  '씨름', '마라톤', '스케이트', '서핑', '스노보드', '양궁', '펜싱', '역도', '체조', '다이빙', '줄다리기', '피구',
  '윷놀이', '의사', '간호사', '경찰', '소방관', '요리사', '화가', '가수', '선생님', '택배기사', '우주비행사', '농부',
  '어부', '광부', '목수', '미용사', '마술사', '광대', '닌자', '해녀', '군인', '산타썰매', '루돌프', '눈송이',
  '장갑', '목도리', '털모자', '부츠', '스웨터', '우비', '장화', '선글라스', '수영복', '비키니', '넥타이', '단추',
  '지퍼', '양말', '운동화', '하이힐', '슬리퍼', '결혼식', '졸업식', '생일파티', '소풍', '운동회', '수학여행', '이사',
  '출근', '퇴근', '회식', '점심시간', '낮잠', '재택근무', '화상회의', '엑셀', '이메일', '결재', '출장', '회의',
  '프레젠테이션', '웃음', '눈물', '하품', '기지개', '박수', '윙크', '하이파이브', '포옹', '악수', '인사', '사랑',
  '행복', '분노', '슬픔', '놀람', '공포', '지루함', '설렘', '부끄러움', '배고픔',
];

const seoulDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(d);
export const todayKey = () => seoulDate();
/** 오늘 내 k번째 단어 (0 = 첫 게임): 날짜 + 이메일로 섞은 순서에서 하나씩 → 하루 안에는 겹치지 않음 · 다시 열어도 같음 */
export function wordOf(email: string, date = todayKey(), k = 0) {
  let h = 2166136261;
  for (const ch of `${date}|${email.toLowerCase()}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
  const idx = TELE_WORDS.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return TELE_WORDS[idx[((k % idx.length) + idx.length) % idx.length]];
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
      query(collection(db, 'teleGames'), where('chain', 'array-contains', me), limit(1000)),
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
      query(collection(db, 'teleGames'), where('chain', 'array-contains', me), limit(1000)),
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
  // 못 읽은 결과('')는 기억하지 않음: 게임이 막 끝난 직후엔 아직 못 읽을 수 있어서 (→ 다음에 다시 읽기)
  const p = wordCache.get(id)!;
  void p.then((w) => !w && wordCache.get(id) === p && wordCache.delete(id));
  return p;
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

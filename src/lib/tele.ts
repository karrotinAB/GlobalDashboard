// 🎨 텔레스트레이션 (광장 게시판 › 게임): 오늘의 단어를 그림 → 다음 사람은 그림만 보고 그림 → … → 마지막 사람이 단어 맞히기
//   teleGames/{id}          = { creator, creatorName, chain: [이메일…] (0 = 만든 사람 · 끝 = 맞히는 사람), names, turn (지금 할 사람 번호), status: 'play' | 'done', guess?, date, createdAt, updatedAt }
//   teleGames/{id}/steps/{n} = { n, by, img? (그림) | guess? (마지막 답) , at }
//   teleGames/{id}/secret/word = { word }   ← 만든 사람만 · 끝나면 모두 (진행 중에 단어가 새지 않게)
//   보안 규칙: 내 차례일 때 바로 앞 그림만 볼 수 있음 · 끝나면 모두 다 보임
import { useEffect, useState } from 'react';
import { arrayRemove, arrayUnion, collection, doc, getDoc, getDocs, limit, onSnapshot, query, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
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
  // ── 더 추가
  '수달', '미어캣', '나무늘보', '알파카', '라마', '치타', '표범', '호랑이', '레서판다', '비버', '스컹크',
  '두더지', '햄스터', '가오리', '복어', '연어', '참치', '랍스터', '해삼', '성게', '갈매기', '까치',
  '참새', '비둘기', '백조', '타조', '딱따구리', '벌새', '전갈', '사마귀', '메뚜기', '귀뚜라미', '나방', '매미',
  '떡국', '냉면', '칼국수', '수제비', '김치찌개', '된장찌개', '갈비', '족발', '보쌈', '닭꼬치', '탕후루', '마라탕',
  '컵라면', '주먹밥', '도시락', '빙수', '팥빙수', '와플', '츄러스', '프레첼', '베이글', '푸딩', '요거트',
  '치즈', '버터', '꿀', '잼', '케첩', '마요네즈', '소시지', '베이컨', '계란', '두부', '콩나물', '시금치',
  '파', '무', '배추', '생강', '양배추', '파프리카', '올리브', '석류', '무화과', '블루베리', '라즈베리', '자몽',
  '멜론', '참외', '자두', '대추', '도토리', '솔방울', '네잎클로버', '장미', '튤립', '벚꽃', '민들레', '연꽃',
  '대나무', '야자수', '소나무', '이끼', '허수아비', '우물', '오두막', '통나무', '모닥불', '해먹', '침낭', '배낭',
  '물병', '보온병', '도시락통', '돗자리', '양산', '부채', '손거울', '립스틱', '매니큐어', '귀걸이', '목걸이', '팔찌',
  '머리띠', '머리핀', '나비넥타이', '멜빵', '앞치마', '잠옷', '가운', '한복', '턱시도', '웨딩드레스', '갑옷', '투구',
  '방패', '활', '화살', '창', '망치', '톱', '드라이버', '못', '사다리', '삽', '곡괭이', '물뿌리개',
  '양동이', '빗자루', '쓰레받기', '걸레', '고무장갑', '빨래집게', '옷걸이', '자물쇠', '초인종', '문고리', '회전목마',
  '롤러코스터', '관람차', '범퍼카', '바이킹', '물총', '연', '팽이', '구슬', '퍼즐', '주사위', '카드', '체스',
  '바둑', '레고', '인형', '곰인형', '장난감 기차', '비눗방울', '모래성', '튜브', '파라솔', '수박 깨기', '눈싸움', '썰매',
  '스키장', '찜질방', '목욕탕', '사우나', '헬스장', '런닝머신', '아령', '산책', '조깅', '명상', '스트레칭',
  '셀카', '사진관', '인스타그램', '유튜브', '틱톡', '라이브방송', '이모티콘', '해시태그', '좋아요', '구독', '알람시계', '모래시계',
  '해시계', '타임캡슐', '편지', '엽서', '우표', '택배', '영수증', '지갑', '신용카드', '동전', '저금통', '금괴',
  '보물지도', '외계인', 'UFO', '좀비', '뱀파이어', '미라', '늑대인간', '요정', '인어', '천사', '악마', '산신령',
  '도깨비', '구미호', '해태', '용왕', '흥부', '거북선', '첨성대', '경복궁', '태극기', '무궁화', '김장',
  '세배', '제기차기', '연날리기', '널뛰기', '강강술래', '부채춤', '탈춤', '사물놀이', '판소리', '한글', '붓', '먹',
];

const seoulDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(d);
export const todayKey = () => seoulDate();
/** 글자 → 고르게 퍼진 숫자 (cyrb53 비슷) */
function hash32(str: string, seed: number) {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 ^ h2) >>> 0;
}
/** 오늘 내 k번째 단어 (0 = 첫 게임): 날짜 + 이메일로 잘 섞은 순서에서 하나씩 → 하루 안에는 겹치지 않음 · 다시 열어도 같음
 *  words: 기본 단어 + 관리자가 더한 단어 (useTeleWords) */
export function wordOf(email: string, date = todayKey(), k = 0, words: string[] = TELE_WORDS) {
  // mulberry32: 날짜 · 사람마다 완전히 다른 순서
  let a = hash32(`${date}|${email.toLowerCase()}`, words.length);
  const rnd = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const idx = words.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return words[idx[((k % idx.length) + idx.length) % idx.length]];
}

/** 📝 관리자가 더한 단어 · 뺀 기본 단어: teleConfig/words = { add: [], hide: [] } */
export type TeleWordConf = { add: string[]; hide: string[] };
const LOCAL_WORDS = 'gd:teleWords';
export function useTeleWords(): { words: string[]; conf: TeleWordConf } {
  const [conf, setConf] = useState<TeleWordConf>({ add: [], hide: [] });
  useEffect(() => {
    if (DATA_MODE === 'local') {
      const load = () => {
        try {
          setConf({ add: [], hide: [], ...JSON.parse(localStorage.getItem(LOCAL_WORDS) || '{}') });
        } catch {
          /* 없으면 기본 */
        }
      };
      load();
      window.addEventListener('storage', load);
      return () => window.removeEventListener('storage', load);
    }
    return onSnapshot(
      doc(db, 'teleConfig', 'words'),
      (d) => setConf({ add: (d.data()?.add as string[]) ?? [], hide: (d.data()?.hide as string[]) ?? [] }),
      () => {},
    );
  }, []);
  const hide = new Set(conf.hide);
  const words = [...new Set([...TELE_WORDS, ...conf.add].map((w) => w.trim()).filter((w) => w && !hide.has(w)))];
  return { words: words.length ? words : TELE_WORDS, conf };
}
export async function saveTeleWords(conf: TeleWordConf) {
  const clean = { add: [...new Set(conf.add.map((w) => w.trim()).filter(Boolean))], hide: [...new Set(conf.hide)] };
  if (DATA_MODE === 'local') {
    localStorage.setItem(LOCAL_WORDS, JSON.stringify(clean));
    window.dispatchEvent(new StorageEvent('storage', { key: LOCAL_WORDS }));
    return;
  }
  await setDoc(doc(db, 'teleConfig', 'words'), clean);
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

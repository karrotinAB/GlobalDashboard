// 🪼 광장 (지금은 관리자만 · 홈 해파리를 누르면 들어옴) — 순수 재미용
//   집: 이사님 · 팀장님 / 1~3조 / 무역사무 한 사람에 한 채
//       출근(근무 중)이면 창문에 불이 켜지고 캐릭터가 보임 · 퇴근 · 출장 · 외근 · 휴가 · 대체시차 중 · 출근 전이면 꺼짐
//       우편함을 누르면 그림 쪽지를 그려서 보냄 (plazaNotes) · 내 집 우편함 = 받은 쪽지
//   관리부 물류센터: 지금 '패킹 중'인 주문마다 박스 하나 (금액이 클수록 큰 박스) — 관리부 패킹 화면과 같은 기준
//       앞의 트럭에 마우스를 올리면 출고 예정 목록
//   게시판: 준비 중 (투표 · 공지는 차차)
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { addDoc, collection, deleteDoc, doc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE, useSpaceData, useStore } from '../data/store';
import { useAccess } from '../components/AuthGate';
import { usePeople } from '../components/AddressBook';
import { attOf } from '../components/DeptRoster';
import { characterSrc, charOf, Modal } from '../components/ui';
import { parseDate } from '../components/DateInput';
import { useProfiles, withProfile } from '../lib/profiles';
import { isRead, useNotices, visibleNotices } from '../lib/notices';
import { NoticeBoard } from '../components/Notices';
import { PollBoard } from '../components/Polls';
import { GameBoard } from '../components/Games';
import { dayDetails, fmtHours, rankKings, useMonthAttendance } from '../lib/attendKing';
import { memKey } from '../lib/mem';
import { useWeather, weatherFxOf } from '../lib/weather';
import { BLINKS, isXmas, PALETTES, type LightBlink, type LightPalette } from '../components/LightsFx';
import { TEAMS, teamLabel } from '../lib/team';
import type { Attendance, Company, Member, Order } from '../types';

const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s: string, n: number) => {
  const d = new Date(`${s}T00:00:00`);
  d.setDate(d.getDate() + n);
  return isoOf(d);
};
const md = (s: string) => `${Number(s.slice(5, 7))}.${Number(s.slice(8, 10))}`;
const won = (n: number) => (n >= 100_000_000 ? `${(n / 100_000_000).toFixed(1)}억` : n >= 10_000 ? `${Math.round(n / 10_000).toLocaleString()}만` : n ? `${n.toLocaleString()}원` : '금액 없음');
const coShort = (c?: Company) => (c?.name ?? '').replace(/\s*\(.*\)\s*$/, '');

/** 서울 해 뜨는 · 지는 시각 (분, 한국 시간) — NOAA 간단식 */
function sunOf(d: Date) {
  const lat = (37.5665 * Math.PI) / 180;
  const lon = 126.978;
  const start = new Date(d.getFullYear(), 0, 0);
  const n = Math.floor((d.getTime() - start.getTime()) / 86400000);
  const g = ((2 * Math.PI) / 365) * (n - 1);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = (Math.acos(Math.cos((90.833 * Math.PI) / 180) / (Math.cos(lat) * Math.cos(decl)) - Math.tan(lat) * Math.tan(decl)) * 180) / Math.PI;
  return { rise: 720 - 4 * (lon + ha) - eq + 540, set: 720 - 4 * (lon - ha) - eq + 540 };
}
/** 어두운 정도 0(낮) ~ 1(밤) · 노을 정도 0 ~ 1 (해 질 녘 · 해 뜰 녘 40분 앞뒤로 서서히) */
function darkOf(nowMin: number, sun: { rise: number; set: number }) {
  const R = 40;
  const ramp = (x: number) => Math.max(0, Math.min(1, x));
  if (nowMin >= sun.rise + R && nowMin <= sun.set - R) return { dark: 0, dusk: 0 };
  if (nowMin > sun.set - R && nowMin < sun.set + R) {
    const t = ramp((nowMin - (sun.set - R)) / (2 * R));
    return { dark: t, dusk: 1 - Math.abs(t - 0.45) * 1.6 };
  }
  if (nowMin > sun.rise - R && nowMin < sun.rise + R) {
    const t = ramp((nowMin - (sun.rise - R)) / (2 * R));
    return { dark: 1 - t, dusk: Math.max(0, 0.6 - Math.abs(t - 0.5) * 1.4) };
  }
  return { dark: 1, dusk: 0 };
}

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
/** 휴가 다음 날 (주말이면 그다음 월요일): '26.11.09~26.11.24' 의 끝날 → 없으면 오늘 */
function backDay(period: string | undefined, todayIso: string) {
  const ds = [...(period ?? '').matchAll(/(\d{2,4})[.\-/](\d{1,2})[.\-/](\d{1,2})/g)];
  const last = ds.at(-1);
  let end = todayIso;
  if (last) {
    const y = last[1].length === 2 ? 2000 + Number(last[1]) : Number(last[1]);
    end = `${y}-${pad(Number(last[2]))}-${pad(Number(last[3]))}`;
    if (end < todayIso) end = todayIso;
  }
  let d = addDays(end, 1);
  while ([0, 6].includes(new Date(`${d}T00:00:00`).getDay())) d = addDays(d, 1);
  const x = new Date(`${d}T00:00:00`);
  return `${x.getMonth() + 1}월 ${x.getDate()}일(${WEEK[x.getDay()]})`;
}
const hm = (min: number) => `${Math.floor(min / 60)}:${pad(Math.round(min % 60))}`;
const hourText = (min: number) => `${Math.floor(min / 60)}시${min % 60 ? ` ${min % 60}분` : ''}`;

/** 지금 불이 켜져 있나 + 꺼져 있으면 왜 + 빈집을 누르면 뜨는 말 */
function lightOf(r: Attendance | undefined, nowMin: number, todayIso = ''): { on: boolean; sign: string; icon: string; msg?: string; memo?: boolean } {
  if (!r) return { on: false, sign: '', icon: '' };
  const txt = `${r.status} ${r.period ?? ''}`;
  if (r.status.includes('퇴근')) return { on: false, sign: '퇴근', icon: '🌙', msg: '오늘 영업 끝났습니다 🌙' };
  if (/출장/.test(txt)) return { on: false, sign: '출장', icon: '✈️', msg: '집에만 없을 뿐.. 여전히 일하는 중 💼' };
  if (/훈련/.test(txt)) return { on: false, sign: '훈련', icon: '🪖', msg: `나라 지키러 갔습니다 🪖 ${backDay(r.period, todayIso)} 돌아옴` };
  // 대체시차 · 반차 · 외출: 그 시간 안이면 꺼짐
  const tm = r.period?.match(/(\d{1,2}):(\d{2})\s*[~\-–]\s*(\d{1,2}):(\d{2})/);
  // 외근: 시간이 있으면 그 시간 안에만 꺼짐 · 시간이 없으면 하루 종일 외근으로
  if (/외근/.test(txt)) {
    if (tm) {
      const a = Number(tm[1]) * 60 + Number(tm[2]);
      const b = Number(tm[3]) * 60 + Number(tm[4]);
      if (nowMin >= a && nowMin < b) return { on: false, sign: '외근', icon: '🚗', msg: `잠시 나갔다 오겠습니다 ${hourText(b)}에 봐요 🚗` };
    } else return { on: false, sign: '외근', icon: '🚗', msg: '잠시 나갔다 오겠습니다 🚗' };
  }
  if (tm && /시차|반차|외출/.test(txt)) {
    const a = Number(tm[1]) * 60 + Number(tm[2]);
    const b = Number(tm[3]) * 60 + Number(tm[4]);
    if (nowMin >= a && nowMin < b) return { on: false, sign: /시차/.test(txt) ? '대체시차' : /반차/.test(txt) ? '반차' : '외출', icon: '⏱', msg: `곧 갑니다! ${hourText(b)}에 봐요 🏃` };
  }
  if (r.status === '근무') {
    // mem 은 정해진 시각에만 받아 와서 '퇴근' 이 늦게 들어옴 → 퇴근 예정 시각이 지났으면 퇴근으로
    const [eh, em] = (r.end ?? '').split(':').map(Number);
    if (r.end && Number.isFinite(eh) && nowMin >= eh * 60 + (em || 0)) return { on: false, sign: '퇴근', icon: '🌙', msg: '오늘 영업 끝났습니다 🌙' };
    return { on: true, sign: '', icon: '' };
  }
  if (r.status === '근무전') {
    // 아침 시차로 늦게 오는 날: 시차가 끝나는 시각 (출근 예정) 이 되면 도착한 걸로 — mem 은 정해진 시각에만 받아 와서 '근무' 가 늦게 들어옴
    //   '대체시차 09:00~11:00' 처럼 시각으로 · '대체시차 [출근 시간 기준] 2시간' 처럼 길이로 적힌 것 둘 다
    let arrive = -1;
    if (tm && /시차|반차|외출/.test(txt) && Number(tm[1]) < 12) arrive = Number(tm[3]) * 60 + Number(tm[4]);
    else if (/시차|반차|외출/.test(txt) && /출근/.test(r.period ?? '') && r.start) {
      const dur = Number(r.period?.match(/(\d+)\s*시간/)?.[1] ?? 0) * 60 + Number(r.period?.match(/(\d+)\s*분/)?.[1] ?? 0);
      const [sh, sm] = r.start.split(':').map(Number);
      if (dur > 0 && Number.isFinite(sh)) arrive = sh * 60 + (sm || 0) + dur;
    }
    if (arrive >= 0) {
      if (nowMin >= arrive) {
        const [eh, em] = (r.end ?? '').split(':').map(Number);
        if (r.end && Number.isFinite(eh) && nowMin >= eh * 60 + (em || 0)) return { on: false, sign: '퇴근', icon: '🌙', msg: '오늘 영업 끝났습니다 🌙' };
        return { on: true, sign: '', icon: '' };
      }
      return { on: false, sign: '곧 출근', icon: '⏱', msg: `곧 갑니다! ${hourText(arrive)}에 봐요 🏃` };
    }
    return { on: false, sign: '출근 전', icon: '💤' };
  }
  if (/연차|휴가|반차|병가|경조/.test(txt)) return { on: false, sign: '휴가', icon: '🌴', msg: `나를 찾지 마시오. ${backDay(r.period, todayIso)}에 돌아올 예정 🌴` };
  return { on: false, sign: r.status, icon: '' };
}

// 집이 놓이는 타원 (들판 기준 %): 가운데 · 반지름
const RX0 = 50;
const RY0 = 50;
const RX = 41;
const RY = 37;
/** 세로로 긴 화면(휴대폰): 원은 위쪽에 (물류센터는 원 밖 맨 아래) */
const geo = (tall: boolean, short = false) => (tall ? { x0: RX0, y0: 45, rx: 35, ry: 32 } : short ? { x0: RX0, y0: 55, rx: RX, ry: 32 } : { x0: RX0, y0: RY0, rx: RX, ry: RY });

/** 고정된 난수 (새로 그려도 덤불 자리가 그대로) */
function rng(seed: number) {
  let t = seed;
  return () => {
    t = (t * 1664525 + 1013904223) % 4294967296;
    return t / 4294967296;
  };
}

/** 바닥: 잔디 · 가운데 흙 광장 · 물류센터 마당 · 덤불 · 꽃 · 돌 조금 (길은 아직 안 그림) */
function Ground({ w, h, tall, short }: { w: number; h: number; tall: boolean; short: boolean }) {
  const g = geo(tall, short);
  const cx = (w * g.x0) / 100;
  const cy = (h * g.y0) / 100;
  const rx = (w * g.rx) / 100;
  const ry = (h * g.ry) / 100;
  const plazaR = Math.min(w, h) * (tall ? 0.12 : 0.155); // 넓은 화면: 동상 · 게시판을 키워서 흙 광장도 같이
  // 꾸미기: 길 · 광장 · 물류센터 · 위 줄을 피해서
  const deco = useMemo(() => {
    const rand = rng(Math.round(w) * 7 + Math.round(h));
    const out: { k: 'bush' | 'flower' | 'rock' | 'tuft'; x: number; y: number; s: number; c: string }[] = [];
    const flowers = ['#ff5d73', '#ffd23f', '#ffffff', '#b57cff', '#ff9f43'];
    for (let n = 0; n < 900 && out.length < 26; n++) {
      const x = rand() * w;
      const y = rand() * h;
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      const rr = Math.hypot(nx, ny);
      if (Math.abs(rr - 1) < 0.16) continue; // 둥근 길 · 집
      if (rr < 0.52) continue; // 가운데 광장 · 갈래길
      if (tall ? y > h * 0.84 : y > h * 0.7 && Math.abs(x - cx) < w * 0.3) continue; // 물류센터
      if (y < 64) continue; // 위 줄 (돌아가기)
      const roll = rand();
      const k = roll < 0.5 ? 'bush' : roll < 0.85 ? 'flower' : 'rock';
      out.push({ k, x, y, s: 0.7 + rand() * 0.7, c: flowers[Math.floor(rand() * flowers.length)] });
    }
    return out.sort((a, b) => a.y - b.y);
  }, [w, h, cx, cy, rx, ry]);
  return (
    <svg className="pz-ground" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <defs>
        <pattern id="pz-grass" width="54" height="54" patternUnits="userSpaceOnUse">
          <path d="M8 20 l3 -7 l2 7 M30 44 l3 -8 l3 8 M44 14 l2 -6 l3 6 M18 50 l2 -5 l2 5" stroke="#3f9a2a" strokeWidth="1.6" fill="none" strokeLinecap="round" />
          <circle cx="24" cy="10" r="1.6" fill="#7fd45a" />
          <circle cx="48" cy="36" r="1.4" fill="#7fd45a" />
        </pattern>
        <pattern id="pz-snow-tex" width="120" height="90" patternUnits="userSpaceOnUse">
          <ellipse cx="30" cy="22" rx="26" ry="7" fill="#ffffff" />
          <ellipse cx="88" cy="64" rx="30" ry="8" fill="#ffffff" />
          <ellipse cx="70" cy="18" rx="10" ry="3" fill="#dce7f3" />
          <ellipse cx="20" cy="70" rx="14" ry="4" fill="#dce7f3" />
        </pattern>
        <radialGradient id="pz-glow" cx="50%" cy="50%" r="65%">
          <stop offset="0" stopColor="#7ccf4f" />
          <stop offset="1" stopColor="#4ea532" />
        </radialGradient>
      </defs>
      <rect width={w} height={h} fill="url(#pz-glow)" />
      <rect width={w} height={h} fill="url(#pz-grass)" opacity="0.35" />
      {/* 가운데 광장 (흙 바닥) */}
      <ellipse cx={cx} cy={cy} rx={plazaR + 4} ry={plazaR * 0.78 + 4} fill="#9b6a3a" />
      <ellipse cx={cx} cy={cy} rx={plazaR} ry={plazaR * 0.78} fill="#dcaa6c" />
      <ellipse cx={cx} cy={cy - plazaR * 0.1} rx={plazaR * 0.72} ry={plazaR * 0.48} fill="#e6bd85" opacity="0.6" />
      {/* 물류센터 마당 */}
      <ellipse cx={cx} cy={h * (tall ? 0.95 : 0.93)} rx={w * (tall ? 0.56 : 0.27)} ry={h * (tall ? 0.07 : 0.11)} fill="#9b6a3a" />
      <ellipse cx={cx} cy={h * (tall ? 0.95 : 0.93)} rx={w * (tall ? 0.56 : 0.27) - 4} ry={h * (tall ? 0.07 : 0.11) - 4} fill="#d6a668" />
      {/* 눈 쌓임 (많이 올 때 · .pz-snowy) */}
      <g className="pz-snow-cover">
        <rect width={w} height={h} fill="#eef4fb" />
        <rect width={w} height={h} fill="url(#pz-snow-tex)" opacity="0.45" />
      </g>
      {/* 덤불 · 꽃 · 돌 · 풀 */}
      {deco.map((d, i) => (
        <g key={i} transform={`translate(${d.x.toFixed(1)},${d.y.toFixed(1)}) scale(${d.s.toFixed(2)})`}>
          {d.k === 'bush' && (
            <>
              <ellipse cx="0" cy="10" rx="20" ry="6" fill="#2f6f1f" opacity="0.35" />
              <circle cx="-9" cy="2" r="10" fill="#3c8f28" stroke="#1f3d14" strokeWidth="1.6" />
              <circle cx="9" cy="2" r="10" fill="#3c8f28" stroke="#1f3d14" strokeWidth="1.6" />
              <circle cx="0" cy="-6" r="11" fill="#4dab33" stroke="#1f3d14" strokeWidth="1.6" />
              <circle cx="-3" cy="-9" r="3" fill="#7fd45a" />
              {i % 3 === 0 && <circle cx="6" cy="-2" r="2.6" fill="#ff4b5c" stroke="#7a1d25" strokeWidth="0.8" />}
              {i % 3 === 0 && <circle cx="-6" cy="3" r="2.6" fill="#ff4b5c" stroke="#7a1d25" strokeWidth="0.8" />}
            </>
          )}
          {d.k === 'flower' && (
            <>
              <path d="M0 8 L0 0" stroke="#2f7a1f" strokeWidth="1.6" />
              {[0, 72, 144, 216, 288].map((a) => (
                <circle key={a} cx={4 * Math.cos((a * Math.PI) / 180)} cy={-2 + 4 * Math.sin((a * Math.PI) / 180)} r="3" fill={d.c} stroke="#3b2626" strokeWidth="0.7" />
              ))}
              <circle cx="0" cy="-2" r="2" fill="#ffcf33" />
            </>
          )}
          {d.k === 'rock' && (
            <>
              <ellipse cx="0" cy="0" rx="11" ry="7" fill="#9aa3a8" stroke="#3b4246" strokeWidth="1.6" />
              <ellipse cx="-3" cy="-2" rx="4" ry="2" fill="#c6cdd1" />
            </>
          )}
          {d.k === 'tuft' && <path d="M-6 4 L-3 -6 L0 3 L3 -8 L5 3 L8 -4 L9 4 Z" fill="#3f9a2a" stroke="#1f3d14" strokeWidth="1.2" strokeLinejoin="round" />}
        </g>
      ))}
      <rect className="pz-tint dusk" width={w} height={h} />
      <rect className="pz-tint night" width={w} height={h} />
    </svg>
  );
}

type Note = { id: string; to: string; toName?: string; from: string; fromName: string; img: string; at: string; read?: boolean };
/** 2026-11-26T08:31… → 11.26 17:31 (내 시간) */
const noteTime = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}.${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function Plaza() {
  const { email: me0 } = useAccess();
  const me = (me0 ?? '').toLowerCase();
  const { data } = useStore();
  const { roles, contacts } = usePeople();
  const t1 = useSpaceData('1', ['members', 'orders', 'companies'], { recent: true });
  const t2 = useSpaceData('2', ['members', 'orders', 'companies'], { recent: true });
  const t3 = useSpaceData('3', ['members', 'orders', 'companies'], { recent: true });
  const spaces = { '1': t1, '2': t2, '3': t3 } as const;

  // 1분마다 다시 (불 켜고 끄기 · 하늘 색)
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const todayIso = isoOf(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  // 하늘: 실제 해 뜨고 지는 시각 따라 서서히 어둡게 · 비 · 눈은 기상청 날씨 그대로 (관리자 미리보기로 바꿔 볼 수 있음)
  const [timePv, setTimePv] = useState<'' | 'day' | 'dusk' | 'night'>('');
  const [wxPv, setWxPv] = useState<'' | 'clear' | 'rain' | 'snow'>('');
  const [pvOpen, setPvOpen] = useState(false);
  const realDark = darkOf(nowMin, sunOf(now));
  const { dark, dusk } = timePv === 'day' ? { dark: 0, dusk: 0 } : timePv === 'dusk' ? { dark: 0.45, dusk: 1 } : timePv === 'night' ? { dark: 1, dusk: 0 } : realDark;
  const sky = dark > 0.6 ? 'night' : dusk > 0.3 ? 'dusk' : 'day';
  const weather = useWeather();
  const realWx = weatherFxOf(weather);
  const wx: { mode: 'rain' | 'snow'; level: 1 | 2 | 3 } | null =
    wxPv === 'clear' ? null : wxPv === 'rain' ? { mode: 'rain', level: 2 } : wxPv === 'snow' ? { mode: 'snow', level: 2 } : realWx && realWx.mode !== 'frost' ? ({ ...realWx, mode: realWx.mode === 'sleet' ? 'snow' : realWx.mode } as { mode: 'rain' | 'snow'; level: 1 | 2 | 3 }) : null;
  const cloudy = !!wx || weather?.sky === 4;
  // 관리부: 평일 8:30 ~ 18:00 에만 창문 불 (미리보기 '밤' 이면 꺼짐)
  const weekday = now.getDay() >= 1 && now.getDay() <= 5;
  const whOn = timePv === 'night' ? false : timePv ? true : weekday && nowMin >= 8 * 60 + 30 && nowMin < 18 * 60;

  const nameOf = (email?: string) => {
    const e = (email ?? '').toLowerCase();
    return contacts[e]?.name || roles?.find((r) => r.email === e)?.name || '';
  };
  const alt = (m: Member) => [nameOf(m.email)];

  // ---------- 쪽지 ----------
  const [inbox, setInbox] = useState<Note[]>([]);
  useEffect(() => {
    if (DATA_MODE === 'local' || !me) return;
    return onSnapshot(
      query(collection(db, 'plazaNotes'), where('to', '==', me)),
      (snap) => setInbox(snap.docs.map((d) => ({ ...(d.data() as Note), id: d.id })).sort((a, b) => b.at.localeCompare(a.at))),
      () => setInbox([]),
    );
  }, [me]);
  const [sent, setSent] = useState<Note[]>([]);
  useEffect(() => {
    if (DATA_MODE === 'local' || !me) return;
    return onSnapshot(
      query(collection(db, 'plazaNotes'), where('from', '==', me)),
      (snap) => setSent(snap.docs.map((d) => ({ ...(d.data() as Note), id: d.id })).sort((a, b) => b.at.localeCompare(a.at))),
      () => setSent([]),
    );
  }, [me]);
  const unread = inbox.filter((n) => !n.read).length;
  // 🎄 크리스마스 기간: 각자 헤더 꼬마전구 설정으로 지붕 꾸미기 (기간 밖엔 미리보기 버튼)
  const { profiles } = useProfiles();
  const [xmasPreview, setXmasPreview] = useState(false);
  const xmasOn = isXmas() || xmasPreview;
  const roofOf = (email?: string): RoofLight | null => {
    if (!xmasOn) return null;
    const l = profiles[(email ?? '').toLowerCase()]?.lights;
    if (l && l.on === false) return null; // 전구를 끈 사람
    const palette = (l?.palette && l.palette in PALETTES ? l.palette : 'warm') as LightPalette;
    const blink = (l?.blink && l.blink in BLINKS ? l.blink : 'twinkle') as LightBlink;
    const strands = ([1, 2, 3].includes(Number(l?.strands)) ? Number(l?.strands) : 2) as 1 | 2 | 3;
    return { palette, blink, strands };
  };
  const [drawTo, setDrawTo] = useState<{ email: string; name: string } | null>(null);
  const [inboxOpen, setInboxOpen] = useState(() => /[?&]inbox=1/.test(window.location.hash));
  // 쪽지 알림을 눌러 들어오면 우편함을 열고 주소는 원래대로
  useEffect(() => {
    if (/[?&]inbox=1/.test(window.location.hash)) history.replaceState(null, '', '#/plaza');
  }, []);
  const myName = nameOf(me) || me.split('@')[0];

  // ---------- 집 ----------
  const leaders = (roles ?? [])
    .filter((r) => r.role === 'director' || r.role === 'lead')
    .sort((a, b) => (a.role === b.role ? 0 : a.role === 'director' ? -1 : 1));
  const houseProps = (m: Member) => ({
    m,
    mine: !!me && (m.email ?? '').toLowerCase() === me,
    unread,
    onMail: () => {
      if ((m.email ?? '').toLowerCase() === me) setInboxOpen(true);
      else if (m.email) setDrawTo({ email: m.email.toLowerCase(), name: m.name });
    },
  });
  // 원형 배치: 조 상관없이 한 바퀴 — 내 집 = 12시 · 물류센터 = 6시 (그 자리는 비워 둠)
  type Spot = { key: string; email: string; leader?: (typeof leaders)[number]; m?: Member };
  const spots: Spot[] = [
    ...leaders.map((r) => ({ key: `L|${r.email}`, email: r.email, leader: r })),
    ...TEAMS.flatMap((t) => [...((spaces[t].data.members as Member[] | undefined) ?? [])].sort((a, b) => a.order - b.order).map((m) => ({ key: `${t}|${m.id}`, email: (m.email ?? '').toLowerCase(), m }))),
    ...[...data.tradeMembers].sort((a, b) => a.order - b.order).map((m) => ({ key: `trade|${m.id}`, email: (m.email ?? '').toLowerCase(), m })),
  ];
  const mineAt = spots.findIndex((x) => !!me && x.email === me);
  const ring = mineAt > 0 ? [spots[mineAt], ...spots.slice(0, mineAt), ...spots.slice(mineAt + 1)] : spots;
  // 칸: 사람 수 + 물류센터 몫 3칸 → 12시부터 시계 방향으로 같은 간격, 6시 쪽 3칸은 건너뜀
  // 들판 크기 (흙길 · 덤불을 픽셀로 그리려고)
  const fieldRef = useRef<HTMLDivElement>(null);
  const [fieldSize, setFieldSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    const set = () => setFieldSize({ w: el.clientWidth, h: el.clientHeight });
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // 세로로 긴 화면(휴대폰)은 양옆 집이 잘리지 않게 원을 조금 좁게
  const tall = !!fieldSize && fieldSize.w / fieldSize.h < 0.8;
  const short = !!fieldSize && !tall && fieldSize.h < 560; // 낮은 화면 (휴대폰 가로): 원을 조금 아래로 · 납작하게
  const g = geo(tall, short);
  // 집 자리 = 타원 둘레를 같은 길이로 나눔 (각도로 나누면 길쭉한 화면에서 위 · 아래 집이 겹침)
  //   12시부터 시계 방향 · 6시 쪽은 물류센터 몫으로 비움 (넓은 화면은 물류센터가 커서 더 넓게)
  const angles = useMemo(() => {
    const n = ring.length;
    const w = fieldSize?.w ?? 1200;
    const h = fieldSize?.h ?? 800;
    const rx = (w * g.rx) / 100;
    const ry = (h * g.ry) / 100;
    const cum: number[] = [0];
    for (let d = 1; d <= 360; d++) {
      const a0 = ((d - 1 - 90) * Math.PI) / 180;
      const a1 = ((d - 90) * Math.PI) / 180;
      cum.push(cum[d - 1] + Math.hypot(rx * (Math.cos(a1) - Math.cos(a0)), ry * (Math.sin(a1) - Math.sin(a0))));
    }
    const P = cum[360];
    const G = tall ? 0 : P * 0.3; // 휴대폰은 물류센터가 원 밖이라 빈칸 없이
    const step = (P - G) / Math.max(1, n);
    return Array.from({ length: n }, (_, k) => {
      let want = k * step;
      if (want > (P - G) / 2 + 0.01) want += G;
      let d = 0;
      while (d < 359 && cum[d + 1] < want) d++;
      const f = cum[d + 1] > cum[d] ? (want - cum[d]) / (cum[d + 1] - cum[d]) : 0;
      return -90 + d + f;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldSize, ring.length, tall, short]);
  const posOf = (deg: number): CSSProperties => {
    const r = (deg * Math.PI) / 180;
    return { left: `${g.x0 + g.rx * Math.cos(r)}%`, top: `${g.y0 + g.ry * Math.sin(r)}%` };
  };

  // ---------- 관리부: 패킹 중인 주문 · 출고 예정 ----------
  const { boxes, ships } = useMemo(() => {
    const companies = new Map<string, Company>();
    for (const t of TEAMS) for (const c of (spaces[t].data.companies as Company[] | undefined) ?? []) if (!companies.has(c.id)) companies.set(c.id, c);
    const all = TEAMS.flatMap((t) => ((spaces[t].data.orders as Order[] | undefined) ?? []).map((o) => ({ ...o, team: t })));
    // 관리부 패킹 화면과 같은 기준: ERP 등록 · 접수일(없으면 주문일자) ~ 패킹완료일(없으면 주문일자 + 14일), 패킹리스트 등록 전
    const boxMap = all
      .filter((o) => o.erp && !o.erpArchive && !o.shipped && !o.packListDone && (o.acceptDate || o.orderDate))
      .filter((o) => {
        const start = (o.acceptDate || o.orderDate)!.slice(0, 10);
        const end = (o.packing && parseDate(o.packing)) || addDays((o.orderDate || start).slice(0, 10), 14);
        return start <= todayIso && (end >= todayIso || o.packListDone === false);
      })
      .map((o) => {
        const c = companies.get(o.companyId ?? '');
        const p = o.packing ? parseDate(o.packing) : null;
        const until = p || addDays((o.orderDate || o.acceptDate || todayIso).slice(0, 10), 14);
        return { id: o.bundle ? `${o.team}|b:${o.bundle.id}` : `${o.team}|${o.id}`, name: o.bundle ? `📦 ${o.bundle.name || '묶음'}` : o.name, co: coShort(c), color: c?.color ?? '#b5652b', krw: o.amountKRW ?? 0, team: o.team, until, guess: !p, n: 1 };
      })
      // 묶은 주문은 상자 하나로 (금액 합 · 패킹완료일은 가장 늦은 날)
      .reduce((m, b) => {
        const cur = m.get(b.id);
        if (!cur) m.set(b.id, b);
        else m.set(b.id, { ...cur, krw: cur.krw + b.krw, n: cur.n + 1, until: b.until > cur.until ? b.until : cur.until, guess: cur.guess || b.guess });
        return m;
      }, new Map<string, { id: string; name: string; co: string; color: string; krw: number; team: string; until: string; guess: boolean; n: number }>());
    const boxes = [...boxMap.values()].sort((a, b) => b.krw - a.krw);
    // 출고 예정: 출고일(묶음이면 묶음 출고일)이 오늘 이후 · 아직 출고 안 됨 — 묶음은 하나로
    const byKey = new Map<string, { date: string; co: string; name: string; n: number; krw: number }>();
    for (const o of all) {
      if (o.shipped) continue;
      const s = (o.bundle?.shipDate || o.shipDate || '').slice(0, 10);
      if (!s || s < todayIso) continue;
      const k = o.bundle ? `b|${o.team}|${o.bundle.id}` : `o|${o.team}|${o.id}`;
      const cur = byKey.get(k);
      if (cur) {
        cur.n++;
        cur.krw += o.amountKRW ?? 0;
      } else byKey.set(k, { date: s, co: coShort(companies.get(o.companyId ?? '')), name: o.bundle?.name || o.name, n: 1, krw: o.amountKRW ?? 0 });
    }
    const ships = [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date));
    return { boxes, ships };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t1.data.orders, t2.data.orders, t3.data.orders, t1.data.companies, t2.data.companies, t3.data.companies, todayIso]);
  const maxKrw = Math.max(1, ...boxes.map((b) => b.krw));
  // 박스 크기: 화면이 작으면 같이 작게 (낮고 넓은 화면에서 위로 높이 쌓여 동상 · 게시판을 덮지 않게)
  const boxK = (() => {
    if (!fieldSize) return 1;
    if (fieldSize.w / fieldSize.h < 0.8) return 0.42; // 세로 휴대폰
    const k = Math.min(fieldSize.w / 1440, fieldSize.h / 900);
    return Math.max(0.35, Math.min(1, k)).toFixed(3);
  })();
  const boxSize = (krw: number) => Math.round(34 + 52 * Math.sqrt(krw / maxKrw));
  const [truckOpen, setTruckOpen] = useState(false);
  const [pickBox, setPickBox] = useState<(typeof boxes)[number] | null>(null);
  // 상자 오른쪽 클릭 → 🖐 손(던지기) · 🔥 불씨 · 🔨 망치 (이 화면에서만 · 나갔다 오면 상자 다시 정돈)
  const [tool, setTool] = useState<BoxTool>('hand');
  const [toolMenu, setToolMenu] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (setTool('hand'), setToolMenu(null));
    const onMove = (e: PointerEvent) => ((PTR.x = e.clientX), (PTR.y = e.clientY));
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointermove', onMove);
    return () => (window.removeEventListener('keydown', onKey), window.removeEventListener('pointermove', onMove));
  }, []);
  // 가운데 게시판 → 공지사항 · 투표 · 게임 (주간 할일 · 알림에서 '#/plaza?board=notice&id=…' 로 바로 열림)
  const [boardOpen, setBoardOpen] = useState(() => /[?&](board|game|tele)=/.test(window.location.hash));
  const readGo = () => {
    const q = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
    if (q.get('tele')) return { tab: 'game' as const, id: null, tele: q.get('tele') }; // 🔔 텔레스트레이션 내 차례
    if (q.get('game')) return { tab: 'game' as const, id: q.get('game') }; // 공유받은 게임 결과
    const b = q.get('board');
    return b === 'notice' || b === 'vote' || b === 'game' ? { tab: b as 'notice' | 'vote' | 'game', id: q.get('id') } : null;
  };
  const [boardGo, setBoardGo] = useState(readGo);
  const [boardKey, setBoardKey] = useState(0);
  useEffect(() => {
    if (/[?&](board|game|tele)=/.test(window.location.hash)) history.replaceState(null, '', '#/plaza');
    // 광장에 있는 채로 공지의 '바로 가기' 등으로 '#/plaza?board=…' 가 오면 그 탭으로 다시 열기
    const on = () => {
      const g = readGo();
      if (!g) return;
      setBoardGo(g);
      setBoardKey((k) => k + 1);
      setBoardOpen(true);
      history.replaceState(null, '', '#/plaza');
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const acc = useAccess();
  // 🎛 미리보기(시간 · 날씨 · 크리스마스)는 관리자만
  const plazaAdmin = ((acc.realRole ?? acc.role) === 'admin' || acc.role === null) && !acc.auditor;
  const notices = visibleNotices(useNotices(), { email: acc.email, role: acc.role, team: acc.team });
  const unreadNotices = (notices ?? []).filter((n) => !isRead(n, acc.email)).length;
  const [statueOpen, setStatueOpen] = useState(false); // 동상 → 개근상
  // 🖤 흑백 모드: 광장 화면 전체를 흑백으로 (이 브라우저에 기억)
  const [mono, setMono] = useState(() => {
    try {
      return localStorage.getItem('gd:pzMono') === '1';
    } catch {
      return false;
    }
  });
  const toggleMono = () =>
    setMono((v) => {
      try {
        localStorage.setItem('gd:pzMono', v ? '0' : '1');
      } catch {
        /* 저장 안 돼도 화면만 바뀜 */
      }
      return !v;
    });

  // 광장은 화면 전체 (위 메뉴 · 탭 없이) — 스크롤 막기
  useEffect(() => {
    document.documentElement.classList.add('pz-open');
    return () => document.documentElement.classList.remove('pz-open');
  }, []);
  // 흑백: 화면 전체(팝업 · 게시판 포함)에 — 광장을 나가면 풀림
  useEffect(() => {
    document.documentElement.classList.toggle('pz-mono-on', mono);
    return () => document.documentElement.classList.remove('pz-mono-on');
  }, [mono]);
  const back = () => {
    if (window.history.length > 1) window.history.back();
    else window.location.hash = '/home';
  };

  return (
    <div className={`pz pz-${sky} pz-tool-${tool} ${cloudy ? 'pz-cloudy' : ''} ${wx?.mode === 'snow' && wx.level >= 2 ? 'pz-snowy' : ''}`} style={{ '--dark': dark.toFixed(3), '--dusk': Math.max(0, dusk).toFixed(3) } as CSSProperties}>
      {wx && <PlazaWeather mode={wx.mode} level={wx.level} />}
      <div className="pz-top">
        <button className="pz-back" onClick={back}>
          ← 돌아가기
        </button>
        <b className="pz-title">🪼 광장</b>
        <button className={`pz-mono-btn ${mono ? 'on' : ''}`} onClick={toggleMono} title={mono ? '색 돌려놓기' : '흑백으로 보기'}>
          {mono ? '🎨 컬러' : '🖤 흑백'}
        </button>
        {plazaAdmin && (
        <div className="pz-pv">
          <button className={`pz-xmas-btn ${pvOpen || timePv || wxPv || xmasPreview ? 'on' : ''}`} onClick={() => setPvOpen((v) => !v)} title="시간 · 날씨 · 크리스마스 미리보기">
            🎛 미리보기
          </button>
          {pvOpen && (
            <div className="pz-pv-pop">
              <div>
                <span>시간</span>
                {(
                  [
                    ['', '지금'],
                    ['day', '☀️ 낮'],
                    ['dusk', '🌇 노을'],
                    ['night', '🌙 밤'],
                  ] as const
                ).map(([k, l]) => (
                  <button key={k} className={timePv === k ? 'on' : ''} onClick={() => setTimePv(k)}>
                    {l}
                  </button>
                ))}
              </div>
              <div>
                <span>날씨</span>
                {(
                  [
                    ['', '실제'],
                    ['clear', '☀️ 맑음'],
                    ['rain', '🌧 비'],
                    ['snow', '❄️ 눈'],
                  ] as const
                ).map(([k, l]) => (
                  <button key={k} className={wxPv === k ? 'on' : ''} onClick={() => setWxPv(k)}>
                    {l}
                  </button>
                ))}
              </div>
              {!isXmas() && (
                <div>
                  <span>크리스마스</span>
                  <button className={xmasPreview ? 'on' : ''} onClick={() => setXmasPreview((v) => !v)}>
                    🎄 {xmasPreview ? '켜짐' : '꺼짐'}
                  </button>
                </div>
              )}
              <small>
                실제: 해 뜸 {hm(sunOf(now).rise)} · 해 짐 {hm(sunOf(now).set)}
                {weather ? ` · ${weather.now === 'snow' ? '눈' : weather.now ? '비' : weather.sky === 4 ? '흐림' : weather.sky === 3 ? '구름 많음' : '맑음'}${typeof weather.temp === 'number' ? ` ${weather.temp}°` : ''}` : ''}
              </small>
            </div>
          )}
        </div>
        )}
        {unread > 0 ? (
          <button className="pz-mailbtn" onClick={() => setInboxOpen(true)}>
            📬 받은 쪽지 {unread}
          </button>
        ) : (
          <span className="pz-hint">불 켜진 집 = 근무 중 · 우편함을 누르면 그림 쪽지</span>
        )}
      </div>

      {boardOpen && <BoardModal key={boardKey} go={boardGo} onClose={() => setBoardOpen(false)} />}
      {statueOpen && (
        <StatueModal
          onClose={() => setStatueOpen(false)}
          people={ring.map((x) => {
            if (x.leader) {
              const full = contacts[x.leader.email]?.name || x.leader.name || x.leader.email.split('@')[0];
              const short = /^[가-힣]{3}$/.test(full) ? full.slice(1) : full;
              return { key: x.key, label: short, names: [full, nameOf(x.email), x.leader.name ?? ''], leader: { email: x.leader.email, name: full, space: x.leader.space } };
            }
            const m = withProfile(x.m!, profiles);
            return { key: x.key, label: m.name, names: [memKey(m), m.name, nameOf(x.email)], src: characterSrc(charOf(m)) };
          })}
        />
      )}
      <div className="pz-field" ref={fieldRef} style={{ '--box-k': boxK } as CSSProperties} onClick={() => setPickBox(null)}>
        {fieldSize && <Ground w={fieldSize.w} h={fieldSize.h} tall={tall} short={short} />}
        {/* 가운데: 게시판 */}
        {/* 게시판 뒤: 동상 */}
        <span
          className="pz-statue"
          role="button"
          tabIndex={0}
          title="🏆 개근상"
          onClick={(e) => (e.stopPropagation(), setStatueOpen(true))}
          onKeyDown={(e) => e.key === 'Enter' && setStatueOpen(true)}
        >
          <img src="./plaza/statue.png" alt="" draggable={false} />
          <img className="pz-snowcap" src="./plaza/statue-snow.png" alt="" draggable={false} />
        </span>
        <div
          className="pz-board"
          role="button"
          tabIndex={0}
          title="마을 게시판 · 공지사항 · 투표 · 게임"
          onClick={(e) => (e.stopPropagation(), setBoardOpen(true))}
          onKeyDown={(e) => e.key === 'Enter' && setBoardOpen(true)}
        >
          <img src="./plaza/board.png" alt="" draggable={false} />
          {unreadNotices > 0 && <span className="pz-board-dot" title={`안 본 공지 ${unreadNotices}개`}>{unreadNotices}</span>}
          <img className="pz-snowcap" src="./plaza/board-snow.png" alt="" draggable={false} />
          <div className="pz-board-paper">
            <span className="pz-note n1">
              <i />
              마을
              <br />
              게시판
            </span>
            <span className="pz-note n2">
              <i />
              🗳 투표
            </span>
            <span className="pz-note n3">
              <i />
              📢 공지
            </span>
          </div>
        </div>

        {/* 둥글게: 집 (내 집 = 12시) */}
        {ring.map((x, i) => (
          <div key={x.key} className="pz-spot" style={posOf(angles[i] ?? 0)}>
            {x.leader ? (
              <LeaderHouse
                roof={roofOf(x.leader.email)}
                flip={i % 2 === 1}
                sayBelow={Math.sin(((angles[i] ?? 0) * Math.PI) / 180) < -0.55}
                email={x.leader.email}
                name={contacts[x.leader.email]?.name || x.leader.name || x.leader.email.split('@')[0]}
                label={x.leader.role === 'director' ? '이사님' : '팀장님'}
                space={x.leader.space}
                todayIso={todayIso}
                nowMin={nowMin}
                me={me}
                unread={unread}
                onMail={(email, name) => (email === me ? setInboxOpen(true) : setDrawTo({ email, name }))}
                alt={[nameOf(x.leader.email)]}
              />
            ) : (
              <House {...houseProps(x.m!)} roof={roofOf(x.m!.email)} flip={i % 2 === 1} sayBelow={Math.sin(((angles[i] ?? 0) * Math.PI) / 180) < -0.55} light={lightOf(attOf(x.m!, todayIso, data.memAttendance, alt(x.m!)), nowMin, todayIso)} />
            )}
          </div>
        ))}

        {/* 6시: 관리부 물류센터 — 건물 · 앞마당 박스 · 트럭 */}
        <section className="pz-wh">
          <div className="pz-wh-building">
            <img src="./plaza/warehouse.png" alt="관리부 물류센터" draggable={false} />
            <img className="pz-snowcap" src="./plaza/warehouse-snow.png" alt="" draggable={false} />
            <span className={`pz-wh-glass ${whOn ? 'on' : ''}`} style={maskOf('warehouse-glass')} title={whOn ? '관리부 근무 중' : '관리부 퇴근 (평일 8:30 ~ 18:00 에 불이 켜져요)'} />
            <span className="pz-wh-sign">관리부</span>
          </div>
          <div className="pz-yard">
            <div className="pz-yard-boxes">
              {boxes.length === 0 ? (
                <p className="pz-wh-empty">지금 패킹 중인 주문이 없어요</p>
              ) : (
                boxes.slice(0, 40).map((b) => (
                  <ThrowBox
                    key={b.id}
                    on={pickBox?.id === b.id}
                    alt={b.name}
                    size={boxSize(b.krw)}
                    style={{ width: `calc(${boxSize(b.krw)}px * var(--box-k, 1))` }}
                    tool={tool}
                    onTap={() => setPickBox((cur) => (cur?.id === b.id ? null : b))}
                    onMenu={(x, y) => setToolMenu({ x, y })}
                  />
                ))
              )}
              {boxes.length > 40 && <span className="pz-box-more">+{boxes.length - 40}</span>}
            </div>
            <div className="pz-wh-count">📦 패킹 중 {boxes.length}건</div>
            {pickBox && (
              <div className="pz-box-pop" onClick={() => setPickBox(null)}>
                <span className="pz-box-pop-team">{teamLabel(pickBox.team)}</span>
                {pickBox.co && <b>{pickBox.co}</b>}
                <span className="pz-box-pop-name">
                  {pickBox.name}
                  {pickBox.n > 1 && <small> · 주문 {pickBox.n}개</small>}
                </span>
                <span className="pz-box-pop-amt">{won(pickBox.krw)}</span>
                {pickBox.until && <small>패킹완료 {pickBox.guess ? '예상 ' : ''}{md(pickBox.until)}</small>}
              </div>
            )}
          </div>
          <div className={`pz-truck ${truckOpen ? 'open' : ''}`} onMouseEnter={() => setTruckOpen(true)} onMouseLeave={() => setTruckOpen(false)} onClick={() => setTruckOpen((v) => !v)}>
            <img className="pz-truck-shadow" src="./plaza/truck-shadow.png" alt="" draggable={false} />
            <span className="pz-truck-body">
              <img className="pz-truck-img" src="./plaza/truck.png" alt="출고 트럭" draggable={false} />
              <img className="pz-snowcap" src="./plaza/truck-snow.png" alt="" draggable={false} />
            </span>
            <span className="pz-truck-n">출고 예정 {ships.length}</span>
            {truckOpen && (
              <div className="pz-truck-pop" role="tooltip">
                <b>🚚 출고 예정</b>
                {ships.length === 0 ? (
                  <p className="muted small">예정된 출고가 없어요</p>
                ) : (
                  <ul>
                    {ships.slice(0, 14).map((s, i) => (
                      <li key={i}>
                        <span className="pz-ship-d">{s.date === todayIso ? '오늘' : md(s.date)}</span>
                        <span className="pz-ship-n">
                          {s.co && <em>{s.co}</em>} {s.name}
                          {s.n > 1 && <small> · {s.n}건</small>}
                        </span>
                      </li>
                    ))}
                    {ships.length > 14 && <li className="muted small">외 {ships.length - 14}건</li>}
                  </ul>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {toolMenu && (
        <>
          <div className="pz-tool-bg" onClick={() => setToolMenu(null)} onContextMenu={(e) => (e.preventDefault(), setToolMenu(null))} />
          <div
            className="pz-tool-menu"
            style={{ left: toolMenu.x, top: toolMenu.y }}
            ref={(m) => {
              // 화면 밖으로 안 나가게: 넘치면 마우스 왼쪽 · 위로
              if (!m) return;
              const r = m.getBoundingClientRect();
              const x = toolMenu.x + r.width > window.innerWidth - 8 ? Math.max(8, toolMenu.x - r.width) : toolMenu.x;
              const y = toolMenu.y + r.height > window.innerHeight - 8 ? Math.max(8, toolMenu.y - r.height) : toolMenu.y;
              m.style.left = `${x}px`;
              m.style.top = `${y}px`;
            }}
          >
            {(
              [
                ['hand', '🖐', '손 · 던지기'],
                ['fire', '🔥', '불씨 · 가까이 대면 타요'],
                ['hammer', '🔨', '망치 · 누르면 찌그러져요'],
              ] as const
            ).map(([k, ic, l]) => (
              <button key={k} className={tool === k ? 'on' : ''} onClick={() => (setTool(k), setToolMenu(null))}>
                <span>{ic}</span> {l}
              </button>
            ))}
          </div>
        </>
      )}
      {tool !== 'hand' && (
        <div className="pz-tool-chip">
          {tool === 'fire' ? '🔥 불씨' : '🔨 망치'} 들고 있어요 ·{' '}
          <button className="link small" onClick={() => setTool('hand')}>
            내려놓기 (Esc)
          </button>
        </div>
      )}
      {drawTo && <DrawNote to={drawTo} fromEmail={me} fromName={myName} onClose={() => setDrawTo(null)} />}
      {inboxOpen && <Inbox notes={inbox} sent={sent} nameOf={(e) => nameOf(e) || e.split('@')[0]} onClose={() => setInboxOpen(false)} />}
    </div>
  );
}

function LeaderHouse({ email, name, label, space, todayIso, nowMin, me, unread, onMail, alt, flip, sayBelow, roof }: { roof?: RoofLight | null; sayBelow?: boolean; flip?: boolean; email: string; name: string; label: string; space?: string; todayIso: string; nowMin: number; me: string; unread: number; onMail: (email: string, name: string) => void; alt: string[] }) {
  const { data } = useStore();
  const sp = useSpaceData(space ?? '', space ? ['members'] : []);
  const { profiles } = useProfiles();
  const list = (sp.data.members as Member[] | undefined) ?? [];
  const mine = list.find((x) => (x.email ?? '').toLowerCase() === email) ?? list[0];
  const base: Member = { id: email, name, color: '#b38a7d', order: 0, email };
  const card = withProfile(mine ? { ...base, character: mine.character, color: mine.color || base.color, memName: mine.memName || mine.name, id: mine.id } : base, profiles);
  const short = /^[가-힣]{3}$/.test(name) ? name.slice(1) : name;
  return (
    <House
      m={{ ...card, name: `${short} ${label}` }}
      mine={email === me}
      unread={unread}
      big
      flip={flip}
      sayBelow={sayBelow}
      roof={roof}
      onMail={() => onMail(email, `${short} ${label}`)}
      light={lightOf(attOf(card, todayIso, data.memAttendance, [...alt, name]), nowMin, todayIso)}
    />
  );
}

/** 모양 그림(흰 = 칠할 곳)으로 칠하기 — 주소는 페이지 기준 (CSS 안 url 은 빌드 때 경로가 바뀌어서) */
const maskOf = (name: string): CSSProperties => {
  const u = `url(./plaza/${name}.png)`;
  return { WebkitMaskImage: u, maskImage: u, WebkitMaskSize: '100% 100%', maskSize: '100% 100%' } as CSSProperties;
};

/** 크리스마스 지붕 전구: 각자 헤더 꼬마전구에서 고른 색 · 깜빡임 (house.png 지붕 테두리를 따라) */
type RoofLight = { palette: LightPalette; blink: LightBlink; strands: 1 | 2 | 3 };
// 지붕 옆면 (그림 기준 %): 위 = 용마루 (앞 꼭대기 → 굴뚝 쪽), 아래 = 처마 (앞 모서리 → 오른쪽 끝)
const RIDGE: [[number, number], [number, number]] = [
  [34.5, 19],
  [62, 9.5],
];
const EAVE: [[number, number], [number, number]] = [
  [55, 56],
  [91, 43],
];
// 한 줄일 때: 지붕 가 (그림 기준 %)
const ROOF_EDGE: [number, number][] = [
  [12.5, 43],
  [34.2, 18.6],
  [54.7, 57],
  [91.7, 43.6],
];
const lerp = (a: [number, number], b: [number, number], t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
// 굴뚝 (여기 걸리는 전구는 안 그림)
const inChimney = (x: number, y: number) => x > 57 && x < 74 && y < 25;
/** 지붕 옆면을 가로질러 늘어진 전구 줄 (헤더에서 고른 가닥 수만큼) */
function RoofLights({ palette, blink, strands }: RoofLight) {
  const colors = PALETTES[palette]?.colors ?? PALETTES.warm.colors;
  const fs = strands === 2 ? [0.34, 0.7] : [0.27, 0.53, 0.8];
  const wires: string[] = [];
  const bulbs: { x: number; y: number; c: number }[] = [];
  if (strands === 1) {
    // 한 줄: 지붕 가(왼쪽 처마 → 앞 꼭대기 → 앞 모서리 → 오른쪽 처마 끝)를 따라
    let d = '';
    for (let i = 0; i < ROOF_EDGE.length - 1; i++) {
      const [x0, y0] = ROOF_EDGE[i];
      const [x1, y1] = ROOF_EDGE[i + 1];
      const len = Math.hypot(x1 - x0, y1 - y0);
      const n = Math.max(2, Math.round(len / 6));
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2 + Math.min(3, len * 0.04) * 2;
      d += `${i ? '' : `M${x0},${y0}`} Q${cx},${cy} ${x1},${y1}`;
      for (let k = i ? 1 : 0; k <= n; k++) {
        const t = k / n;
        bulbs.push({ x: (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1, y: (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y1 + 1.6, c: bulbs.length });
      }
    }
    wires.push(d);
  }
  if (strands !== 1) fs.forEach((f, si) => {
    // 지붕 양 끝(앞 박공 테두리 ~ 뒤쪽 끝)까지 살짝 넘치게
    const L0 = lerp(RIDGE[0], EAVE[0], f);
    const R0 = lerp(RIDGE[1], EAVE[1], f);
    const L = lerp(L0, R0, -0.04);
    const R = lerp(L0, R0, 1.06);
    const SEG = 3; // 한 줄에 늘어진 곡선 3개
    let d = `M${L[0]},${L[1]}`;
    for (let k = 0; k < SEG; k++) {
      const p0 = lerp(L, R, k / SEG);
      const p1 = lerp(L, R, (k + 1) / SEG);
      const sag = 2.2;
      const c: [number, number] = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 + sag * 2];
      d += ` Q${c[0]},${c[1]} ${p1[0]},${p1[1]}`;
      const n = 3;
      for (let j = k ? 1 : 0; j <= n; j++) {
        const t = j / n;
        const x = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0];
        const y = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1] + 1.4;
        if (!inChimney(x, y)) bulbs.push({ x, y, c: si * 2 + bulbs.length });
      }
    }
    wires.push(d);
  });
  return (
    <svg className={`pz-roof-lights blink-${blink}`} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <clipPath id="pz-no-chimney">
          <path d="M0,0 H57 V25 H74 V0 H100 V100 H0 Z" />
        </clipPath>
      </defs>
      {wires.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="#1f3b1f" strokeWidth="0.8" clipPath="url(#pz-no-chimney)" />
      ))}
      {bulbs.map((b, i) => (
        <circle key={i} cx={b.x} cy={b.y} r="2.2" fill={colors[b.c % colors.length]} style={{ color: colors[b.c % colors.length], animationDelay: `${blink === 'chase' ? (i % 2) * 0.6 : (i * 0.37) % 2.2}s` } as CSSProperties} />
      ))}
    </svg>
  );
}

/** 집 그림 (public/plaza/house.png) — 지붕은 담당자 색 (house-roof.png 모양으로 칠함) · flip 이면 좌우 반대 */
function House({ m, light, mine, unread, onMail, big, flip, sayBelow, roof }: { roof?: RoofLight | null; sayBelow?: boolean; m: Member; light: ReturnType<typeof lightOf>; mine: boolean; unread: number; onMail: () => void; big?: boolean; flip?: boolean }) {
  const canMail = mine || !!m.email;
  // 빈집을 누르면 말풍선 (5초 뒤 사라짐)
  const [say, setSay] = useState(false);
  useEffect(() => {
    if (!say) return;
    const t = window.setTimeout(() => setSay(false), 5000);
    return () => window.clearTimeout(t);
  }, [say]);
  return (
    <div className={`pz-house ${light.on ? 'on' : 'off'} ${big ? 'big' : ''} ${mine ? 'mine' : ''} ${flip ? 'flip' : ''} ${mine && unread > 0 ? 'got-mail' : ''}`} style={{ '--c': m.color || '#8c2f3c' } as CSSProperties}>
      {say && light.msg && (
        <div className={`pz-say ${light.memo ? 'memo' : sayBelow ? 'below' : ''}`} onClick={() => setSay(false)}>
          {light.msg}
        </div>
      )}
      <div className={`pz-art ${light.msg ? 'can-say' : ''}`} onClick={(e) => !(e.target as HTMLElement).closest('.pz-mailbox') && light.msg && setSay((v) => !v)}>
        <img className="pz-art-base" src="./plaza/house.png" alt="" draggable={false} />
        <span className="pz-art-roof" style={maskOf('house-roof')} />
        <span className="pz-art-roof" style={maskOf('house-mailbox')} />
        <span className="pz-art-glass" style={maskOf('house-glass')} />
        <img className="pz-snowcap" src="./plaza/house-snow.png" alt="" draggable={false} />
        {roof && <RoofLights {...roof} />}
        {light.on && <img className="pz-art-char" src={characterSrc(charOf(m))} alt="" draggable={false} />}
        <button className={`pz-mailbox ${mine && unread ? 'has' : ''}`} disabled={!canMail || DATA_MODE === 'local'} onClick={onMail} title={mine ? '받은 쪽지' : canMail ? `${m.name}에게 그림 쪽지` : '로그인 이메일이 없어서 쪽지를 못 보내요'} aria-label={mine ? '받은 쪽지' : `${m.name}에게 그림 쪽지`}>
          {mine && unread > 0 && <i>{unread}</i>}
          {/* 쪽지 왔어요: 우편함 위에 편지가 둥실 */}
          {mine && unread > 0 && <span className="pz-mail-pop" aria-hidden="true">💌</span>}
        </button>
      </div>
      <span className="pz-name" title={light.sign || undefined}>
        {m.name}
        {mine && <small> (나)</small>}
        {light.icon && (
          <span className="pz-name-ic" aria-label={light.sign}>
            {light.icon}
          </span>
        )}
      </span>
    </div>
  );
}

// ---------- 그림 쪽지 ----------
const COLORS = ['#3b2626', '#8c2f3c', '#e0544b', '#f2a93b', '#f7d84a', '#5f9e4a', '#3f7fd0', '#8a5cc7', '#ffffff'];
const W = 520;
const H = 360;

function DrawNote({ to, fromEmail, fromName, onClose }: { to: { email: string; name: string }; fromEmail: string; fromName: string; onClose: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState(COLORS[1]);
  const [size, setSize] = useState(6);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [drawn, setDrawn] = useState(false);
  const history = useRef<ImageData[]>([]);
  const drawing = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const c = cv.current!.getContext('2d')!;
    c.fillStyle = '#fffaf2';
    c.fillRect(0, 0, W, H);
  }, []);
  const pos = (e: React.PointerEvent) => {
    const r = cv.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const line = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const c = cv.current!.getContext('2d')!;
    c.strokeStyle = color;
    c.lineWidth = size;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  };
  const down = (e: React.PointerEvent) => {
    const c = cv.current!.getContext('2d')!;
    history.current.push(c.getImageData(0, 0, W, H));
    if (history.current.length > 30) history.current.shift();
    cv.current!.setPointerCapture(e.pointerId);
    const p = pos(e);
    drawing.current = p;
    line(p, { x: p.x + 0.01, y: p.y });
    setDrawn(true);
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const p = pos(e);
    line(drawing.current, p);
    drawing.current = p;
  };
  const up = () => (drawing.current = null);
  const undo = () => {
    const h = history.current.pop();
    if (h) cv.current!.getContext('2d')!.putImageData(h, 0, 0);
  };
  const clear = () => {
    const c = cv.current!.getContext('2d')!;
    history.current.push(c.getImageData(0, 0, W, H));
    c.fillStyle = '#fffaf2';
    c.fillRect(0, 0, W, H);
  };
  const send = async () => {
    setBusy(true);
    setErr('');
    try {
      const img = cv.current!.toDataURL('image/webp', 0.85);
      await addDoc(collection(db, 'plazaNotes'), { to: to.email, toName: to.name, from: fromEmail, fromName, img, at: new Date().toISOString(), read: false });
      onClose();
    } catch (e) {
      setErr(`못 보냈어요: ${(e as Error).message} (보안 규칙을 올렸는지 확인 — deploy.bat)`);
      setBusy(false);
    }
  };
  return (
    <Modal title={`✉️ ${to.name}에게 그림 쪽지`} onClose={onClose}>
      <div className="pz-draw">
        <canvas ref={cv} width={W} height={H} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up} />
        <div className="pz-draw-tools">
          <div className="pz-colors">
            {COLORS.map((c) => (
              <button key={c} className={color === c ? 'on' : ''} style={{ background: c }} onClick={() => setColor(c)} aria-label={c === '#ffffff' ? '지우개(흰색)' : c} />
            ))}
          </div>
          <div className="pz-sizes">
            {[3, 6, 12, 22].map((s) => (
              <button key={s} className={size === s ? 'on' : ''} onClick={() => setSize(s)} aria-label={`굵기 ${s}`}>
                <i style={{ width: s, height: s }} />
              </button>
            ))}
          </div>
          <button onClick={undo}>↶ 되돌리기</button>
          <button onClick={clear}>새로</button>
          <span className="pz-draw-gap" />
          <button className="primary" disabled={!drawn || busy} onClick={send}>
            {busy ? '보내는 중…' : '보내기'}
          </button>
        </div>
        {err && <p className="pz-err">{err}</p>}
      </div>
    </Modal>
  );
}

function Inbox({ notes, sent, nameOf, onClose }: { notes: Note[]; sent: Note[]; nameOf: (email: string) => string; onClose: () => void }) {
  const [tab, setTab] = useState<'in' | 'out'>('in');
  const [open, setOpen] = useState<Note | null>(null);
  // 받은 편지함을 열면 읽음으로
  useEffect(() => {
    if (tab !== 'in') return;
    for (const n of notes) if (!n.read) void updateDoc(doc(db, 'plazaNotes', n.id), { read: true }).catch(() => {});
  }, [notes, tab]);
  const list = tab === 'in' ? notes : sent;
  const who = (n: Note) => (tab === 'in' ? n.fromName : `To. ${n.toName || nameOf(n.to)}`);
  return (
    <Modal title="📬 내 우편함" onClose={onClose} wide>
      <div className="pz-mail-tabs">
        <button className={tab === 'in' ? 'on' : ''} onClick={() => setTab('in')}>
          받은 편지함 <small>{notes.length}</small>
        </button>
        <button className={tab === 'out' ? 'on' : ''} onClick={() => setTab('out')}>
          보낸 편지함 <small>{sent.length}</small>
        </button>
      </div>
      {list.length === 0 ? (
        <p className="muted">{tab === 'in' ? '아직 받은 쪽지가 없어요.' : '아직 보낸 쪽지가 없어요. 다른 집 우편함을 눌러 보세요.'}</p>
      ) : (
        <div className="pz-inbox">
          {list.map((n) => (
            <figure key={n.id} className={tab === 'in' && !n.read ? 'new' : ''} onClick={() => setOpen(n)}>
              <img src={n.img} alt={`${who(n)} 그림 쪽지`} />
              <figcaption>
                <b>{who(n)}</b> · {noteTime(n.at)}
                {tab === 'out' && <span className={`pz-read ${n.read ? 'on' : ''}`}>{n.read ? '읽음' : '안 읽음'}</span>}
                {(tab === 'in' || !n.read) && (
                  <button
                    className="link small"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (confirm(tab === 'in' ? '이 쪽지를 지울까요?' : '아직 안 읽었어요. 보내기를 취소할까요? (받는 사람 우편함에서도 없어져요)')) void deleteDoc(doc(db, 'plazaNotes', n.id));
                    }}
                  >
                    {tab === 'in' ? '지우기' : '보내기 취소'}
                  </button>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      {open && (
        <div className="pz-note-big" onClick={() => setOpen(null)}>
          <img src={open.img} alt="" />
          <span>
            {who(open)} · {noteTime(open.at)} · 누르면 닫혀요
          </span>
        </div>
      )}
    </Modal>
  );
}

/** 광장 비 · 눈: 화면 위에서 떨어지는 빗줄기 · 눈송이 */
function PlazaWeather({ mode, level }: { mode: 'rain' | 'snow'; level: 1 | 2 | 3 }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let W = 0;
    let H = 0;
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth;
      H = cv.clientHeight;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(cv);
    const rain = mode === 'rain';
    const count = Math.round((rain ? 90 : 70) * level * Math.min(1.4, (W * H) / (1400 * 900) + 0.3));
    const ps = Array.from({ length: count }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      v: rain ? 9 + Math.random() * 7 : 0.6 + Math.random() * 1.2,
      r: rain ? 10 + Math.random() * 12 : 1.5 + Math.random() * 3,
      ph: Math.random() * Math.PI * 2,
    }));
    let raf = 0;
    let t = 0;
    const draw = () => {
      t += 1;
      ctx.clearRect(0, 0, W, H);
      if (rain) {
        ctx.strokeStyle = 'rgba(210, 225, 255, 0.55)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (const p of ps) {
          p.y += p.v;
          p.x -= p.v * 0.18;
          if (p.y > H) {
            p.y = -p.r;
            p.x = Math.random() * (W + 80);
          }
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + p.r * 0.18, p.y - p.r);
        }
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
        for (const p of ps) {
          p.y += p.v;
          p.x += Math.sin(t / 60 + p.ph) * 0.5;
          if (p.y > H) {
            p.y = -5;
            p.x = Math.random() * W;
          }
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (!reduce) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [mode, level]);
  return <canvas ref={ref} className={`pz-wx pz-wx-${mode}`} aria-hidden="true" />;
}

/** 가운데 게시판: 📢 공지사항 · 🗳 투표 · 🎮 게임 (탭만 · 내용은 준비 중) */
function BoardModal({ onClose, go }: { onClose: () => void; go?: { tab: 'notice' | 'vote' | 'game'; id: string | null; tele?: string | null } | null }) {
  const TABS = [
    { key: 'notice', label: '📢 공지사항', soon: '마을 공지가 여기에 올라와요.' },
    { key: 'vote', label: '🗳 투표 · 설문', soon: '' },
    { key: 'game', label: '🎮 게임', soon: '잠깐 쉬어 가는 작은 게임이 들어올 거예요.' },
  ] as const;
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>(() => {
    if (go) return go.tab;
    try {
      const t = localStorage.getItem('gd:pzBoardTab');
      return t === 'vote' || t === 'game' ? t : 'notice';
    } catch {
      return 'notice';
    }
  });
  const pick = (k: (typeof TABS)[number]['key']) => {
    setTab(k);
    try {
      localStorage.setItem('gd:pzBoardTab', k);
    } catch {
      /* 무시 */
    }
  };
  const cur = TABS.find((t) => t.key === tab) ?? TABS[0];
  return (
    <div onClick={(e) => e.stopPropagation()}>
      <Modal title="📋 마을 게시판" onClose={onClose} wide>
        <div className="seg pz-board-tabs">
          {TABS.map((t) => (
            <button key={t.key} className={tab === t.key ? 'on' : ''} onClick={() => pick(t.key)}>
              {t.label}
            </button>
          ))}
        </div>
        {tab === 'notice' ? (
          <NoticeBoard openId={go?.tab === 'notice' ? go.id : null} />
        ) : tab === 'vote' ? (
          <PollBoard openId={go?.tab === 'vote' ? go.id : null} />
        ) : tab === 'game' ? (
          <GameBoard shareId={go?.tab === 'game' ? go.id : null} teleId={go?.tele ?? null} />
        ) : (
          <div className="pz-board-body">
            <p className="pz-soon">{cur.label}</p>
            <p className="muted">{cur.soon}</p>
            <p className="muted small">준비 중이에요</p>
          </div>
        )}
      </Modal>
    </div>
  );
}

/** 동상: 🏆 개근상 (내용은 준비 중) */
/** 개근왕 › 한 사람: 이번 달 달력에 날마다 몇 시간 일했는지 */
function KingDetail({ p, recs, row, rank, onBack }: { p: KingPerson; recs: Parameters<typeof dayDetails>[0]; row?: { minutes: number; days: number }; rank: number; onBack: () => void }) {
  const now = new Date();
  const days = dayDetails(recs, p.names, now);
  const y = now.getFullYear();
  const m = now.getMonth();
  const first = new Date(y, m, 1).getDay();
  const last = new Date(y, m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: last }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const max = Math.max(1, ...[...days.values()].map((d) => d.minutes));
  const todayN = now.getDate();
  const short = (min: number) => `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}`;
  return (
    <div className="pz-kd">
      <button className="link small" onClick={onBack}>
        ← 순위
      </button>
      <div className="pz-kd-head">
        <KingAvatar p={p} />
        <div>
          <b className="pz-kd-name">{p.label}</b>
          <div className="muted small">
            {m + 1}월 {rank > 0 ? `${rank}위 · ` : ''}
            {row ? `${fmtHours(row.minutes)} · ${row.days}일 출근` : '출근 기록 없음'}
          </div>
        </div>
      </div>
      <div className="pz-kd-cal">
        {['일', '월', '화', '수', '목', '금', '토'].map((d, i) => (
          <span key={d} className={`pz-kd-dow ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}`}>
            {d}
          </span>
        ))}
        {cells.map((n, i) => {
          if (!n) return <span key={i} className="pz-kd-cell empty" />;
          const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
          const d = days.get(iso);
          const dow = i % 7;
          return (
            <span key={i} className={`pz-kd-cell ${n > todayN ? 'future' : ''} ${n === todayN ? 'today' : ''} ${dow === 0 ? 'sun' : dow === 6 ? 'sat' : ''}`} title={d?.start ? `${d.start} ~ ${d.end ?? '근무 중'}` : undefined}>
              <span className="pz-kd-n">{n}</span>
              {d && d.minutes > 0 && (
                <>
                  <b className="pz-kd-h">{short(d.minutes)}</b>
                  <span className="pz-kd-t">
                    {d.start}~{d.end ?? ''}
                  </span>
                  <i className="pz-kd-bar" style={{ width: `${(d.minutes / max) * 100}%` }} />
                </>
              )}
              {d?.label && <span className={`pz-kd-tag ${d.label === '출장' ? 'trip' : ''}`}>{d.label}</span>}
            </span>
          );
        })}
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        칸에 올려 보면 출근 ~ 퇴근 시각 · 출장 날은 시간에 안 들어가요
      </p>
    </div>
  );
}

/** 🏆 이번달 개근왕: 이번 달 근무 시간 합 1등 (시차·반차 빼고 · 출장은 안 침) + 순위 */
type KingPerson = { key: string; label: string; names: string[]; src?: string; leader?: { email: string; name: string; space?: string } };
/** 팀장님 · 이사님 캐릭터: 집과 같은 방식 (개인 공간 담당자 → 프로필) */
function LeaderAvatar({ email, name, space }: { email: string; name: string; space?: string }) {
  const sp = useSpaceData(space ?? '', space ? ['members'] : []);
  const { profiles } = useProfiles();
  const list = (sp.data.members as Member[] | undefined) ?? [];
  const mine = list.find((x) => (x.email ?? '').toLowerCase() === email) ?? list[0];
  const base: Member = { id: email, name, color: '#b38a7d', order: 0, email };
  const card = withProfile(mine ? { ...base, character: mine.character } : base, profiles);
  return <img src={characterSrc(charOf(card))} alt="" draggable={false} />;
}
function KingAvatar({ p }: { p?: KingPerson }) {
  if (p?.leader) return <LeaderAvatar {...p.leader} />;
  return p?.src ? <img src={p.src} alt="" draggable={false} /> : <img src="./plaza/statue.png" alt="" draggable={false} />;
}
function StatueModal({ onClose, people }: { onClose: () => void; people: KingPerson[] }) {
  const recs = useMonthAttendance(true);
  const now = new Date();
  const rows = recs ? rankKings(recs, people, now) : null;
  const personOf = (k: string) => people.find((p) => p.key === k);
  const top = rows?.[0];
  const kings = rows && top ? rows.filter((r) => r.minutes === top.minutes) : [];
  const [who, setWho] = useState<string | null>(null);
  const cur = who ? people.find((p) => p.key === who) : null;
  if (cur && recs)
    return (
      <div onClick={(e) => e.stopPropagation()}>
        <Modal title="🏆 개근상" onClose={onClose}>
          <KingDetail p={cur} recs={recs} row={rows?.find((r) => r.key === cur.key)} rank={rows ? rows.findIndex((r) => r.key === cur.key) + 1 : 0} onBack={() => setWho(null)} />
        </Modal>
      </div>
    );
  return (
    <div onClick={(e) => e.stopPropagation()}>
      <Modal title="🏆 개근상" onClose={onClose}>
        <div className="pz-award">
          <p className="pz-award-h">{now.getMonth() + 1}월 개근왕</p>
          {rows === null ? (
            <p className="muted small">불러오는 중…</p>
          ) : !top ? (
            <>
              <img src="./plaza/statue.png" alt="" draggable={false} />
              <p className="muted small">이번 달 출근 기록이 아직 없어요</p>
            </>
          ) : (
            <>
              <div className="pz-king">
                {kings.map((k) => (
                  <div key={k.key} className="pz-king-one">
                    <span className="pz-crown">👑</span>
                    <KingAvatar p={personOf(k.key)} />
                    <b>{k.label}</b>
                  </div>
                ))}
              </div>
              <p className="pz-king-hours">
                {fmtHours(top.minutes)} <span className="muted small">· {top.days}일 출근</span>
              </p>
              <ol className="pz-rank small">
                {rows.slice(0, 10).map((r, i) => (
                  <li key={r.key} className={`${r.minutes === top.minutes ? 'top' : ''} pz-rank-click`} role="button" tabIndex={0} title="눌러서 날짜별로 보기" onClick={() => setWho(r.key)} onKeyDown={(e) => e.key === 'Enter' && setWho(r.key)}>
                    <span className="pz-rank-n">{rows.findIndex((x) => x.minutes === r.minutes) + 1}</span>
                    <KingAvatar p={personOf(r.key)} />
                    <span className="pz-rank-name">{r.label}</span>
                    <span className="pz-rank-bar">
                      <i style={{ width: `${(r.minutes / top.minutes) * 100}%`, animationDelay: `${i * 60}ms` }} />
                    </span>
                    <span className="pz-rank-h">{fmtHours(r.minutes)}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
          <p className="muted small" style={{ margin: 0 }}>
            이번 달 1일 ~ 오늘 출근 ~ 퇴근 시간 합 (점심 1시간 · 시차 · 반차 · 외출은 빼고) · 출장은 출근으로 안 쳐요
          </p>
        </div>
      </Modal>
    </div>
  );
}

/** 📦 관리부 마당 상자: 눌러서 끌다 놓으면 던져짐 → 통통 튀다 멈춤 (큰 상자일수록 무겁게 · 덜 튐)
 *  자리는 이 화면에서만 (나갔다 오면 다시 정돈) · 살짝 누르기만 하면 그 상자 정보 */
type BoxTool = 'hand' | 'fire' | 'hammer';
const PTR = { x: -1e4, y: -1e4 }; // 마지막 마우스 자리 (불씨가 가까운지)
// 🔥 불꽃 · 불티 · 연기 알갱이 (화면 위 한 겹에 띄웠다가 애니메이션 끝나면 지움)
type Fx = 'flame' | 'spark' | 'smoke' | 'ash' | 'dust';
function fxLayer() {
  let l = document.getElementById('pz-fx');
  if (!l) {
    l = document.createElement('div');
    l.id = 'pz-fx';
    document.body.appendChild(l);
  }
  return l;
}
function puff(kind: Fx, x: number, y: number, size: number) {
  const d = document.createElement('i');
  d.className = `pz-fx pz-fx-${kind}`;
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  if (kind === 'dust') {
    // 🔨 쾅: 바닥 먼지가 옆으로 퍼짐
    const sz = size * rnd(0.25, 0.45);
    d.style.cssText = `left:${x}px;top:${y}px;width:${sz}px;height:${sz * 0.7}px;--dx:${rnd(-1, 1) * size * 0.9}px;--dy:${-rnd(0.05, 0.3) * size}px;--rot:0deg;animation-duration:${rnd(0.45, 0.75)}s`;
    d.addEventListener('animationend', () => d.remove());
    fxLayer().appendChild(d);
    return;
  }
  const up = kind === 'spark' ? rnd(1.2, 2.6) : kind === 'smoke' ? rnd(1.6, 2.8) : kind === 'ash' ? rnd(-0.6, 0.8) : rnd(0.8, 1.6);
  const sz = kind === 'flame' ? size * rnd(0.22, 0.42) : kind === 'smoke' ? size * rnd(0.25, 0.45) : rnd(3, 6);
  const dur = kind === 'flame' ? rnd(0.45, 0.8) : kind === 'spark' ? rnd(0.6, 1.1) : kind === 'smoke' ? rnd(1.3, 2.2) : rnd(0.8, 1.4);
  d.style.cssText = `left:${x}px;top:${y}px;width:${sz}px;height:${kind === 'flame' ? sz * 1.5 : sz}px;--dx:${rnd(-1, 1) * size * (kind === 'spark' || kind === 'ash' ? 0.9 : 0.3)}px;--dy:${-up * size * 0.6}px;--rot:${rnd(-40, 40)}deg;animation-duration:${dur}s`;
  d.addEventListener('animationend', () => d.remove());
  fxLayer().appendChild(d);
}
// 🔥 그을림: 상자 그림 위에 까만 탄 자국이 군데군데 번지고, 가장자리는 빨갛게 달아오름 (낮에도 타는 게 보이게)
let BOX_IMG: HTMLImageElement | null = null;
const boxImg = () => {
  if (!BOX_IMG) {
    BOX_IMG = new Image();
    BOX_IMG.src = './plaza/box.png';
  }
  return BOX_IMG;
};
type Scorch = { x: number; y: number; r: number; at: number };
const newScorches = (): Scorch[] => {
  // 아래쪽 · 가장자리부터 타기 시작해서 안쪽으로 · 자국마다 작은 얼룩 여러 개를 겹쳐서 울퉁불퉁하게 (at = 생기기 시작하는 진행도)
  const out: Scorch[] = [];
  const blob = (x: number, y: number, r: number, at: number) => {
    for (let i = 0; i < 6; i++) out.push({ x: x + (Math.random() - 0.5) * r * 1.4, y: y + (Math.random() - 0.5) * r * 1.2, r: r * (0.45 + Math.random() * 0.5), at: at + Math.random() * 0.12 });
  };
  blob(0.5, 1.02, 0.35, 0);
  blob(0.15, 0.95, 0.22, 0.05);
  blob(0.85, 0.9, 0.22, 0.1);
  for (let i = 0; i < 4; i++) blob(0.15 + Math.random() * 0.7, 0.3 + Math.random() * 0.6, 0.16 + Math.random() * 0.12, 0.1 + Math.random() * 0.35);
  return out;
};
function paintChar(img: HTMLImageElement, sc: Scorch[], p: number) {
  const src = boxImg();
  if (!src.complete || !src.naturalWidth) return;
  const W = src.naturalWidth;
  const H = src.naturalHeight;
  const M = Math.max(W, H);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  if (!g) return;
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-atop'; // 상자 모양 안에만 칠함
  // 아래에서부터 전체가 거무스름하게 올라옴
  const lin = g.createLinearGradient(0, H, 0, H * (1 - p * 1.6));
  lin.addColorStop(0, `rgba(30, 14, 6, ${Math.min(0.9, p * 1.1)})`);
  lin.addColorStop(1, 'rgba(30, 14, 6, 0)');
  g.fillStyle = lin;
  g.fillRect(0, 0, W, H);
  const each = (fn: (cx: number, cy: number, R: number, k: number) => void) => {
    for (const s of sc) {
      const k = Math.max(0, Math.min(1, (p - s.at) / Math.max(0.2, 1 - s.at)));
      if (k > 0) fn(s.x * W, s.y * H, s.r * M * (0.45 + k * 1.7), k);
    }
  };
  // ① 달아오른 테두리 (주황 · 빨강, 넓고 흐리게) → ② 그 위에 까만 탄 자국 (조금 작게) — 겹치면 바깥에만 붉은 테가 남음
  each((cx, cy, R, k) => {
    const gr = g.createRadialGradient(cx, cy, R * 0.5, cx, cy, R * 1.25);
    gr.addColorStop(0, `rgba(235, 80, 15, ${0.5 + k * 0.4})`);
    gr.addColorStop(0.6, `rgba(255, 150, 40, ${0.25 + k * 0.3})`);
    gr.addColorStop(1, 'rgba(255, 150, 40, 0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(cx, cy, R * 1.25, 0, Math.PI * 2);
    g.fill();
  });
  each((cx, cy, R, k) => {
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R);
    gr.addColorStop(0, `rgba(18, 8, 3, ${0.75 + k * 0.25})`);
    gr.addColorStop(0.75, `rgba(35, 14, 5, ${0.6 + k * 0.3})`);
    gr.addColorStop(1, 'rgba(60, 22, 8, 0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.fill();
  });
  try {
    img.src = c.toDataURL();
  } catch {
    /* 그림을 못 읽으면 그을림 없이 (필터만) */
  }
}

function ThrowBox({ on, alt, size, style, tool = 'hand', onTap, onMenu }: { on: boolean; alt: string; size: number; style: CSSProperties; tool?: BoxTool; onTap: () => void; onMenu?: (x: number, y: number) => void }) {
  const el = useRef<HTMLImageElement>(null);
  // 🔨 몇 번 맞았나 · 🔥 얼마나 탔나 (0~1)
  const hit = useRef({ n: 0, lx: 1, ly: 1, dip: 1, tilt: 0 }); // lx · ly: 상자 자체 가로 · 세로 면이 얼마나 찌그러졌나
  const burn = useRef<{ p: number; raf: number; gone: boolean; acc: number; fl?: number; sc?: Scorch[]; drawn?: number }>({ p: 0, raf: 0, gone: false, acc: 0 });
  const [gone, setGone] = useState(false);
  const st = useRef({ x: 0, y: 0, vx: 0, vy: 0, r: 0, vr: 0, raf: 0, flying: false, b: { minX: -1e4, maxX: 1e4, minY: -1e4, floor: 0, floorY: 1e5 } });
  const drag = useRef<{ px: number; py: number; ox: number; oy: number; moved: boolean; hist: { t: number; x: number; y: number }[] } | null>(null);
  // 무게: 34px(작은 상자) → 0 · 86px(큰 상자) → 1
  const heavy = Math.min(1, Math.max(0, (size - 34) / 52));
  const bounce = 0.42 - 0.24 * heavy; // 튀는 정도
  const grav = 2300 + 900 * heavy;
  const wallB = bounce * 0.55; // 벽은 종이 상자가 푹 박히듯 덜 튕김
  const need = 3 + Math.round(heavy * 4); // 큰 상자일수록 여러 번 (3 ~ 7번)
  const paint = () => {
    const s = st.current;
    const h = hit.current;
    // 지금 위를 보는 면이 눌리는 순간만 더 꾹 (dip)
    const side = Math.abs(Math.round(s.r / 90)) % 2 === 1;
    const lx = h.lx * (side ? h.dip : 1);
    const ly = h.ly * (side ? 1 : h.dip);
    if (el.current) el.current.style.transform = `translate(${s.x}px, ${s.y}px) rotate(${s.r + h.tilt}deg) scale(${lx}, ${ly})`;
  };
  useEffect(
    () => () => {
      cancelAnimationFrame(st.current.raf);
      cancelAnimationFrame(burn.current.raf);
    },
    [],
  );
  // 🔥 불씨를 들고 있으면: 마우스가 상자 가까이 오면 불이 붙고, 붙으면 혼자 끝까지 타서 사라짐
  useEffect(() => {
    if (tool !== 'fire' && burn.current.p === 0) return;
    const b = burn.current;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const img = el.current;
      if (!img || b.gone) return;
      const r = img.getBoundingClientRect();
      const near = Math.hypot(PTR.x - (r.left + r.width / 2), PTR.y - (r.top + r.height / 2)) < r.width * 0.55 + 22;
      if (b.p === 0 && !(tool === 'fire' && near)) {
        b.raf = requestAnimationFrame(loop);
        return;
      }
      // 큰 상자는 오래 탐 (2.5 ~ 5초) · 불씨를 대고 있으면 더 빨리
      b.p = Math.min(1, b.p + (dt / (2.5 + 2.5 * heavy)) * (tool === 'fire' && near ? 1.6 : 1));
      const p = b.p;
      const W = r.width;
      // 상자는 원래대로 까맣게 그을림 · 불빛은 주황 · 빨강 테두리 (밤엔 조금 더 넓게만 — 너무 밝으면 타는지 안 보임)
      // 탄 자국 다시 그리기 (0.1초마다만 — 가볍게)
      if (!b.sc) b.sc = newScorches();
      if (now - (b.drawn ?? 0) > 100) {
        b.drawn = now;
        paintChar(img, b.sc, p);
      }
      img.style.filter = `sepia(${Math.min(1, p * 1.2)}) saturate(${1 + p * 1.2}) brightness(${1 - p * 0.45}) contrast(${1 + p * 0.3}) drop-shadow(0 0 calc(${5 + p * 10}px + var(--dark, 0) * 6px) rgba(255, ${Math.round(110 - p * 70)}, 20, ${0.6 + p * 0.3}))`;
      const fade = p > 0.8 ? Math.max(0, 1 - (p - 0.8) / 0.2) : 1;
      img.style.opacity = String(fade);
      // 연기만 조금씩 (탈수록 많이)
      b.acc += (1.5 + 7 * p) * (0.7 + heavy * 0.6) * dt;
      while (b.acc >= 1) {
        b.acc -= 1;
        puff('smoke', r.left + W * (0.2 + Math.random() * 0.6), r.top + r.height * 0.2, W);
      }
      // 불꽃 혀 · 불티: 타는 게 한눈에 보이게 (탈수록 많이)
      b.fl = (b.fl ?? 0) + (4 + 10 * p) * (0.7 + heavy * 0.5) * dt;
      while (b.fl >= 1) {
        b.fl -= 1;
        puff('flame', r.left + W * (0.15 + Math.random() * 0.7), r.top + r.height * (0.35 + Math.random() * 0.4), W);
        if (Math.random() < 0.3) puff('spark', r.left + W * (0.2 + Math.random() * 0.6), r.top + r.height * 0.3, W);
      }
      if (p >= 1) {
        b.gone = true;
        setGone(true);
        return;
      }
      b.raf = requestAnimationFrame(loop);
    };
    b.raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(b.raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool]);
  // 🔨 한 대 = 쾅! 지금 위를 보는 면이 눌림 (굴러서 옆면이 위면 옆면이 찌그러짐) · need 번이면 그 면은 완전히 납작
  const smash = () => {
    const h = hit.current;
    const img = el.current;
    if (!img) return;
    const s = st.current;
    const side = Math.abs(Math.round(s.r / 90)) % 2 === 1;
    const v = side ? h.lx : h.ly; // 위아래로 눌리는 면
    const flat = v <= 0.21;
    const step = 0.8 / need;
    if (!flat) {
      h.n += 1;
      const nv = Math.max(0.2, v - step);
      const w = Math.min(1.35, (side ? h.ly : h.lx) + 0.3 / need);
      if (side) (h.lx = nv), (h.ly = w);
      else (h.ly = nv), (h.lx = w);
      h.tilt = nv <= 0.21 ? 0 : (Math.random() - 0.5) * 12;
    }
    const last = !flat && (side ? h.lx : h.ly) <= 0.21;
    // 꽝 눌렸다가 살짝 튀어 올라오기
    img.style.transition = 'transform 0.06s cubic-bezier(.2,2,.4,1)';
    h.dip = flat ? 0.9 : 0.55;
    paint();
    window.setTimeout(() => {
      img.style.transition = 'transform 0.18s cubic-bezier(.3,1.8,.5,1)';
      h.dip = 1;
      paint();
      window.setTimeout(() => img && (img.style.transition = ''), 200);
    }, 70);
    const k = 1 - Math.min(h.lx, h.ly);
    img.style.filter = `saturate(${1 - k * 0.35}) brightness(${1 - k * 0.15}) contrast(${1 + k * 0.2})`;
    // 화면 흔들림 · 먼지 · 쾅 글자 (큰 상자 · 마지막 한 방은 더 세게)
    const r = img.getBoundingClientRect();
    const amp = (flat ? 2 : 4 + 6 * heavy) * (last ? 1.8 : 1);
    img.closest('.pz-field')?.animate(
      [
        { transform: 'translate(0,0)' },
        { transform: `translate(${-amp}px, ${amp * 0.8}px)` },
        { transform: `translate(${amp * 0.8}px, ${-amp * 0.5}px)` },
        { transform: `translate(${-amp * 0.4}px, ${amp * 0.3}px)` },
        { transform: 'translate(0,0)' },
      ],
      { duration: last ? 320 : 200, easing: 'ease-out' },
    );
    const n = flat ? 3 : last ? 14 : 7;
    for (let i = 0; i < n; i++) puff('dust', r.left + r.width * Math.random(), r.bottom - 3, r.width);
  };
  if (gone) return <img className="pz-box pz-box-gone" src="./plaza/box.png" alt="" draggable={false} style={{ ...style, visibility: 'hidden' }} />;
  const bounds = () => {
    const img = el.current;
    // 벽: 광장 화면 (없으면 보이는 창) · 바닥: 상자 마당 바닥
    const field = img?.closest('.pz-field')?.getBoundingClientRect() ?? { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    const yard = img?.closest('.pz-yard-boxes')?.getBoundingClientRect();
    if (!img) return;
    const r = img.getBoundingClientRect();
    const s = st.current;
    // 지금 보이는 자리 기준 (돌아가 있어도 대충 맞게)
    // 화면 밖으로는 안 나가게: 광장 화면과 보이는 창이 겹치는 곳 안에서만
    const L = Math.max(field.left, 0) + 2;
    const R = Math.min(field.right, window.innerWidth) - 2;
    const T = Math.max(field.top, 0) + 2;
    const B = Math.min(field.bottom, window.innerHeight) - 2;
    s.b = {
      minX: L - r.left + s.x,
      maxX: R - r.right + s.x,
      minY: T - r.top + s.y,
      floor: Math.min(yard ? yard.bottom : B, B) - r.bottom + s.y,
      floorY: Math.min(yard ? yard.bottom : B, B), // 바닥 줄 (화면 좌표) — 돌아가 있어도 지금 보이는 모양으로 닿았는지 봄
    };
  };
  // 화면 밖으로 안 나가게: 돌아가거나 찌그러져 크기가 바뀌어도 지금 보이는 모양 그대로 재서 밀어 넣음
  const keepIn = () => {
    const img = el.current;
    if (!img) return false;
    const s = st.current;
    const r = img.getBoundingClientRect();
    const fr = img.closest('.pz-field')?.getBoundingClientRect();
    const L = Math.max(fr?.left ?? 0, 0) + 2;
    const R = Math.min(fr?.right ?? window.innerWidth, window.innerWidth) - 2;
    const T = Math.max(fr?.top ?? 0, 0) + 2;
    const B = Math.min(fr?.bottom ?? window.innerHeight, window.innerHeight) - 2;
    let hitWall = false;
    if (r.left < L) {
      if (s.vx < 0) (s.vr = -s.vr * 0.3 + s.vy * 0.05), (s.vy *= 0.8);
      (s.x += L - r.left), (s.vx = Math.abs(s.vx) * wallB), (hitWall = true);
    } else if (r.right > R) {
      if (s.vx > 0) (s.vr = -s.vr * 0.3 - s.vy * 0.05), (s.vy *= 0.8);
      (s.x -= r.right - R), (s.vx = -Math.abs(s.vx) * wallB), (hitWall = true);
    }
    if (r.top < T) (s.y += T - r.top), (s.vy = Math.abs(s.vy) * wallB), (s.vr *= 0.5), (hitWall = true);
    else if (r.bottom > B) (s.y -= r.bottom - B), (s.vy = s.vy > 140 ? -s.vy * bounce : 0), (hitWall = true);
    if (hitWall) paint();
    return hitWall;
  };
  const step = (last: number) => (now: number) => {
    const s = st.current;
    const dt = Math.min(0.033, (now - last) / 1000);
    s.vy += grav * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.r += s.vr * dt;
    s.vr *= Math.pow(0.7, dt); // 공기 저항 (조금씩만)
    const { minX, maxX, minY, floorY } = s.b;
    if (s.x < minX) (s.x = minX), (s.vx = Math.abs(s.vx) * wallB), (s.vr = -s.vr * 0.3 + s.vy * 0.05), (s.vy *= 0.8);
    if (s.x > maxX) (s.x = maxX), (s.vx = -Math.abs(s.vx) * wallB), (s.vr = -s.vr * 0.3 - s.vy * 0.05), (s.vy *= 0.8);
    if (s.y < minY) (s.y = minY), (s.vy = Math.abs(s.vy) * wallB), (s.vr *= 0.5);
    // 바닥: 지금 보이는 모양(돌아간 모서리 포함)이 바닥 줄에 닿았는지
    paint();
    let ground = false;
    const rb = el.current?.getBoundingClientRect();
    if (rb && rb.bottom >= floorY - 0.5) {
      s.y -= rb.bottom - floorY;
      ground = true;
      if (s.vy > 140) {
        // 쿵 — 모서리로 떨어지면 기울어진 쪽으로 넘어가고 (돌던 힘은 땅에 닿으며 많이 빠짐), 평평하게 떨어지면 거의 안 돎
        const off = s.r - Math.round(s.r / 90) * 90; // -45 ~ 45 (바닥과 얼마나 비뚤어졌는지)
        s.vy = -s.vy * bounce * (1 - Math.abs(off) / 90); // 모서리로 떨어지면 덜 튐
        s.vx *= 0.72 - 0.15 * heavy;
        s.vr = s.vr * 0.35 + off * 4;
      } else if (s.vy > 0) s.vy = 0;
    }
    if (ground && s.vy === 0) {
      s.vx *= Math.pow(0.004 + 0.02 * (1 - heavy), dt); // 바닥 마찰 (무거우면 빨리 멈춤)
      // 바닥에 닿은 채 비뚤어져 있으면 무게 때문에 가까운 면 쪽으로 넘어감
      const off = s.r - Math.round(s.r / 90) * 90;
      s.vr += -Math.sign(off) * (300 + Math.abs(off) * 40) * dt;
      s.vr *= Math.pow(0.02, dt);
      // 면이 바닥에 닿으면 툭 멈춤
      if (Math.abs(off) < 2 && Math.abs(s.vr) < 120) (s.r -= off), (s.vr = 0);
      else if (Math.sign(off) !== Math.sign(off + s.vr * dt) && Math.abs(off) < 6) (s.r -= off), (s.vr *= -0.15);
    }
    paint();
    keepIn();
    if (ground && s.vy === 0 && Math.abs(s.vx) < 4 && Math.abs(s.vr) < 4 && Math.abs(Math.round(s.r / 90) * 90 - s.r) < 0.5) {
      s.flying = false;
      return;
    }
    s.raf = requestAnimationFrame(step(now));
  };
  return (
    <>
    <img
      ref={el}
      className={`pz-box ${on ? 'on' : ''} ${st.current.flying || drag.current ? 'fly' : ''}`}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onMenu?.(e.clientX, e.clientY);
      }}
      src="./plaza/box.png"
      alt={alt}
      draggable={false}
      style={{ ...style, touchAction: 'none' }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.preventDefault()} // 끌 때 주변 글자가 파랗게 긁히지 않게
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.button !== 0) return; // 오른쪽 클릭은 도구 고르기
        e.preventDefault();
        // 망치 · 불씨를 들고 있어도 끌면 던져짐 (망치는 끌지 않고 누르기만 하면 쾅)
        const s = st.current;
        cancelAnimationFrame(s.raf);
        bounds();
        el.current?.setPointerCapture(e.pointerId);
        el.current?.classList.add('fly');
        drag.current = { px: e.clientX, py: e.clientY, ox: s.x, oy: s.y, moved: false, hist: [{ t: performance.now(), x: s.x, y: s.y }] };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.px;
        const dy = e.clientY - d.py;
        if (!d.moved && Math.hypot(dx, dy) < 6) return;
        d.moved = true;
        const s = st.current;
        s.x = Math.min(s.b.maxX, Math.max(s.b.minX, d.ox + dx));
        s.y = Math.min(s.b.floor, Math.max(s.b.minY, d.oy + dy));
        const t = performance.now();
        d.hist.push({ t, x: s.x, y: s.y });
        while (d.hist.length > 2 && t - d.hist[0].t > 90) d.hist.shift();
        paint();
        keepIn();
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        el.current?.releasePointerCapture(e.pointerId);
        if (!d) return;
        const s = st.current;
        if (!d.moved) {
          if (!s.flying) el.current?.classList.remove('fly');
          if (tool === 'hammer') smash();
          else if (tool === 'hand') onTap();
          return;
        }
        // 던지는 속도: 마지막 0.09초 움직임 · 무거우면 덜 날아감
        const a = d.hist[0];
        const z = d.hist[d.hist.length - 1];
        const dt = Math.max(16, z.t - a.t) / 1000;
        const k = 1 - 0.45 * heavy;
        s.vx = Math.max(-2600, Math.min(2600, ((z.x - a.x) / dt) * k));
        s.vy = Math.max(-2600, Math.min(2600, ((z.y - a.y) / dt) * k));
        s.vr = s.vx * 0.25;
        s.flying = true;
        s.raf = requestAnimationFrame(step(performance.now()));
      }}
      onPointerCancel={() => {
        drag.current = null;
        st.current.raf = requestAnimationFrame(step(performance.now()));
      }}
    />
    </>
  );
}

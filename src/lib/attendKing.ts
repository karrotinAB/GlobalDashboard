// 🏆 이번달 개근왕: 이번 달 1일부터 오늘까지 근무 '시간' 합이 제일 많은 사람
//   시간 = 출근 ~ 퇴근 − 점심 1시간 (12~13시) (시차 · 반차 · 외출은 adjustLeave 로 빼고 계산) · 오늘 아직 근무 중이면 지금까지만
//   출장은 출근으로 안 침 · 연차 · 휴가 등 출근 기록이 없는 날도 0
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE, useStore } from '../data/store';
import { adjustLeave } from './mem';
import type { MemAttendance } from '../types';

const toMin = (s: string) => {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + (m || 0);
};
const pad = (n: number) => String(n).padStart(2, '0');
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** 이번 달 공용 근태함 (창을 열 때만 읽음 — 평소엔 최근 7일만 받음) */
export function useMonthAttendance(open: boolean): MemAttendance[] | null {
  const { data } = useStore();
  const [list, setList] = useState<MemAttendance[] | null>(null);
  const now = new Date();
  const from = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
  useEffect(() => {
    if (!open) return;
    if (DATA_MODE === 'local') return;
    return onSnapshot(
      query(collection(db, 'memAttendance'), where('date', '>=', from)),
      (snap) => setList(snap.docs.map((d) => ({ ...(d.data() as MemAttendance), id: d.id }))),
      () => setList([]),
    );
  }, [open, from]);
  if (DATA_MODE === 'local') return data.memAttendance.filter((a) => a.date >= from);
  return list;
}

/** 하루 근무 분 (출장 · 기록 없음 = 0) */
export function workMinutes(r: MemAttendance, today: string, nowMin: number): number {
  if (/출장/.test(`${r.status} ${r.period ?? ''}`)) return 0;
  const a = adjustLeave(r);
  if (!a.start) return 0;
  const s = toMin(a.start);
  let e = a.end ? toMin(a.end) : s;
  if (r.date === today && !/퇴근/.test(r.status)) e = Math.min(e, nowMin); // 오늘 아직 근무 중
  if (r.date > today) return 0;
  // 점심시간 12:00 ~ 13:00 은 빼기 (그 시간에 근무 중이었던 만큼만 — 반차 · 오후 출근이면 덜 빠짐)
  const lunch = Math.max(0, Math.min(e, 13 * 60) - Math.max(s, 12 * 60));
  return Math.max(0, e - s - lunch);
}

export interface KingRow {
  key: string;
  label: string;
  minutes: number;
  days: number;
}
/** 사람별 합 (names: 그 사람으로 볼 mem 이름들) · 많은 순 */
export function rankKings(recs: MemAttendance[], people: { key: string; label: string; names: string[] }[], now = new Date()): KingRow[] {
  const today = isoDay(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return people
    .map((p) => {
      const names = new Set(p.names.map((x) => x.trim()).filter(Boolean));
      const byDate = new Map<string, number>(); // 같은 날 이름이 둘로 잡혀도 한 번만 (큰 쪽)
      for (const r of recs) if (names.has(r.name)) byDate.set(r.date, Math.max(byDate.get(r.date) ?? 0, workMinutes(r, today, nowMin)));
      const vals = [...byDate.values()];
      return { key: p.key, label: p.label, minutes: vals.reduce((a, b) => a + b, 0), days: vals.filter((v) => v > 0).length };
    })
    .filter((x) => x.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes || b.days - a.days);
}
export interface DayWork {
  date: string;
  minutes: number;
  start?: string;
  end?: string;
  label?: string; // 출장 · 연차 · 시차 … (근무 시간이 0 이거나 시차 · 반차가 있는 날)
}
/** 한 사람의 이번 달 날짜별 기록 */
export function dayDetails(recs: MemAttendance[], names: string[], now = new Date()): Map<string, DayWork> {
  const today = isoDay(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const set = new Set(names.map((x) => x.trim()).filter(Boolean));
  const out = new Map<string, DayWork>();
  for (const r of recs) {
    if (!set.has(r.name) || r.date > today) continue;
    const min = workMinutes(r, today, nowMin);
    const prev = out.get(r.date);
    if (prev && prev.minutes >= min) continue;
    const a = adjustLeave(r);
    const txt = `${r.status} ${r.period ?? ''}`;
    const label = /출장/.test(txt) ? '출장' : /훈련/.test(txt) ? '훈련' : /반차/.test(txt) ? '반차' : /시차/.test(txt) ? '시차' : /외출/.test(txt) ? '외출' : /연차|휴가|병가|경조/.test(txt) ? '휴가' : !min && r.status !== '근무' && !/퇴근/.test(r.status) ? r.status : undefined;
    out.set(r.date, { date: r.date, minutes: min, start: min ? a.start : undefined, end: min ? (r.date === today && !/퇴근/.test(r.status) ? undefined : a.end) : undefined, label });
  }
  return out;
}
export const fmtHours = (min: number) => `${Math.floor(min / 60)}시간${min % 60 ? ` ${min % 60}분` : ''}`;

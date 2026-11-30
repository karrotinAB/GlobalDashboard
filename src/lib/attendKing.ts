// 🏆 이번달 개근왕: 이번 달 1일부터 오늘까지 근무 '시간' 합이 제일 많은 사람
//   시간 = 출근 ~ 퇴근 (시차 · 반차 · 외출은 adjustLeave 로 빼고 계산) · 오늘 아직 근무 중이면 지금까지만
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
  return Math.max(0, e - s);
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
export const fmtHours = (min: number) => `${Math.floor(min / 60)}시간${min % 60 ? ` ${min % 60}분` : ''}`;

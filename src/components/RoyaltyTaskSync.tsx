// 로열티 업체: 매달 1일이 낀 주의 월요일부터 (~7일까지) 주간 할일 'N월 로열티 받기' 를 한 번 만듦 (N = 1일 기준 지난달 — 지난달 판매분 로열티)
//   예: 12/1 이 화요일이면 11/30(월) 주간 할일에 '11월 로열티 받기' 가 들어감 · 마감 12/7
//   조 대시보드에서만 (팀장님 · 이사님 개인 공간 · IT팀 · 무역사무는 안 만듦) · 한 번 만든 건 지워도 다시 안 만듦 (config 'royaltyTasks')
//   로열티 시작한 달(royaltyFrom) 전 달 것은 안 만듦 · 구분 '그외' 업체는 안 만듦
import { useEffect, useRef } from 'react';
import { useAccess } from './AuthGate';
import { useStore } from '../data/store';
import { TEAMS } from '../lib/team';
import { today } from '../lib/date';
import type { Task } from '../types';

export default function RoyaltyTaskSync() {
  const { role, viewTeam, auditor } = useAccess();
  const { data, save, loading } = useStore();
  const busy = useRef(new Set<string>());
  const on = !auditor && (role === 'admin' || role === 'member' || role === null) && (TEAMS as readonly string[]).includes(viewTeam);
  useEffect(() => {
    if (!on || loading) return;
    const t = today(); // YYYY-MM-DD
    const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const now = new Date(`${t}T00:00:00`);
    // 이번 달 1일 · 다음 달 1일 중 '그 1일이 낀 주 월요일 ~ 7일' 안에 오늘이 드는 것
    const firsts = [new Date(now.getFullYear(), now.getMonth(), 1), new Date(now.getFullYear(), now.getMonth() + 1, 1)];
    const hit = firsts
      .map((f) => {
        const mon = new Date(f);
        mon.setDate(f.getDate() - ((f.getDay() + 6) % 7)); // 그 주 월요일
        return { f, from: iso(mon), to: iso(new Date(f.getFullYear(), f.getMonth(), 7)) };
      })
      .find((w) => t >= w.from && t <= w.to);
    if (!hit) return;
    const y = hit.f.getFullYear();
    const m = hit.f.getMonth() + 1;
    const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; // 1일 기준 지난달
    const label = `${Number(prev.slice(5))}월 로열티 받기`;
    const cfg = data.config.find((c) => c.id === 'royaltyTasks');
    const handled = new Set(cfg?.royaltyKeys ?? []);
    let order = Math.max(0, ...data.tasks.map((x) => x.order));
    const newly: string[] = [];
    for (const c of data.companies) {
      if (c.team || !c.royalty || c.kind === 'other') continue; // 우리 조 업체만
      if (c.royaltyFrom && prev < c.royaltyFrom) continue; // 로열티 시작 전 달
      const key = `${c.id}_${prev}`;
      const id = `ry_${key}`; // 정해진 id: 여러 기기에서 동시에 만들어도 하나로
      if (handled.has(key) || busy.current.has(key) || data.tasks.some((x) => x.id === id)) continue;
      busy.current.add(key);
      newly.push(key);
      const task: Task = {
        id,
        companyId: c.id,
        title: label,
        assigneeIds: [],
        done: false,
        dueDate: hit.to, // 그 달 7일까지
        order: ++order,
        createdAt: hit.from, // 1일이 낀 주 월요일부터 주간 할일에 보임
      };
      save('tasks', task);
    }
    if (newly.length) save('config', { ...(cfg ?? { id: 'royaltyTasks' }), royaltyKeys: [...new Set([...handled, ...newly])] });
  }, [on, loading, data.companies, data.tasks, data.config, save]);
  return null;
}

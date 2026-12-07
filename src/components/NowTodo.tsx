// 홈 › ✅ 지금 할일 (관리자만 · 만드는 중): 우리 조 진행중 주문을 묶음별로 → 주문마다 '지금 해야 할 다음 단계'
//   다음 단계 (1차): 주문 관리 단계(실주문 → ERP 등록 → 입고처리 → 인보이스 → 출고) 중 아직 안 된 첫 단계
//   — 출고 관리 단계 · 날짜 기한 · 패킹 상태 등은 로직을 같이 정한 뒤 여기에 더함 (nextStepOf 하나만 고치면 됨)
import { useMemo, type CSSProperties } from 'react';
import { useLookups, useStore } from '../data/store';
import { isOrderDone, ORDER_STEPS, type Order } from '../types';

const dot = (s?: string) => (s ? `${Number(s.slice(5, 7))}.${Number(s.slice(8, 10))}` : '');

/** 이 주문에서 지금 해야 할 다음 단계 (없으면 null) */
export function nextStepOf(o: Order): { key: string; label: string } | null {
  const s = ORDER_STEPS.find((st) => !o[st.key]);
  return s ? { key: s.key, label: s.label } : null;
}

type Group = { key: string; name: string; color?: string; companyId?: string | null; orders: Order[]; first: string };

export default function NowTodo() {
  const { data } = useStore();
  const { companyById } = useLookups();
  const groups = useMemo(() => {
    const m = new Map<string, Group>();
    for (const o of data.orders) {
      if (isOrderDone(o)) continue;
      const key = o.bundle ? `b:${o.bundle.id}` : `o:${o.id}`;
      const g = m.get(key) ?? { key, name: o.bundle ? o.bundle.name || '묶음' : o.name, color: o.bundle?.color, companyId: o.companyId, orders: [], first: '' };
      g.orders.push(o);
      const d = String(o.orderDate ?? o.createdAt ?? '');
      if (!g.first || (d && d < g.first)) g.first = d;
      m.set(key, g);
    }
    // 오래된 주문부터 (먼저 들어온 게 먼저 끝나야 하니까)
    return [...m.values()].sort((a, b) => a.first.localeCompare(b.first));
  }, [data.orders]);

  return (
    <section className="section now-todo">
      <div className="section-head">
        <h2>✅ 지금 할일</h2>
        <span className="muted small">
          우리 조 진행중 주문 · 묶음별 · 주문마다 다음 단계 <span className="tag gray small">관리자만 · 만드는 중</span>
        </span>
      </div>
      {!groups.length ? (
        <p className="muted small">진행중 주문이 없어요.</p>
      ) : (
        <div className="nt-grid">
          {groups.map((g) => {
            const c = companyById.get(g.companyId ?? '');
            return (
              <div key={g.key} className="nt-card" style={{ '--c': g.color || c?.color || '#8c2f3c' } as CSSProperties}>
                <div className="nt-head">
                  <span className="dot" style={{ background: c?.color ?? '#999' }} />
                  <b className="nt-name">{g.key.startsWith('b:') ? `📦 ${g.name}` : g.name}</b>
                  <span className="muted small nt-co">{(c?.name ?? '').replace(/\s*\(.*\)\s*$/, '')}</span>
                </div>
                <ul className="nt-orders">
                  {g.orders.map((o) => {
                    const next = nextStepOf(o);
                    return (
                      <li key={o.id}>
                        <a href={`#/orders?c=${o.companyId ?? ''}&o=${o.id}`} title="주문 관리에서 보기">
                          <span className="nt-o-name">{o.name}</span>
                          {o.orderDate && <span className="muted small"> {dot(o.orderDate)}</span>}
                        </a>
                        <span className={`nt-next ${next ? '' : 'done'}`}>{next ? `→ ${next.label}` : '다음 단계 없음'}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';

type Row = { id: string; at: string; team: string; by: string; email?: string; what: string[]; bundle?: string | null; orders?: string[] };
const DAYS = [1, 3, 7, 30, 180];

/** 📜 주문 변경 기록 (관리자만): 누가 언제 어느 주문의 체크 · 날짜 · 승인을 바꿨는지 — 서버가 남김 (180일 보관) */
export default function OrderLogView() {
  const [days, setDays] = useState(7);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState('');
  const [team, setTeam] = useState('');
  const [q, setQ] = useState('');
  const [n, setN] = useState(0);
  useEffect(() => {
    if (DATA_MODE === 'local') return setRows([]);
    setRows(null);
    setErr('');
    const since = new Date(Date.now() - days * 86400000).toISOString();
    getDocs(query(collection(db, 'orderLog'), where('at', '>=', since), orderBy('at', 'desc'), limit(2000)))
      .then((s) => setRows(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Row, 'id'>) }))))
      .catch((e) => setErr((e as Error).message));
  }, [days, n]);
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => (!team || r.team === team) && (!k || [r.by, r.email, r.bundle, ...(r.orders ?? []), ...r.what].some((x) => (x ?? '').toLowerCase().includes(k))));
  }, [rows, team, q]);
  const when = (iso: string) => new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  return (
    <section className="card olog">
      <h2>📜 주문 변경 기록</h2>
      <p className="muted small">
        1·2·3조 주문의 단계 체크(실주문 · ERP · 입고 · 인보이스 · 관리부출고 · 완료), 출고 관리 단계(외화정리 · 배차 · ON BOARD …), 날짜 · 승인 · 금액 · 묶음 · 삭제를 누가 언제 바꿨는지 서버가 남겨요. 관리자만 보여요 · 180일 보관 · 기록은 이 기능을 켠 뒤부터예요.
      </p>
      <div className="olog-bar">
        <div className="seg">
          {DAYS.map((d) => (
            <button key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>
              {d === 1 ? '오늘·어제' : `${d}일`}
            </button>
          ))}
        </div>
        <select value={team} onChange={(e) => setTeam(e.target.value)}>
          <option value="">모든 조</option>
          <option value="1">1조</option>
          <option value="2">2조</option>
          <option value="3">3조</option>
        </select>
        <input className="olog-q" placeholder="🔍 사람 · 주문 · 묶음 · 내용 (예: 관리부출고)" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="ghost small" onClick={() => setN((x) => x + 1)}>
          🔄 새로 보기
        </button>
      </div>
      {err && <p className="error small">못 불러왔어요: {err}</p>}
      {rows === null && !err && <p className="muted small">불러오는 중…</p>}
      {rows && (
        <div className="olog-wrap">
          <table className="olog-t">
            <thead>
              <tr>
                <th>언제</th>
                <th>조</th>
                <th>누가</th>
                <th>주문 · 묶음</th>
                <th>무엇을</th>
              </tr>
            </thead>
            <tbody>
              {!shown.length && (
                <tr>
                  <td colSpan={5} className="muted c">
                    기록 없음
                  </td>
                </tr>
              )}
              {shown.map((r) => (
                <tr key={r.id}>
                  <td className="nw">{when(r.at)}</td>
                  <td className="nw">{r.team}조</td>
                  <td className="nw" title={r.email}>
                    {r.by}
                  </td>
                  <td title={(r.orders ?? []).join('\n')}>
                    {r.bundle ? <b>📦 {r.bundle}</b> : null}
                    {r.bundle ? ` · 주문 ${(r.orders ?? []).length}개` : (r.orders ?? [])[0]}
                  </td>
                  <td>{r.what.join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

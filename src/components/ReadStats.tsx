// 📊 읽기 측정 보기 (관리자 설정): readStats/{날짜} — 사이트가 모은 어림값 (lib/readMeter)
//   누르면 그날 문서 1개만 읽음
import { useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';
import { usePeople } from './AddressBook';
import { IT_SPACE, isPersonal } from '../lib/team';
import { ROLE_NAME } from './AuthGate';

type Stat = Record<string, number>;
const kstDay = (back = 0) => new Date(Date.now() + 9 * 3600000 - back * 86400000).toISOString().slice(0, 10);

export default function ReadStats() {
  const [day, setDay] = useState(kstDay());
  const [st, setSt] = useState<Stat | null | 'none'>(null);
  const [busy, setBusy] = useState(false);
  const { roles } = usePeople(true);
  // s_ 키 = 그 화면(조 · 무역사무 · 개인 대시보드)에서 읽은 양 → 사람이 알아볼 이름으로
  const spaceName = (k: string) => {
    if (k === 'trade') return '무역사무';
    if (k === IT_SPACE) return 'IT팀 (검토용)';
    if (/^\d+$/.test(k)) return `${k}조`;
    if (isPersonal(k)) {
      const r = (roles ?? []).find((x) => x.space === k);
      return r ? `${r.name || r.email.split('@')[0]} 개인 대시보드${ROLE_NAME[r.role] ? ` (${ROLE_NAME[r.role]})` : ''}` : `개인 대시보드 (${k})`;
    }
    return k;
  };
  const load = async (d = day) => {
    setBusy(true);
    try {
      const s = await getDoc(doc(db, 'readStats', d));
      setSt(s.exists() ? (s.data() as Stat) : 'none');
    } catch (e) {
      setSt(null);
      alert(`못 읽었어요: ${(e as Error).message} (deploy.bat 을 돌렸는지 확인)`);
    } finally {
      setBusy(false);
    }
  };
  if (DATA_MODE === 'local') return null;
  const rows = (pre: string) =>
    st && st !== 'none'
      ? Object.entries(st)
          .filter(([k]) => k.startsWith(pre))
          .map(([k, v]) => [k.slice(pre.length), v] as const)
          .sort((a, b) => b[1] - a[1])
      : [];
  const hours = st && st !== 'none' ? Array.from({ length: 24 }, (_, h) => st[`h${String(h).padStart(2, '0')}`] ?? 0) : [];
  // 서버 작업 (functions/meter.js): vtotal · vhHH · v_작업
  const vhours = st && st !== 'none' ? Array.from({ length: 24 }, (_, h) => st[`vh${String(h).padStart(2, '0')}`] ?? 0) : [];
  const max = Math.max(1, ...hours.map((v, i) => v + (vhours[i] ?? 0)));
  return (
    <section className="card">
      <h2>
        📊 사이트 읽기 측정 <span className="tag gray">관리자만 보이는 칸</span>
      </h2>
      <p className="muted small">
        사이트(브라우저)가 Firestore 에서 읽은 양을 컬렉션 · 시간 · 조별로 모아요. 30분 넘게 닫아 뒀다 다시 열면 그 컬렉션을 전부 다시 읽은 것으로 세요 (Firestore 계산 방식과 같게 · 어림값). 서버 작업은 따로 (정해진 시간에 도는 작업별) 세요. 콘솔 · 문서 하나씩 읽기는 안 들어가요.
      </p>
      <div className="btn-row">
        <input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        <button className="primary" disabled={busy} onClick={() => void load()}>
          {busy ? '불러오는 중…' : '보기'}
        </button>
        <button onClick={() => (setDay(kstDay(1)), void load(kstDay(1)))}>어제</button>
      </div>
      {st === 'none' && <p className="muted small">이 날은 아직 모은 게 없어요.</p>}
      {st && st !== 'none' && (
        <div className="rs-wrap">
          <p>
            합계 <b>{((st.total ?? 0) + (st.vtotal ?? 0)).toLocaleString()}</b> 읽기 = <span className="rs-k site">사이트 {(st.total ?? 0).toLocaleString()}</span> + <span className="rs-k srv">서버 작업 {(st.vtotal ?? 0).toLocaleString()}</span> · 사이트 연 횟수 <b>{(st.opens ?? 0).toLocaleString()}</b>
          </p>
          {!st.vtotal && <p className="muted small">서버 작업 읽기는 deploy.bat 을 돌린 뒤부터 모여요.</p>}
          <div className="rs-hours" title="시간별 (한국 시간)">
            {hours.map((v, h) => (
              <span key={h} className="rs-h" title={`${h}시: 사이트 ${v.toLocaleString()} · 서버 ${(vhours[h] ?? 0).toLocaleString()}`}>
                <i className="srv" style={{ height: `${((vhours[h] ?? 0) / max) * 100}%` }} />
                <i style={{ height: `${(v / max) * 100}%` }} />
                <em>{h % 3 === 0 ? h : ''}</em>
              </span>
            ))}
          </div>
          <div className="rs-cols">
            <table className="settings-table">
              <thead>
                <tr>
                  <th>컬렉션</th>
                  <th>읽기</th>
                </tr>
              </thead>
              <tbody>
                {rows('c_').map(([k, v]) => (
                  <tr key={k}>
                    <td>{k}</td>
                    <td>{v.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="settings-table">
              <thead>
                <tr>
                  <th>서버 작업</th>
                  <th>읽기</th>
                </tr>
              </thead>
              <tbody>
                {rows('v_').map(([k, v]) => (
                  <tr key={k}>
                    <td>{k}</td>
                    <td>{v.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="settings-table">
              <thead>
                <tr>
                  <th>어느 화면 (조 · 개인 대시보드)</th>
                  <th>읽기</th>
                </tr>
              </thead>
              <tbody>
                {rows('s_').map(([k, v]) => (
                  <tr key={k}>
                    <td title={k}>{spaceName(k)}</td>
                    <td>{v.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

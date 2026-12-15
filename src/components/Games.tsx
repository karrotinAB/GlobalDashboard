// 광장 게시판 › 🎮 게임: 메뉴판 → 🎡 돌림판 · 🪜 사다리게임 (각자 캐릭터가 타고 내려감) · 🎁 당첨뽑기
//   주제 · 이름 넣고 창 안에서 바로 · 결과는 '🔗 결과 공유하기' 로 링크를 만들면 받은 사람이 같은 화면을 다시 봄
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useStore } from '../data/store';
import { characterSrc, charOf, DEFAULT_CHARS } from './ui';
import { useAccess } from './AuthGate';
import { useNameOf } from './AddressBook';
import AudiencePicker from './AudiencePicker';
import { uid } from '../lib/date';
import { audienceLabel, canSee, type Audience } from '../lib/audience';
import Tele, { useTeleTurns } from './Tele';
import { saveGameShare, shareLink, useGameShare, type DrawData, type GameShare, type LadderData, type WheelData } from '../lib/gameShare';

type Game = 'wheel' | 'ladder' | 'draw' | 'tele';
const MENU: { key: Game; icon: string; title: string; desc: string; color: string }[] = [
  { key: 'wheel', icon: '🎡', title: '돌림판', desc: '이름이나 메뉴를 넣고 돌려요', color: '#e5a43a' },
  { key: 'ladder', icon: '🪜', title: '사다리게임', desc: '각자 캐릭터가 사다리를 타고 내려가요', color: '#3f7d5a' },
  { key: 'draw', icon: '🎁', title: '당첨뽑기', desc: '몇 명을 뽑을지 정하고 뽑아요', color: '#8c2f3c' },
  { key: 'tele', icon: '🎨', title: '텔레스트레이션', desc: '그림 이어 그리고 마지막 사람이 맞혀요', color: '#3f6fb8' },
];
const COLORS = ['#f6c94e', '#f08a82', '#8fc7a8', '#8eb6e8', '#c7a3e6', '#f2a65a', '#9ad0d6', '#e8a0c3', '#b9d77a', '#d7b98c'];
const shuffle = <T,>(a: T[]) => {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
};

/** 이름 넣기: 쉼표 · 줄바꿈으로 여러 명 · 우리 조 불러오기 */
function NamesInput({ names, setNames, placeholder = '이름 (쉼표 · Enter 로 여러 명)' }: { names: string[]; setNames: (n: string[]) => void; placeholder?: string }) {
  const { data } = useStore();
  const [text, setText] = useState('');
  const add = (raw: string) => {
    const more = raw.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
    if (more.length) setNames([...names, ...more]);
    setText('');
  };
  return (
    <div className="gm-names">
      <div className="gm-chips">
        {names.map((n, i) => (
          <span key={`${n}-${i}`} className="gm-chip">
            {n}
            <button onClick={() => setNames(names.filter((_, j) => j !== i))} aria-label={`${n} 빼기`}>
              ✕
            </button>
          </span>
        ))}
      </div>
      <div className="gm-add">
        <input value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && (e.preventDefault(), add(text))} onBlur={() => text.trim() && add(text)} />
        <button className="small" onClick={() => add(text)} disabled={!text.trim()}>
          넣기
        </button>
        {data.members.length > 0 && (
          <button className="link small" onClick={() => setNames([...names, ...data.members.map((m) => m.name).filter((n) => !names.includes(n))])}>
            우리 조 불러오기
          </button>
        )}
        {names.length > 0 && (
          <button className="link small" onClick={() => setNames([])}>
            다 지우기
          </button>
        )}
      </div>
    </div>
  );
}

/** 🔗 결과 공유하기: 볼 사람 고르고 → 링크 (받는 사람에게 알림도 감) */
function ShareBox({ topic, make }: { topic: string; make: () => Pick<GameShare, 'game' | 'data'> }) {
  const access = useAccess();
  const nameOf = useNameOf();
  const [open, setOpen] = useState(false);
  const [aud, setAud] = useState<Audience>({ all: true });
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const share = async () => {
    setBusy(true);
    try {
      const id = uid();
      const audience = aud.all !== false || !(aud.groups?.length || aud.people?.length) ? undefined : { groups: aud.groups ?? [], people: aud.people ?? [] };
      await saveGameShare({
        id,
        topic: topic.trim(),
        ...make(),
        ...(audience ? { audience } : {}),
        authorEmail: access.email || undefined,
        authorName: access.accountName || nameOf(access.email) || undefined,
        createdAt: new Date().toISOString(),
      } as GameShare);
      setLink(shareLink(id));
    } catch (e) {
      alert(`공유하지 못했어요: ${(e as Error).message}\n(서버 규칙을 새로 올렸는지 확인해 주세요 — deploy.bat)`);
    } finally {
      setBusy(false);
    }
  };
  const copy = () => {
    if (!link) return;
    void navigator.clipboard?.writeText(link).then(() => (setCopied(true), window.setTimeout(() => setCopied(false), 1500)));
  };
  if (link)
    return (
      <div className="gm-share done">
        <span className="small">🔗 공유했어요 · {audienceLabel(aud.all !== false ? undefined : aud)} 에게 알림이 가요</span>
        <div className="gm-share-link">
          <input readOnly value={link} onFocus={(e) => e.target.select()} />
          <button className="small" onClick={copy}>
            {copied ? '복사됨 ✓' : '📋 복사'}
          </button>
        </div>
      </div>
    );
  if (!open)
    return (
      <div className="gm-act">
        <button className="small" onClick={() => setOpen(true)}>
          🔗 결과 공유하기
        </button>
      </div>
    );
  return (
    <div className="gm-share">
      <AudiencePicker value={aud} onChange={setAud} />
      <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
        <button className="small" onClick={() => setOpen(false)}>
          취소
        </button>
        <button className="primary small" disabled={busy} onClick={() => void share()}>
          {busy ? '만드는 중…' : '공유 링크 만들기'}
        </button>
      </div>
    </div>
  );
}

/** 🎡 돌림판 (share: 공유받은 결과를 다시 보기) */
function Wheel({ share }: { share?: { topic: string; data: WheelData } }) {
  const [topic, setTopic] = useState(share?.topic ?? '');
  const [items, setItems] = useState<string[]>(share?.data.items ?? []);
  const [rot, setRot] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [picked, setPicked] = useState(-1);
  const n = items.length;
  const spin = () => {
    if (n < 2 || spinning) return;
    const pick = share ? share.data.pick : Math.floor(Math.random() * n);
    setPicked(pick);
    const slice = 360 / n;
    // 위쪽 화살표(0°)에 pick 칸 가운데가 오게: 칸 i 의 가운데 = (i + 0.5) * slice
    const target = 360 * 6 + (360 - (pick + 0.5) * slice) + (Math.random() - 0.5) * slice * 0.6;
    const next = rot - (rot % 360) + target;
    setResult(null);
    setSpinning(true);
    setRot(next);
    window.setTimeout(() => {
      setSpinning(false);
      setResult(items[pick]);
    }, 4200);
  };
  // 공유받은 결과: 열면 바로 돌아감
  useEffect(() => {
    if (!share) return;
    const t = window.setTimeout(spin, 500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const R = 140;
  const arc = (i: number) => {
    const a0 = ((i * 360) / n - 90) * (Math.PI / 180);
    const a1 = (((i + 1) * 360) / n - 90) * (Math.PI / 180);
    const large = 360 / n > 180 ? 1 : 0;
    return `M0 0 L${R * Math.cos(a0)} ${R * Math.sin(a0)} A${R} ${R} 0 ${large} 1 ${R * Math.cos(a1)} ${R * Math.sin(a1)} Z`;
  };
  return (
    <div className="gm-wrap">
      {share ? (
        share.topic && <div className="gm-topic ro">{share.topic}</div>
      ) : (
        <>
          <input className="gm-topic" placeholder="주제 (예: 오늘 커피 쏘는 사람)" value={topic} onChange={(e) => setTopic(e.target.value)} />
          <NamesInput names={items} setNames={(x) => (setItems(x), setResult(null))} placeholder="이름 · 메뉴 (쉼표 · Enter 로 여러 개)" />
        </>
      )}
      <div className="gm-wheel-box">
        <div className="gm-pointer">▼</div>
        <svg viewBox="-150 -150 300 300" className="gm-wheel" style={{ transform: `rotate(${rot}deg)`, transition: spinning ? 'transform 4.2s cubic-bezier(0.17, 0.67, 0.12, 1)' : 'none' }}>
          {n === 0 && <circle r={R} fill="#f3ece8" />}
          {n === 1 && <circle r={R} fill={COLORS[0]} />}
          {n >= 2 && items.map((_, i) => <path key={i} d={arc(i)} fill={COLORS[i % COLORS.length]} stroke="#fff" strokeWidth="2" />)}
          {items.map((it, i) => {
            const a = ((i + 0.5) * 360) / Math.max(1, n) - 90;
            return (
              <text key={`t${i}`} transform={`rotate(${a}) translate(${R * 0.6} 0) rotate(${a > 90 && a < 270 ? 180 : 0})`} textAnchor="middle" dominantBaseline="middle" className="gm-wheel-text">
                {it.length > 7 ? `${it.slice(0, 7)}…` : it}
              </text>
            );
          })}
          <circle r="18" fill="#fff" stroke="#3b2626" strokeWidth="3" />
        </svg>
      </div>
      <div className="gm-act">
        <button className="primary big" disabled={n < 2 || spinning} onClick={spin}>
          {spinning ? '돌아가는 중…' : share ? '▶ 다시 보기' : '🎡 돌리기'}
        </button>
        {n < 2 && <span className="muted small">두 개 이상 넣어 주세요</span>}
      </div>
      {result && (
        <div className="gm-result">
          {topic ? <span className="muted">{topic}</span> : null}
          <b>🎉 {result}</b>
        </div>
      )}
      {result && !share && <ShareBox key={`${picked}-${rot}`} topic={topic} make={() => ({ game: 'wheel', data: { items, pick: picked } })} />}
    </div>
  );
}

/** 🪜 사다리게임: 위 = 사람 (캐릭터) · 아래 = 결과 · 가로줄은 무작위 · 시작하면 캐릭터가 차례로 타고 내려감 */
function Ladder({ share }: { share?: { topic: string; data: LadderData } }) {
  const { data } = useStore();
  const [topic, setTopic] = useState(share?.topic ?? '');
  const [names, setNames] = useState<string[]>(share?.data.names ?? []);
  const [outs, setOuts] = useState<string[]>(share?.data.results ?? []);
  const [seed, setSeed] = useState(0);
  const [run, setRun] = useState<{ start: number; t0: number; idx: number } | null>(null);
  const [done, setDone] = useState<number[]>([]); // 다 내려간 사람 (시작 칸)
  const [now, setNow] = useState(0);
  const n = names.length;
  // 결과 칸 수를 사람 수에 맞춤 (기본: 당첨 1 · 나머지 꽝)
  const results = Array.from({ length: n }, (_, i) => outs[i] ?? (i === 0 ? '당첨' : '꽝'));
  const ROWS = 12;
  const rungs = useMemo(() => {
    void seed;
    if (share) return share.data.rungs.map((row) => [...row].map((c) => c === '1'));
    // rows × (n-1): 같은 높이에서 옆 칸과 붙은 가로줄은 안 만듦
    const r: boolean[][] = [];
    for (let y = 0; y < ROWS; y++) {
      const row: boolean[] = [];
      for (let c = 0; c < n - 1; c++) row.push(!row[c - 1] && Math.random() < 0.42);
      r.push(row);
    }
    return r;
  }, [n, seed]);
  // 시작 칸 → 지나가는 점들 · 도착 칸
  const pathOf = (start: number) => {
    let c = start;
    const pts: { c: number; y: number }[] = [{ c, y: -1 }];
    for (let y = 0; y < ROWS; y++) {
      pts.push({ c, y });
      if (rungs[y][c]) c += 1;
      else if (c > 0 && rungs[y][c - 1]) c -= 1;
      pts.push({ c, y });
    }
    pts.push({ c, y: ROWS });
    return { pts, end: c };
  };
  const W = Math.max(320, n * 80);
  const H = 360;
  const colX = (c: number) => (W / n) * (c + 0.5);
  const rowY = (y: number) => 40 + ((H - 80) / (ROWS + 1)) * (y + 1);
  const charFor = (name: string, i: number) => {
    if (share?.data.chars[i]) return share.data.chars[i];
    const m = data.members.find((x) => x.name === name);
    return m ? charOf(m) : DEFAULT_CHARS[(i * 5 + 2) % DEFAULT_CHARS.length];
  };
  // 애니메이션: 한 사람씩
  const raf = useRef(0);
  useEffect(() => {
    if (!run) return;
    const tick = () => {
      setNow(performance.now());
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [run]);
  const DUR = 2600;
  useEffect(() => {
    if (!run || now - run.t0 < DUR) return;
    const nextDone = [...done, run.start];
    setDone(nextDone);
    const rest = Array.from({ length: n }, (_, i) => i).filter((i) => !nextDone.includes(i));
    setRun(rest.length ? { start: rest[0], t0: performance.now(), idx: run.idx + 1 } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);
  const start = () => {
    if (n < 2) return;
    setDone([]);
    setRun({ start: 0, t0: performance.now(), idx: 0 });
  };
  const posAt = (start: number, prog: number) => {
    const pts = pathOf(start).pts.map((p) => ({ x: colX(p.c), y: p.y < 0 ? 30 : p.y >= ROWS ? H - 40 : rowY(p.y) }));
    const seg = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
    const total = seg.reduce((a, b) => a + b, 0);
    let d = prog * total;
    for (let i = 0; i < seg.length; i++) {
      if (d <= seg[i]) {
        const k = seg[i] ? d / seg[i] : 0;
        return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * k, y: pts[i].y + (pts[i + 1].y - pts[i].y) * k, trail: [...pts.slice(0, i + 1), { x: pts[i].x + (pts[i + 1].x - pts[i].x) * k, y: pts[i].y + (pts[i + 1].y - pts[i].y) * k }] };
      }
      d -= seg[i];
    }
    return { ...pts[pts.length - 1], trail: pts };
  };
  const running = !!run;
  // 공유받은 결과: 열면 바로 내려감
  useEffect(() => {
    if (!share) return;
    const t = window.setTimeout(start, 500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="gm-wrap">
      {share ? (
        share.topic && <div className="gm-topic ro">{share.topic}</div>
      ) : (
        <>
          <input className="gm-topic" placeholder="주제 (예: 이번 주 간식 당번)" value={topic} onChange={(e) => setTopic(e.target.value)} />
          <NamesInput names={names} setNames={(x) => (setNames(x), setDone([]), setRun(null))} />
        </>
      )}
      {n >= 2 && !share && (
        <div className="gm-outs small">
          <span className="muted">아래 결과</span>
          {results.map((r, i) => (
            <input key={i} value={r} onChange={(e) => setOuts(results.map((x, j) => (j === i ? e.target.value : x)))} />
          ))}
        </div>
      )}
      {n >= 2 ? (
        <div className="gm-ladder-scroll">
          <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="gm-ladder">
            {/* 세로줄 */}
            {names.map((_, c) => (
              <line key={c} x1={colX(c)} y1={30} x2={colX(c)} y2={H - 40} stroke="#7a5a3a" strokeWidth="4" strokeLinecap="round" />
            ))}
            {/* 가로줄 */}
            {rungs.map((row, y) => row.map((on, c) => (on ? <line key={`${y}-${c}`} x1={colX(c)} y1={rowY(y)} x2={colX(c + 1)} y2={rowY(y)} stroke="#7a5a3a" strokeWidth="4" strokeLinecap="round" /> : null)))}
            {/* 지나간 길 */}
            {[...done, ...(run ? [run.start] : [])].map((s) => {
              const prog = run && s === run.start ? Math.min(1, (now - run.t0) / DUR) : 1;
              const p = posAt(s, prog);
              return <polyline key={`tr${s}`} points={p.trail.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke={COLORS[s % COLORS.length]} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" opacity="0.85" />;
            })}
            {/* 아래 결과 */}
            {results.map((r, c) => (
              <text key={`r${c}`} x={colX(c)} y={H - 14} textAnchor="middle" className={`gm-ladder-out ${/당첨/.test(r) ? 'win' : ''}`}>
                {r.length > 6 ? `${r.slice(0, 6)}…` : r}
              </text>
            ))}
            {/* 캐릭터: 기다리는 사람은 위에 · 내려가는 사람 · 다 내려간 사람은 아래에 */}
            {names.map((nm, s) => {
              const going = run?.start === s;
              const fin = done.includes(s);
              const p = going ? posAt(s, Math.min(1, (now - run!.t0) / DUR)) : fin ? posAt(s, 1) : { x: colX(s), y: 30 };
              return <image key={`c${s}`} href={characterSrc(charFor(nm, s))} x={p.x - 22} y={p.y - 40} width="44" height="44" />;
            })}
          </svg>
          <div className="gm-ladder-names" style={{ width: W }}>
            {names.map((nm, s) => (
              <span key={s} style={{ width: W / n, '--c': COLORS[s % COLORS.length] } as CSSProperties}>
                {nm}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <p className="muted small">두 명 이상 넣으면 사다리가 생겨요</p>
      )}
      <div className="gm-act">
        <button className="primary big" disabled={n < 2 || running} onClick={start}>
          {running ? '내려가는 중…' : share ? '▶ 다시 보기' : done.length ? '🪜 다시 타기' : '🪜 시작'}
        </button>
        {!share && (
          <button disabled={n < 2 || running} onClick={() => (setSeed(seed + 1), setDone([]))}>
            🔀 사다리 새로
          </button>
        )}
      </div>
      {done.length === n && n >= 2 && (
        <div className="gm-result gm-ladder-res">
          {topic ? <span className="muted">{topic}</span> : null}
          {names.map((nm, s) => {
            const r = results[pathOf(s).end];
            return (
              <span key={s} className={/당첨/.test(r) ? 'win' : ''}>
                <img src={characterSrc(charFor(nm, s))} alt="" /> {nm} → <b>{r}</b>
              </span>
            );
          })}
        </div>
      )}
      {done.length === n && n >= 2 && !share && (
        <ShareBox
          key={`${seed}-${names.join(',')}-${results.join(',')}`}
          topic={topic}
          make={() => ({ game: 'ladder', data: { names, results, rungs: rungs.map((row) => row.map((x) => (x ? '1' : '0')).join('')), chars: names.map((nm, i) => charFor(nm, i)) } })}
        />
      )}
    </div>
  );
}

/** 🎁 당첨뽑기: 몇 명 뽑을지 · 이름이 빙글빙글 돌다가 멈춤 */
function Draw({ share }: { share?: { topic: string; data: DrawData } }) {
  const [topic, setTopic] = useState(share?.topic ?? '');
  const [names, setNames] = useState<string[]>(share?.data.names ?? []);
  const [k, setK] = useState(share?.data.winners.length ?? 1);
  const [rolling, setRolling] = useState<string | null>(null);
  const [winners, setWinners] = useState<string[] | null>(null);
  const go = () => {
    if (!names.length) return;
    setWinners(null);
    const picked = share ? share.data.winners : shuffle(names).slice(0, Math.min(k, names.length));
    let i = 0;
    const id = window.setInterval(() => setRolling(names[i++ % names.length]), 70);
    window.setTimeout(() => {
      window.clearInterval(id);
      setRolling(null);
      setWinners(picked);
    }, 2200);
  };
  useEffect(() => {
    if (!share) return;
    const t = window.setTimeout(go, 500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="gm-wrap">
      {share ? (
        <>
          {share.topic && <div className="gm-topic ro">{share.topic}</div>}
          <div className="gm-chips">
            {names.map((n, i) => (
              <span key={`${n}-${i}`} className="gm-chip ro">
                {n}
              </span>
            ))}
          </div>
        </>
      ) : (
        <>
          <input className="gm-topic" placeholder="주제 (예: 경품 당첨자)" value={topic} onChange={(e) => setTopic(e.target.value)} />
          <NamesInput names={names} setNames={(x) => (setNames(x), setWinners(null))} />
        </>
      )}
      <div className="gm-act">
        <label className="small" hidden={!!share}>
          몇 명 뽑을까요{' '}
          <input type="number" min={1} max={Math.max(1, names.length)} value={k} onChange={(e) => setK(Math.max(1, Number(e.target.value) || 1))} style={{ width: 60 }} />
        </label>
        <button className="primary big" disabled={!names.length || !!rolling} onClick={go}>
          {rolling ? '뽑는 중…' : share ? '▶ 다시 보기' : '🎁 뽑기'}
        </button>
      </div>
      <div className={`gm-draw ${rolling ? 'rolling' : ''} ${winners ? 'done' : ''}`}>
        {rolling ? <span className="gm-roll">{rolling}</span> : winners ? (
          <>
            {topic ? <span className="muted">{topic}</span> : null}
            <div className="gm-winners">
              {winners.map((w) => (
                <b key={w}>🎉 {w}</b>
              ))}
            </div>
          </>
        ) : (
          <span className="muted">{names.length ? '뽑기를 눌러요' : '이름을 넣어 주세요'}</span>
        )}
      </div>
      {winners && !share && <ShareBox key={winners.join(',')} topic={topic} make={() => ({ game: 'draw', data: { names, winners } })} />}
    </div>
  );
}

/** 공유받은 결과 보기 */
function SharedGame({ id, onMenu }: { id: string; onMenu: () => void }) {
  const access = useAccess();
  const nameOf = useNameOf();
  const s = useGameShare(id);
  if (s === undefined) return <p className="muted small">불러오는 중…</p>;
  const back = (
    <button className="link small" onClick={onMenu}>
      ← 게임 메뉴
    </button>
  );
  if (!s || !canSee(s.audience, { email: access.email, role: access.role, team: access.team, author: s.authorEmail }))
    return (
      <div className="gm-play">
        <div className="gm-play-h">{back}</div>
        <p className="muted">{s ? '이 결과는 볼 수 없어요.' : '공유된 결과를 찾지 못했어요 (지워졌을 수 있어요).'}</p>
      </div>
    );
  const cur = MENU.find((m) => m.key === s.game)!;
  const d = new Date(s.createdAt);
  return (
    <div className="gm-play">
      <div className="gm-play-h">
        {back}
        <b>
          {cur.icon} {cur.title}
        </b>
        <span className="gm-shared-by muted small">
          🔗 {nameOf(s.authorEmail, s.authorName) || '누군가'}님이 공유한 결과 · {d.getMonth() + 1}.{d.getDate()} {String(d.getHours()).padStart(2, '0')}:{String(d.getMinutes()).padStart(2, '0')}
        </span>
      </div>
      {s.game === 'wheel' ? <Wheel share={s} /> : s.game === 'ladder' ? <Ladder share={s} /> : <Draw share={s} />}
    </div>
  );
}

/** 게임 탭: 메뉴판 → 고른 게임 */
export function GameBoard({ shareId, teleId }: { shareId?: string | null; teleId?: string | null } = {}) {
  const [game, setGame] = useState<Game | null>(teleId ? 'tele' : null);
  const [shared, setShared] = useState(shareId ?? null);
  const teleTurns = useTeleTurns();
  if (shared) return <SharedGame id={shared} onMenu={() => setShared(null)} />;
  if (!game)
    return (
      <div className="gm-menu">
        {MENU.map((m) => (
          <button key={m.key} className="gm-card" style={{ '--g': m.color } as CSSProperties} onClick={() => setGame(m.key)}>
            <span className="gm-card-icon">{m.icon}</span>
            <b>{m.title}</b>
            {m.key === 'tele' && teleTurns > 0 && <span className="gm-badge">내 차례 {teleTurns}</span>}
            <span className="muted small">{m.desc}</span>
          </button>
        ))}
      </div>
    );
  const cur = MENU.find((m) => m.key === game)!;
  return (
    <div className="gm-play">
      <div className="gm-play-h">
        <button className="link small" onClick={() => setGame(null)}>
          ← 게임 메뉴
        </button>
        <b>
          {cur.icon} {cur.title}
        </b>
      </div>
      {game === 'wheel' ? <Wheel /> : game === 'ladder' ? <Ladder /> : game === 'tele' ? <Tele openId={teleId} /> : <Draw />}
    </div>
  );
}

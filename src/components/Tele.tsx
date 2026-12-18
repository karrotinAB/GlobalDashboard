// 🎨 텔레스트레이션 (광장 게시판 › 🎮 게임)
//   오늘 내 단어를 그려서 정한 순서대로 보냄 → 다음 사람은 앞 그림만 보고 자기가 생각한 걸 그림 → … → 마지막 사람이 단어 맞히기
//   순서: 직접 고르기 / 랜덤 (인원수도 랜덤 가능) · 끝나면 모두가 그림 흐름 + 마지막 답을 볼 수 있음
import { DATA_MODE } from '../data/store';
import { useEffect, useMemo, useState } from 'react';
import DrawPad from './DrawPad';
import { isPlazaPerson, usePeople, useNameOf } from './AddressBook';
import { useAccess } from './AuthGate';
import { deleteTele, doneWord, fullGame, isLastTurn, myTurn, playTele, prevStep, sameWord, saveTeleWords, startTele, todayKey, toggleTeleStar, useTeleGames, useTeleWords, wordOf, TELE_WORDS, type TeleGame, type TeleStep } from '../lib/tele';

type View = { k: 'lobby' } | { k: 'new' } | { k: 'play'; id: string } | { k: 'see'; id: string };
const shuffle = <T,>(a: T[]) => {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
};
const md = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}.${d.getDate()}`;
};

/** 내 차례인 게임 수 (게임 메뉴 · 광장 표시용) */
export function useTeleTurns() {
  const { email } = useAccess();
  const games = useTeleGames(email);
  return (games ?? []).filter((g) => myTurn(g, email)).length;
}

export default function Tele({ openId }: { openId?: string | null } = {}) {
  const { email: me, role } = useAccess();
  const nameOf = useNameOf();
  const games = useTeleGames(me);
  const [view, setView] = useState<View>(openId ? { k: 'play', id: openId } : { k: 'lobby' });
  const [starOnly, setStarOnly] = useState(false); // 훅은 아래 return 들보다 위에
  const [q, setQ] = useState('');
  const [words, setWords] = useState<Record<string, string>>({});
  // 단어 찾기를 시작하면 끝난 게임 단어를 한 번씩 읽어 둠 (한 번 읽은 건 기억)
  const doneIds = (games ?? []).filter((x) => x.status === 'done').map((x) => x.id).join(',');
  useEffect(() => {
    if (!q.trim() || !doneIds) return;
    let live = true;
    const need = doneIds.split(',').filter((id) => !(id in words));
    if (need.length) void Promise.all(need.map((id) => doneWord(id).then((w) => [id, w] as const))).then((xs) => live && setWords((m) => ({ ...m, ...Object.fromEntries(xs) })));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q !== '', doneIds]);
  const myName = nameOf(me) || me.split('@')[0];
  const g = view.k === 'play' || view.k === 'see' ? (games ?? []).find((x) => x.id === view.id) : undefined;

  if (view.k === 'new') return <NewGame me={me} myName={myName} start={(games ?? []).filter((x) => x.creator === me && x.date === todayKey()).length} onDone={() => setView({ k: 'lobby' })} />;
  if (view.k === 'play' && g) return <Play g={g} me={me} onDone={() => setView({ k: 'lobby' })} />;
  if (view.k === 'see' && g) return <See g={g} canDelete={g.creator === me || role === 'admin'} onBack={() => setView({ k: 'lobby' })} />;

  const list = games ?? [];
  const mine = list.filter((x) => myTurn(x, me));
  const waiting = list.filter((x) => x.status === 'play' && x.chain.includes(me) && !myTurn(x, me));
  // 끝난 게임: 방금 끝난 게 맨 위 (끝난 시각 순)
  const endOf = (x: TeleGame) => x.doneAt || x.updatedAt || x.createdAt || '';
  const done = list.filter((x) => x.status === 'done').sort((a, b) => endOf(b).localeCompare(endOf(a)));
  const starred = done.filter((x) => x.stars?.includes(me));
  const norm = (t?: string) => (t ?? '').replace(/\s+/g, '').toLowerCase();
  const nq = norm(q);
  const hit = (x: TeleGame) => !nq || [words[x.id], x.guess, x.creatorName, ...(x.names ? Object.values(x.names) : [])].some((t) => norm(t).includes(nq));
  const shown = (starOnly ? starred : done).filter(hit);
  // 시작은 몇 번이든 · 오늘 만든 게임 수만큼 다음 단어로 (하루 안에 같은 단어 안 나옴)
  const madeToday = list.filter((x) => x.creator === me && x.date === todayKey()).length;
  return (
    <div className="tl">
      <TodayWord me={me} madeToday={madeToday} onStart={() => setView({ k: 'new' })} admin={role === 'admin' || DATA_MODE === 'local'} />
      {games === null && <p className="muted small">불러오는 중…</p>}
      <TeleList title="✏️ 내 차례" empty="지금 내 차례인 게임이 없어요" list={mine} me={me} nameOf={nameOf} action={(x) => (isLastTurn(x) ? '맞히기' : '그리기')} onOpen={(x) => setView({ k: 'play', id: x.id })} hot />
      <TeleList title="⏳ 진행 중 (내가 낀 게임)" empty="" list={waiting} me={me} nameOf={nameOf} onOpen={() => {}} />
      <TeleList
        title={
          <>
            🖼 끝난 게임{' '}
            <button className={`tl-staronly ${starOnly ? 'on' : ''}`} onClick={() => setStarOnly((v) => !v)}>
              ⭐ 즐겨찾기만 {starred.length > 0 && starred.length}
            </button>
            <input className="tl-q" placeholder="🔍 단어 · 답 · 이름 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
          </>
        }
        empty={nq ? `'${q.trim()}' 가 들어간 끝난 게임이 없어요` : starOnly ? '⭐ 누른 게임이 없어요 — 게임 오른쪽 ☆을 눌러 보세요' : '아직 끝난 게임이 없어요'}
        list={shown}
        me={me}
        nameOf={nameOf}
        action={() => '흐름 보기'}
        onOpen={(x) => setView({ k: 'see', id: x.id })}
        star
      />
    </div>
  );
}

function TodayWord({ me, madeToday, onStart, admin }: { me: string; madeToday: number; onStart: () => void; admin: boolean }) {
  const [show, setShow] = useState(false);
  const [manage, setManage] = useState(false);
  const { words } = useTeleWords();
  return (
    <div className="tl-today">
      <div>
        <span className="muted small">{madeToday ? `다음 게임 단어 · 오늘 ${madeToday + 1}번째` : '오늘 내 단어 (매일 바뀌어요)'}</span>
        <button className={`tl-word ${show ? 'on' : ''}`} onClick={() => setShow((v) => !v)} title="눌러서 보기 / 가리기">
          {show ? wordOf(me, todayKey(), madeToday, words) : '👀 눌러서 보기'}
        </button>
      </div>
      <span className="tl-today-r">
        {admin && (
          <button className="ghost small" onClick={() => setManage(true)} title="관리자만 보여요">
            📝 단어 관리
          </button>
        )}
        <button className="primary" onClick={onStart}>
          🎨 새 게임 시작
        </button>
      </span>
      {manage && <WordAdmin onClose={() => setManage(false)} />}
    </div>
  );
}

/** 📝 관리자: 단어 더하기 · 빼기 (기본 단어도 뺄 수 있음) */
function WordAdmin({ onClose }: { onClose: () => void }) {
  const { words, conf } = useTeleWords();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const base = new Set(TELE_WORDS);
  const save = async (next: { add: string[]; hide: string[] }, done: string) => {
    try {
      await saveTeleWords(next);
      setMsg(done);
    } catch (e) {
      setMsg(`못 저장했어요: ${e instanceof Error ? e.message : String(e)} (deploy.bat 했는지 확인)`);
    }
  };
  const add = () => {
    const ws = text.split(/[,\n]/).map((w) => w.trim()).filter(Boolean);
    if (!ws.length) return;
    const have = new Set(words);
    const fresh = ws.filter((w) => !have.has(w));
    const unhide = ws.filter((w) => conf.hide.includes(w));
    setText('');
    void save({ add: [...conf.add, ...fresh.filter((w) => !base.has(w))], hide: conf.hide.filter((w) => !unhide.includes(w)) }, fresh.length || unhide.length ? `${fresh.length + unhide.length}개 더했어요` : '이미 다 있는 단어예요');
  };
  const remove = (w: string) =>
    void save(base.has(w) ? { ...conf, hide: [...conf.hide, w] } : { ...conf, add: conf.add.filter((x) => x !== w) }, `'${w}' 뺐어요`);
  const nq = q.trim();
  const shown = nq ? words.filter((w) => w.includes(nq)) : conf.add.length ? [...conf.add].reverse() : [];
  return (
    <div className="tl-wa-back" onClick={onClose}>
      <div className="tl-wa" onClick={(e) => e.stopPropagation()}>
        <div className="tl-wa-h">
          <b>📝 단어 관리</b> <span className="muted small">지금 {words.length}개 · 매일 사람마다 섞어서 나와요</span>
          <button className="ghost small" onClick={onClose}>
            닫기
          </button>
        </div>
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={'더할 단어 (쉼표나 줄바꿈으로 여러 개)\n예) 붕어빵, 회전초밥'} rows={3} />
        <div className="tl-wa-row">
          <button className="primary small" onClick={add} disabled={!text.trim()}>
            ＋ 더하기
          </button>
          <span className="muted small">{msg}</span>
        </div>
        <input className="tl-q" style={{ width: '100%', margin: '10px 0 6px' }} placeholder="🔍 단어 찾기 (빼려면 찾아서 ✕)" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="tl-wa-list">
          {!nq && <span className="muted small">{conf.add.length ? '내가 더한 단어' : '아직 더한 단어가 없어요 — 위에서 찾으면 기본 단어도 뺄 수 있어요'}</span>}
          {shown.slice(0, 200).map((w) => (
            <span key={w} className={`tl-wa-w ${base.has(w) ? '' : 'mine'}`}>
              {w}
              <button onClick={() => remove(w)} title="빼기">
                ✕
              </button>
            </span>
          ))}
          {nq && !shown.length && <span className="muted small">'{nq}' 없어요</span>}
        </div>
        {conf.hide.length > 0 && (
          <details className="tl-wa-hid">
            <summary className="muted small">뺀 기본 단어 {conf.hide.length}개</summary>
            {conf.hide.map((w) => (
              <span key={w} className="tl-wa-w off">
                {w}
                <button onClick={() => void save({ ...conf, hide: conf.hide.filter((x) => x !== w) }, `'${w}' 다시 넣었어요`)} title="다시 넣기">
                  ↺
                </button>
              </span>
            ))}
          </details>
        )}
      </div>
    </div>
  );
}

/** 끝난 게임: 처음 단어 → 마지막 답 (맞혔는지) */
function DoneWord({ g }: { g: TeleGame }) {
  const [word, setWord] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void doneWord(g.id).then((w) => {
      if (!live) return;
      setWord(w);
      // 막 끝난 게임: 단어가 아직 안 열렸으면 잠깐 뒤 다시
      if (!w) setTimeout(() => live && void doneWord(g.id).then((x) => live && setWord(x)), 2500);
    });
    return () => {
      live = false;
    };
  }, [g.id, g.status]);
  if (word === null) return null;
  // 단어를 못 읽었으면 맞다 · 틀리다를 말하지 않음
  if (!word)
    return g.guess ? (
      <span className="tl-li-word">
        답 <b>{g.guess}</b>
      </span>
    ) : null;
  const ok = sameWord(word, g.guess);
  return (
    <span className={`tl-li-word ${ok ? 'ok' : 'no'}`}>
      단어 <b>{word || '?'}</b>
      {g.guess && (
        <>
          {' '}
          → 답 <b>{g.guess}</b> {ok ? '⭕' : '❌'}
        </>
      )}
    </span>
  );
}

function TeleList({ title, empty, list, me, nameOf, action, onOpen, hot, star }: { title: React.ReactNode; star?: boolean; empty: string; list: TeleGame[]; me: string; nameOf: (e?: string, f?: string) => string; action?: (g: TeleGame) => string; onOpen: (g: TeleGame) => void; hot?: boolean }) {
  if (!list.length && !empty) return null;
  return (
    <section className={`tl-sec ${hot && list.length ? 'hot' : ''}`}>
      <b className="tl-sec-h">
        {title} {list.length > 0 && <small>{list.length}</small>}
      </b>
      {!list.length ? (
        <p className="muted small">{empty}</p>
      ) : (
        <ul className="tl-list">
          {list.map((x) => {
            const who = x.status === 'done' ? '' : x.names[x.turn] || nameOf(x.chain[x.turn]);
            return (
              <li key={x.id}>
                <div className="tl-li-main">
                  <div className="tl-li-top">
                    <b>{x.creatorName || nameOf(x.creator)}님의 게임</b>
                    <span className="muted small">
                      {md(x.createdAt)} · {x.chain.length}명
                    </span>
                    {x.status === 'done' && <DoneWord g={x} />}
                    {x.status === 'done' && Date.now() - Date.parse(x.doneAt || x.updatedAt || '') < 3 * 3600e3 && <span className="tl-new">방금 끝남</span>}
                    {x.status === 'play' && (
                      <span className="tl-li-state">
                        {x.turn}/{x.chain.length} · {x.chain[x.turn] === me ? '내 차례' : `${who} 차례`}
                      </span>
                    )}
                  </div>
                  <div className="tl-chain">
                    {x.chain.map((e, i) => {
                      const done = i < x.turn || x.status === 'done';
                      const now = i === x.turn && x.status === 'play';
                      return (
                        <span key={i} className="tl-chain-cell">
                          {i > 0 && <i className={`tl-arrow ${done || now ? 'on' : ''}`}>›</i>}
                          <span className={`tl-node ${done ? 'did' : ''} ${now ? 'now' : ''} ${e === me ? 'me' : ''}`}>
                            <em>{done ? '✓' : i === x.chain.length - 1 ? '?' : i + 1}</em>
                            {x.names[i] || nameOf(e)}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </div>
                {star && (
                  <button
                    className={`tl-star ${x.stars?.includes(me) ? 'on' : ''}`}
                    title={x.stars?.includes(me) ? '즐겨찾기 빼기' : '즐겨찾기 (나만 보여요)'}
                    onClick={() => void toggleTeleStar(x, me).catch((e) => alert('즐겨찾기 실패: ' + (e as Error).message))}
                  >
                    {x.stars?.includes(me) ? '★' : '☆'}
                  </button>
                )}
                {action && (
                  <button className={hot ? 'primary small' : 'small'} onClick={() => onOpen(x)}>
                    {action(x)}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function NewGame({ me, myName, start, onDone }: { me: string; myName: string; start: number; onDone: () => void }) {
  const { roles } = usePeople();
  const nameOf = useNameOf();
  // 🔄 다른 단어: 오늘 순서에서 다음 걸로 (뒤로 넘긴 단어는 다음 게임에 안 나와도 괜찮음)
  const [skip, setSkip] = useState(0);
  const { words } = useTeleWords();
  const word = wordOf(me, todayKey(), start + skip, words);
  const people = useMemo(
    () =>
      (roles ?? [])
        .filter((r) => r.email !== me && isPlazaPerson(r))
        .map((r) => ({ email: r.email, name: nameOf(r.email) || r.name || r.email.split('@')[0] }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [roles, me],
  );
  const [mode, setMode] = useState<'pick' | 'random'>('pick');
  const [order, setOrder] = useState<string[]>([]);
  const [count, setCount] = useState(3);
  const [anyCount, setAnyCount] = useState(false);
  const roll = () => {
    const n = anyCount ? 1 + Math.floor(Math.random() * Math.min(6, people.length)) : Math.min(count, people.length);
    setOrder(shuffle(people.map((p) => p.email)).slice(0, Math.max(1, n)));
  };
  useEffect(() => {
    if (mode === 'random' && people.length) roll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, people.length]);
  const nm = (e: string) => people.find((p) => p.email === e)?.name ?? nameOf(e);
  const chain = [me, ...order];
  const send = async (img: string) => {
    if (!order.length) throw new Error('같이 할 사람을 한 명 이상 골라 주세요');
    await startTele(me, myName, chain, chain.map((e) => (e === me ? myName : nm(e))), word, img);
    onDone();
  };
  return (
    <div className="tl">
      <div className="tl-play-h">
        <button className="link small" onClick={onDone}>
          ← 목록
        </button>
        <b>🎨 새 게임</b>
      </div>
      <div className="tl-word-big">
        <span className="muted small">이 단어를 그려요</span>
        <b>{word}</b>
        <button className="link small" onClick={() => setSkip((v) => v + 1)} title="다른 단어로 바꾸기">
          🔄 다른 단어
        </button>
      </div>
      <section className="tl-sec">
        <b className="tl-sec-h">순서 정하기 · 마지막 사람이 맞혀요</b>
        <div className="seg">
          <button className={mode === 'pick' ? 'on' : ''} onClick={() => (setMode('pick'), setOrder([]))}>
            직접 고르기
          </button>
          <button className={mode === 'random' ? 'on' : ''} onClick={() => setMode('random')}>
            🎲 랜덤
          </button>
        </div>
        {mode === 'random' && (
          <div className="tl-rand small">
            <label>
              인원
              <select value={count} disabled={anyCount} onChange={(e) => setCount(Number(e.target.value))}>
                {Array.from({ length: Math.max(1, Math.min(10, people.length)) }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}명
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input type="checkbox" checked={anyCount} onChange={(e) => setAnyCount(e.target.checked)} /> 인원수도 랜덤
            </label>
            <button className="small" onClick={roll}>
              🎲 다시 섞기
            </button>
          </div>
        )}
        {mode === 'pick' && (
          <div className="tl-people">
            {people.map((p) => {
              const i = order.indexOf(p.email);
              return (
                <button key={p.email} className={i >= 0 ? 'on' : ''} onClick={() => setOrder(i >= 0 ? order.filter((x) => x !== p.email) : [...order, p.email])}>
                  {i >= 0 && <i>{i + 1}</i>}
                  {p.name}
                </button>
              );
            })}
          </div>
        )}
        <div className="tl-order">
          <span className="tl-step me">✏️ 나 ({myName})</span>
          {order.map((e, i) => (
            <span key={e} className={`tl-step ${i === order.length - 1 ? 'last' : ''}`}>
              → {i === order.length - 1 ? '❓' : '✏️'} {nm(e)}
            </span>
          ))}
          {!order.length && <span className="muted small">→ 같이 할 사람을 골라 주세요</span>}
        </div>
      </section>
      <DrawPad onSend={send} disabled={!order.length} sendLabel={order.length ? `그려서 ${nm(order[0])}에게 보내기` : '사람을 먼저 골라 주세요'} />
    </div>
  );
}

function Play({ g, me, onDone }: { g: TeleGame; me: string; onDone: () => void }) {
  const [prev, setPrev] = useState<TeleStep | null | undefined>(undefined);
  const [guess, setGuess] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // 앞 그림 불러오기: 8초 안에 안 오면 다시 (최대 3번) · 그래도 안 되면 '다시 불러오기'
  const [tryN, setTryN] = useState(0);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    let live = true;
    setPrev(undefined);
    setSlow(false);
    const load = (left: number) => {
      const t = setTimeout(() => {
        if (!live) return;
        setSlow(true);
        if (left > 0) load(left - 1);
        else setPrev(null);
      }, 8000);
      prevStep(g).then(
        (x) => {
          clearTimeout(t);
          if (live) setPrev(x);
        },
        () => {
          clearTimeout(t);
          if (live) setPrev(null);
        },
      );
    };
    load(2);
    return () => {
      live = false;
    };
  }, [g.id, g.turn, tryN]); // eslint-disable-line react-hooks/exhaustive-deps
  // 앞 그림은 잠깐만: 처음 10초 · 다시 보기는 누를 때마다 5초 (따라 그리지 못하게 · 정답 맞히기 차례는 계속 보임)
  const last = isLastTurn(g);
  const [peek, setPeek] = useState(0); // 남은 초
  const seenKey = `gd:telePeek:${g.id}:${g.turn}`;
  useEffect(() => {
    if (last || !prev?.img) return;
    let first = true;
    try {
      first = !localStorage.getItem(seenKey);
      localStorage.setItem(seenKey, '1');
    } catch {
      /* 저장 못 하면 그냥 처음처럼 */
    }
    if (first) setPeek(10);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prev, last]);
  useEffect(() => {
    if (peek <= 0) return;
    const t = setTimeout(() => setPeek((x) => x - 1), 1000);
    return () => clearTimeout(t);
  }, [peek]);
  if (!myTurn(g, me)) return <See g={g} onBack={onDone} canDelete={false} />;
  const prevName = g.names[g.turn - 1];
  const nextName = g.names[g.turn + 1];
  const submit = async () => {
    setBusy(true);
    setErr('');
    try {
      await playTele(g, me, { guess: guess.trim() });
      onDone();
    } catch (e) {
      setErr(`못 보냈어요: ${(e as Error).message}`);
      setBusy(false);
    }
  };
  return (
    <div className="tl">
      <div className="tl-play-h">
        <button className="link small" onClick={onDone}>
          ← 목록
        </button>
        <b>
          {g.creatorName}의 게임 · {g.turn + 1}/{g.chain.length}번째
        </b>
      </div>
      <div className="tl-prev">
        <span className="muted small">{prevName}의 그림 — {last ? '무슨 단어일까요?' : '이게 뭘까요? 생각한 걸 그려서 다음 사람에게'}</span>
        {prev === undefined ? (
          <p className="muted small">{slow ? '인터넷이 느려서 다시 불러오는 중…' : '불러오는 중…'}</p>
        ) : prev?.img && !last && peek <= 0 ? (
          <div className="tl-peek-off">
            <span>🙈 앞사람 그림은 가려져 있어요</span>
            <button className="primary" onClick={() => setPeek(5)}>
              👀 앞사람 그림보기 (5초)
            </button>
          </div>
        ) : prev?.img ? (
          <div className="tl-peek-on">
            <img src={prev.img} alt={`${prevName}의 그림`} onContextMenu={(e) => e.preventDefault()} draggable={false} />
            {!last && <span className="tl-peek-left">{peek}초</span>}
          </div>
        ) : (
          <p className="pz-err">
            앞 그림을 못 불러왔어요{' '}
            <button className="link small" onClick={() => setTryN((n) => n + 1)}>
              ↻ 다시 불러오기
            </button>
          </p>
        )}
      </div>
      {last ? (
        <div className="tl-guess">
          <input value={guess} onChange={(e) => setGuess(e.target.value)} placeholder="정답 단어" maxLength={30} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && guess.trim() && void submit()} />
          <button className="primary" disabled={!guess.trim() || busy} onClick={submit}>
            {busy ? '보내는 중…' : '정답 제출'}
          </button>
          {err && <p className="pz-err">{err}</p>}
        </div>
      ) : (
        <DrawPad
          onSend={async (img) => {
            await playTele(g, me, { img });
            onDone();
          }}
          sendLabel={`그려서 ${nextName}에게 보내기`}
        />
      )}
    </div>
  );
}

function See({ g, canDelete, onBack }: { g: TeleGame; canDelete: boolean; onBack: () => void }) {
  const [full, setFull] = useState<{ steps: TeleStep[]; word: string } | null>(null);
  const [err, setErr] = useState('');
  const [big, setBig] = useState<string | null>(null);
  useEffect(() => {
    if (g.status !== 'done') return;
    void fullGame(g).then(setFull, (e) => setErr((e as Error).message));
  }, [g.id, g.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const ok = full && sameWord(full.word, g.guess);
  return (
    <div className="tl">
      <div className="tl-play-h">
        <button className="link small" onClick={onBack}>
          ← 목록
        </button>
        <b>{g.creatorName}의 게임</b>
        {canDelete && (
          <button
            className="link small tl-del"
            onClick={async () => {
              if (!confirm('이 게임을 지울까요? 그림도 같이 없어져요')) return;
              await deleteTele(g).catch((e) => alert(`못 지웠어요: ${(e as Error).message}`));
              onBack();
            }}
          >
            지우기
          </button>
        )}
      </div>
      {g.status !== 'done' ? (
        <p className="muted">아직 진행 중이에요 — 끝나면 모든 그림이 공개돼요 (지금 {g.names[g.turn]} 차례)</p>
      ) : !full ? (
        <p className="muted small">{err ? `못 불러왔어요: ${err}` : '불러오는 중…'}</p>
      ) : (
        <>
          <div className={`tl-result ${ok ? 'ok' : 'no'}`}>
            <span>
              처음 단어 <b>{full.word}</b>
            </span>
            <span>→</span>
            <span>
              {g.names[g.chain.length - 1]}의 답 <b>{g.guess || '(빈칸)'}</b>
            </span>
            <span className="tl-mark">{ok ? '🎉 정답!' : '😆 아깝다'}</span>
          </div>
          <ol className="tl-flow">
            {full.steps.map((s) => (
              <li key={s.n}>
                <span className="tl-flow-h">
                  <i>{s.n + 1}</i> {g.names[s.n]} {s.n === 0 ? `(단어: ${full.word})` : s.img ? '— 앞 그림을 보고' : '— 답'}
                </span>
                {s.img ? <img src={s.img} alt={`${g.names[s.n]}의 그림`} onClick={() => setBig(s.img!)} /> : <b className="tl-flow-guess">"{s.guess}"</b>}
              </li>
            ))}
          </ol>
        </>
      )}
      {big && (
        <div className="pz-note-big" onClick={() => setBig(null)}>
          <img src={big} alt="" />
          <span>누르면 닫혀요</span>
        </div>
      )}
    </div>
  );
}

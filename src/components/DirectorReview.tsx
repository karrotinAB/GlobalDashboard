// 🎛 이사님 발표용 페이지 — 이사님 전용 화면을 정하기 위한 회의용.
// 1) 이사님께 보이는 페이지 2) 안 보이는 페이지를 한 장씩 보여 주고,
// 장마다 유지 / 빼기 / 옮기기 / 보이게 추가 표시와 메모를 남겨요. 끝나면 한눈에 보기.
// 저장: Firestore adminNotes/directorReview (관리자만), 로컬 모드는 localStorage.
import { useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { DATA_MODE } from '../data/store';

type Decision = 'keep' | 'drop' | 'move' | 'add' | '';
interface Note { d: Decision; to?: string; memo?: string }
type Notes = Record<string, Note>;

interface Pg { key: string; icon: string; name: string; where: string; desc: string; href?: string }

const SHOWN: Pg[] = [
  { key: 'home', icon: '🏠', name: '홈', where: '맨 위 탭', desc: '조 사람들의 할 일을 한눈에 (출고 대기 · 배차 · 출고마감 · 결재서류 등 흐름 칸).', href: 'home' },
  { key: 'todos', icon: '📝', name: '주간 할일', where: '맨 위 탭', desc: '이번 주 사람별 할 일 목록.', href: 'todos' },
  { key: 'orders', icon: '📦', name: '주문 관리', where: '맨 위 탭', desc: '업체별 주문 · 승인 · 묶음 · 진행 단계.', href: 'orders' },
  { key: 'shipping', icon: '🚚', name: '출고 관리', where: '맨 위 탭', desc: '출고 승인 · 관리부 패킹 · 배차 · 서류, 패킹스케줄 · 주간보고 mode 포함.', href: 'shipping' },
  { key: 'claims', icon: '🧾', name: '클레임', where: '맨 위 탭', desc: '클레임 작성 · 계산 · 진행 기록.', href: 'claims' },
  { key: 'overview', icon: '🔭', name: '조 현황', where: '맨 위 탭 (리더만)', desc: '1~3조 진행 상황을 한 화면에서 비교.', href: 'overview' },
  { key: 'reports', icon: '📑', name: '보고방', where: '메뉴', desc: '조별 보고 글 · 결재.', href: 'reports' },
  { key: 'requests', icon: '📨', name: '무역사무요청', where: '메뉴', desc: '무역사무에 서류 · 업무를 요청하고 진행 확인.', href: 'requests' },
  { key: 'trip', icon: '🧳', name: '출장신청서', where: '도구 메뉴', desc: '출장 신청서 작성 · 출력.', href: 'trip' },
  { key: 'contract', icon: '✍️', name: '계약서', where: '도구 메뉴', desc: '계약서 양식 작성.', href: 'contract' },
  { key: 'coop', icon: '🤝', name: '업무협조전', where: '도구 메뉴', desc: '타 부서 협조 요청서.', href: 'coop' },
  { key: 'manual', icon: '📕', name: '매뉴얼', where: '도구 메뉴', desc: '업무 매뉴얼 모음.', href: 'manual' },
  { key: 'petty', icon: '💰', name: '전도금', where: '메뉴', desc: '전도금 사용 내역 · 정산.', href: 'petty' },
  { key: 'calendar', icon: '📅', name: '달력', where: '메뉴', desc: '출고 · 출장 · 일정 달력.', href: 'calendar' },
  { key: 'plaza', icon: '🪼', name: '광장', where: '홈 해파리', desc: '부서 쉼터 (게임 · 쪽지 · 오늘의 단어).', href: 'plaza' },
  { key: 'settings', icon: '⚙️', name: '설정', where: '메뉴', desc: '알림 · 비밀번호 등 개인 설정.', href: 'settings' },
];

const HIDDEN: Pg[] = [
  { key: 'thome', icon: '🏢', name: '무역사무 홈', where: '무역사무 페이지', desc: '무역사무 담당자의 오늘 할 일.', href: 'thome' },
  { key: 'twork', icon: '📋', name: '무역사무 업무', where: '무역사무 페이지', desc: '요청 받은 업무 처리 목록.', href: 'twork' },
  { key: 'tmemo', icon: '🗒', name: '업체 메모', where: '무역사무 페이지', desc: '업체별 서류 · 주의사항 메모.', href: 'tmemo' },
  { key: 'tship', icon: '🚢', name: '무역 출고관리 (주문 묶기)', where: '무역사무 페이지', desc: '조별 주문 묶기 · 서류 · 출고 처리.', href: 'tship' },
  { key: 'texport', icon: '💹', name: '수출매출', where: '무역사무 페이지', desc: '수출 매출 집계.', href: 'texport' },
  { key: 'treports', icon: '📑', name: '무역 보고방', where: '무역사무 페이지', desc: '무역사무 보고 글.', href: 'treports' },
  { key: 'translate', icon: '🔤', name: '제품번역', where: '도구 메뉴 (조장만)', desc: '제품명 · 설명 번역.', href: 'translate' },
  { key: 'marketing', icon: '📣', name: '마케팅', where: '메뉴 (마케팅 멤버)', desc: '마케팅 프로젝트 · 인사이트 · 노트.', href: 'marketing' },
  { key: 'adminset', icon: '🛡', name: '관리자 설정', where: '설정 안', desc: '권한 · 매출 API · 헤더 효과 · 발표 모드 등.', href: 'settings' },
  { key: 'teamswitch', icon: '🔁', name: '조 바꾸기', where: '맨 위', desc: '다른 조 화면으로 바꿔 보기.' },
];

const ALL = [...SHOWN.map((p) => ({ ...p, sec: 1 as const })), ...HIDDEN.map((p) => ({ ...p, sec: 2 as const }))];
const PLACES = ['맨 위 탭', '메뉴', '도구 메뉴', '홈 화면 안', '조 현황 안', '출고 관리 안', '설정 안'];
const DEC: { d: Exclude<Decision, ''>; label: string; cls: string; sec?: 1 | 2 }[] = [
  { d: 'keep', label: '✅ 유지', cls: 'keep', sec: 1 },
  { d: 'add', label: '➕ 보이게 추가', cls: 'add', sec: 2 },
  { d: 'move', label: '↪ 옮기기', cls: 'move' },
  { d: 'drop', label: '✕ 빼기', cls: 'drop', sec: 1 },
];
const DEC_LABEL: Record<string, string> = { keep: '✅ 유지', add: '➕ 보이게 추가', move: '↪ 옮기기', drop: '✕ 빼기', '': '— 미정' };

const LS = 'gd:directorReview';
const ref = () => doc(db, 'adminNotes', 'directorReview');

function useNotes(): [Notes, (k: string, n: Note) => void, () => void] {
  const [notes, setNotes] = useState<Notes>(() => {
    if (DATA_MODE !== 'local') return {};
    try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch { return {}; }
  });
  const timers = useRef<Record<string, number>>({});
  const pending = useRef(new Set<string>());
  useEffect(() => {
    if (DATA_MODE === 'local') return;
    return onSnapshot(ref(), (s) => {
      const srv = (s.data()?.notes as Notes) || {};
      // 아직 저장 안 된 (입력 중인) 칸은 내 화면 값을 그대로 둬요
      setNotes((prev) => { const next = { ...srv }; for (const k of pending.current) if (prev[k]) next[k] = prev[k]; return next; });
    }, () => {});
  }, []);
  const save = (k: string, n: Note) => {
    setNotes((prev) => {
      const next = { ...prev, [k]: n };
      if (DATA_MODE === 'local') {
        try { localStorage.setItem(LS, JSON.stringify(next)); } catch { /* */ }
      } else {
        window.clearTimeout(timers.current[k]);
        pending.current.add(k);
        timers.current[k] = window.setTimeout(() => {
          pending.current.delete(k);
          setDoc(ref(), { notes: { [k]: n }, at: Date.now() }, { merge: true }).catch(() => alert('저장 실패 — 잠시 뒤 다시 해 주세요'));
        }, 500);
      }
      return next;
    });
  };
  const reset = () => {
    setNotes({});
    if (DATA_MODE === 'local') { try { localStorage.removeItem(LS); } catch { /* */ } }
    else setDoc(ref(), { notes: {}, at: Date.now() }).catch(() => {});
  };
  return [notes, save, reset];
}

export default function DirectorReview({ onClose }: { onClose: () => void }) {
  const [notes, save, reset] = useNotes();
  const [i, setI] = useState(-1); // -1 = 표지, ALL.length = 한눈에 보기
  const [view, setView] = useState<'deck' | 'list'>('deck');
  const last = ALL.length;

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('textarea, input, select')) { if (e.key === 'Escape') t.blur(); return; }
      if (e.key === 'ArrowRight') setI((x) => Math.min(last, x + 1));
      else if (e.key === 'ArrowLeft') setI((x) => Math.max(-1, x - 1));
      else if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', k);
    document.documentElement.classList.add('dr-open');
    return () => { window.removeEventListener('keydown', k); document.documentElement.classList.remove('dr-open'); };
  }, [last, onClose]);

  const done = ALL.filter((p) => notes[p.key]?.d || notes[p.key]?.memo).length;
  const p = i >= 0 && i < last ? ALL[i] : null;
  const n: Note = (p && notes[p.key]) || { d: '' };

  return (
    <div className="dr" role="dialog" aria-label="이사님 발표용 페이지">
      <header className="dr-head">
        <b>🎛 이사님 전용 화면 정하기</b>
        <div className="dr-tabs">
          <button className={view === 'deck' ? 'on' : ''} onClick={() => setView('deck')}>🎤 발표</button>
          <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>📋 메모 한눈에 보기</button>
        </div>
        <span className="dr-prog">{done} / {last} 표시함</span>
        <button className="dr-x" onClick={onClose} title="닫기 (Esc)">✕</button>
      </header>

      {view === 'list' ? (
        <Summary notes={notes} onJump={(k) => { setI(ALL.findIndex((x) => x.key === k)); setView('deck'); }} onReset={reset} />
      ) : (
        <>
          <div className="dr-rail">
            {[1, 2].map((sec) => (
              <div key={sec} className="dr-rail-sec">
                <span>{sec === 1 ? '① 보이는' : '② 안 보이는'}</span>
                {ALL.map((x, xi) => x.sec === sec && (
                  <button key={x.key} title={x.name}
                    className={`dr-dot ${xi === i ? 'cur' : ''} ${notes[x.key]?.d || ''} ${notes[x.key]?.memo ? 'memo' : ''}`}
                    onClick={() => setI(xi)}>{x.icon}</button>
                ))}
              </div>
            ))}
          </div>
          <main className="dr-stage">
            {i === -1 && (
              <div className="dr-cover">
                <h1>이사님 전용 화면 정하기</h1>
                <p>지금 화면을 하나씩 보면서<br /><b>유지할 것 · 뺄 것 · 옮길 것 · 새로 보여 드릴 것</b>을 정해요.</p>
                <ol>
                  <li>① 이사님께 지금 <b>보이는</b> 페이지 {SHOWN.length}개</li>
                  <li>② 이사님께 지금 <b>안 보이는</b> 페이지 {HIDDEN.length}개</li>
                  <li>③ 메모 한눈에 보기</li>
                </ol>
                <button className="primary" onClick={() => setI(0)}>시작 →</button>
                <p className="muted small">← → 로 넘기고, Esc 로 닫아요. 표시와 메모는 바로 저장돼요.</p>
              </div>
            )}
            {p && (
              <div className="dr-card">
                <div className={`dr-sec s${p.sec}`}>{p.sec === 1 ? '① 이사님께 보이는 페이지' : '② 이사님께 안 보이는 페이지'} · {ALL.filter((x) => x.sec === p.sec).indexOf(p) + 1}/{p.sec === 1 ? SHOWN.length : HIDDEN.length}</div>
                <div className="dr-title"><span className="dr-ic">{p.icon}</span><h1>{p.name}</h1></div>
                <div className="dr-where">지금 위치: <b>{p.where}</b></div>
                <p className="dr-desc">{p.desc}</p>
                {p.href && <a className="dr-open-link" href={`#/${p.href}`} target="_blank" rel="noreferrer">↗ 새 탭에서 열어 보기</a>}
                <div className="dr-decs">
                  {DEC.filter((d) => !d.sec || d.sec === p.sec).map((d) => (
                    <button key={d.d} className={`dr-dec ${d.cls} ${n.d === d.d ? 'on' : ''}`}
                      onClick={() => save(p.key, { ...n, d: n.d === d.d ? '' : d.d })}>{d.label}</button>
                  ))}
                </div>
                {(n.d === 'move' || n.d === 'add') && (
                  <div className="dr-to">
                    <span>{n.d === 'move' ? '어디로?' : '어디에 넣을까?'}</span>
                    {PLACES.filter((x) => x !== p.where).map((x) => (
                      <button key={x} className={n.to === x ? 'on' : ''} onClick={() => save(p.key, { ...n, to: n.to === x ? undefined : x })}>{x}</button>
                    ))}
                    <input placeholder="직접 쓰기" value={n.to && !PLACES.includes(n.to) ? n.to : ''}
                      onChange={(e) => save(p.key, { ...n, to: e.target.value || undefined })} />
                  </div>
                )}
                <textarea className="dr-memo" placeholder="메모 (이사님 말씀, 바꿀 점 …)" value={n.memo || ''}
                  onChange={(e) => save(p.key, { ...n, memo: e.target.value })} />
              </div>
            )}
            {i === last && (
              <div className="dr-cover">
                <h1>끝! 🎉</h1>
                <p>{done}개 페이지에 표시 · 메모를 남겼어요.</p>
                <button className="primary" onClick={() => setView('list')}>📋 메모 한눈에 보기</button>
              </div>
            )}
          </main>
          <footer className="dr-nav">
            <button disabled={i <= -1} onClick={() => setI(i - 1)}>← 이전</button>
            <span>{i < 0 ? '표지' : i >= last ? '끝' : `${i + 1} / ${last}`}</span>
            <button disabled={i >= last} onClick={() => setI(i + 1)}>다음 →</button>
          </footer>
        </>
      )}
    </div>
  );
}

function Summary({ notes, onJump, onReset }: { notes: Notes; onJump: (k: string) => void; onReset: () => void }) {
  const groups = useMemo(() => {
    const order: Decision[] = ['keep', 'add', 'move', 'drop', ''];
    return order.map((d) => ({ d, items: ALL.filter((p) => (notes[p.key]?.d || '') === d) })).filter((g) => g.items.length);
  }, [notes]);
  const text = () => groups.map((g) => `[${DEC_LABEL[g.d]}]\n` + g.items.map((p) => {
    const n = notes[p.key] || { d: '' };
    return `- ${p.name}${n.to ? ` → ${n.to}` : ''}${n.memo ? ` : ${n.memo.replace(/\n/g, ' / ')}` : ''}`;
  }).join('\n')).join('\n\n');
  const [copied, setCopied] = useState(false);
  return (
    <main className="dr-sum">
      <div className="dr-sum-bar">
        <button className="primary" onClick={() => { navigator.clipboard?.writeText(text()); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? '✓ 복사됨' : '📋 전체 복사'}</button>
        <button onClick={() => { if (confirm('표시와 메모를 모두 지울까요?')) onReset(); }}>🗑 모두 지우기</button>
      </div>
      {groups.map((g) => (
        <section key={g.d || 'none'} className={`dr-grp ${g.d || 'none'}`}>
          <h2>{DEC_LABEL[g.d]} <small>{g.items.length}</small></h2>
          <table>
            <tbody>
              {g.items.map((p) => {
                const n = notes[p.key] || { d: '' };
                return (
                  <tr key={p.key} onClick={() => onJump(p.key)} title="눌러서 그 장으로">
                    <td className="ic">{p.icon}</td>
                    <td className="nm"><b>{p.name}</b><span>{p.sec === 1 ? '보이는' : '안 보이는'} · {p.where}</span></td>
                    <td className="to">{n.to ? `→ ${n.to}` : ''}</td>
                    <td className="mm">{n.memo || <span className="muted">—</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </main>
  );
}

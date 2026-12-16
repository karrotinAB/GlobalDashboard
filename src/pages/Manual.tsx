// 도구함 › 📘 매뉴얼 — 노션처럼: 왼쪽 페이지 목록(하위 페이지) · 오른쪽 문서 (바로 고치고 저절로 저장)
//   글 꾸미기: 제목 1·2·3 · 굵게 · 기울임 · 밑줄 · 취소선 · 글자색 · 형광펜 · 목록 · 체크리스트 · 인용 · 💡 콜아웃 · 코드 · 구분선 · 링크 · 사진
//   '/' 를 치면 블록 메뉴 · '# ' '## ' '- ' '1. ' '[] ' '> ' 로 바로 바꾸기 · 사진은 붙여넣기 · 끌어다 놓기도
//   모두 보고 고침 (IT 검토용 계정은 보기만) · 지우기는 만든 사람 · 관리자
import FileGapTool from '../components/FileGapTool';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent, type ReactNode } from 'react';
import { useAccess } from '../components/AuthGate';
import { uid } from '../lib/date';
import { deleteManual, driveBlockHtml, drivePreview, fileBlockHtml, patchManual, sanitizeHtml, saveManual, uploadManualImage, saveTagColors, useManuals, useTagColors, type ManualPage } from '../lib/manuals';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase';
import { DATA_MODE } from '../data/store';

// 아이콘 고르기: [묶음, [아이콘, 찾는 말]]
const ICON_SETS: [string, [string, string][]][] = [
  ['문서 · 책', [['📄', '문서 페이지'], ['📘', '책 파랑 매뉴얼'], ['📗', '책 초록'], ['📕', '책 빨강'], ['📙', '책 주황'], ['📚', '책 라이브러리'], ['📓', '노트'], ['📒', '장부'], ['📝', '메모 작성'], ['🗒️', '메모장'], ['📋', '클립보드 체크'], ['📑', '탭 문서'], ['🗂️', '분류 폴더'], ['📁', '폴더'], ['📂', '폴더 열림'], ['🔖', '북마크'], ['🏷️', '태그 라벨'], ['📌', '핀 고정'], ['📎', '클립 첨부']]],
  ['업무', [['🚚', '배송 출고 트럭'], ['🚢', '배 선적 해상'], ['✈️', '비행기 항공'], ['📦', '상자 패킹 박스'], ['🏭', '공장 생산'], ['🏪', '매장 가게'], ['🏢', '회사 사무실'], ['🧾', '영수증 인보이스'], ['💰', '돈 입금'], ['💵', '달러 외화'], ['💳', '카드 결제'], ['🏦', '은행'], ['📊', '차트 매출'], ['📈', '상승 실적'], ['📉', '하락'], ['🧮', '계산 정산'], ['📅', '달력 일정'], ['⏰', '시계 마감'], ['📮', '우편'], ['✉️', '메일 편지'], ['📞', '전화'], ['🌏', '해외 수출 지구'], ['🛃', '세관 통관'], ['🤝', '거래 협력'], ['🏆', '트로피 수상 수출의탑']]],
  ['표시', [['💡', '아이디어 팁'], ['✅', '완료 체크'], ['☑️', '체크'], ['❗', '중요'], ['⚠️', '주의 경고'], ['⛔', '금지'], ['❓', '질문'], ['🔥', '급함 핫'], ['⭐', '별 즐겨찾기'], ['🎯', '목표'], ['🚩', '깃발'], ['🔔', '알림'], ['🔒', '잠금 보안'], ['🔑', '열쇠 비밀번호 계정'], ['🆕', '새로운'], ['📢', '공지']]],
  ['출장 · 여행', [['🧳', '캐리어 여행가방 출장 짐'], ['🛄', '수하물 짐 찾기'], ['🛂', '여권 출입국 심사'], ['🎫', '티켓 표'], ['🎟️', '입장권'], ['🛫', '출발 이륙'], ['🛬', '도착 착륙'], ['🏨', '호텔 숙소'], ['🚆', '기차 KTX'], ['🚇', '지하철'], ['🚌', '버스'], ['🚕', '택시'], ['🚗', '자동차 차량'], ['⛽', '주유 기름'], ['🅿️', '주차'], ['🗽', '미국 뉴욕'], ['🗼', '도쿄 파리 탑'], ['🏯', '성 아시아'], ['🕌', '중동'], ['🏝️', '섬 휴가'], ['🏖️', '해변 휴가'], ['⛰️', '산'], ['🌐', '세계 인터넷'], ['🌍', '유럽 아프리카'], ['🌎', '미주 아메리카']]],
  ['물건 · 상품', [['🎁', '선물 상품'], ['🛍️', '쇼핑 백'], ['🛒', '카트 장바구니'], ['✏️', '연필 문구'], ['🖊️', '펜'], ['🖍️', '크레용'], ['📐', '자 삼각자'], ['✂️', '가위'], ['🧸', '인형 곰돌이'], ['🎀', '리본'], ['🎈', '풍선'], ['🧴', '로션 화장품'], ['👜', '가방'], ['🎒', '책가방 백팩'], ['☂️', '우산'], ['🧦', '양말'], ['🧤', '장갑'], ['🧣', '목도리'], ['🕯️', '양초'], ['🖼️', '액자 그림'], ['📱', '휴대폰'], ['🔋', '배터리'], ['🔌', '전기 플러그'], ['🧊', '얼음 냉장'], ['⚖️', '저울 무게 법'], ['🪪', '신분증 카드']]],
  ['도구', [['🧰', '도구 상자'], ['⚙️', '설정 톱니'], ['🛠️', '수리 도구'], ['🔧', '렌치'], ['🔍', '찾기 검색'], ['💻', '컴퓨터 시스템'], ['🖨️', '프린터 인쇄'], ['📷', '사진 카메라'], ['🗺️', '지도'], ['🧭', '나침반 가이드'], ['🎓', '교육 학습'], ['🧪', '실험 테스트']]],
  ['사람 · 기타', [['👋', '안녕 인사'], ['🙋', '질문 손'], ['👥', '사람 팀'], ['🧑‍💼', '직원 담당자'], ['😊', '웃음'], ['🎉', '축하'], ['🍀', '행운'], ['🌱', '새싹 시작'], ['☕', '커피 휴식'], ['🐰', '토끼'], ['🐻', '곰'], ['🌸', '꽃'], ['🐱', '고양이'], ['🐶', '강아지'], ['🦊', '여우'], ['🐼', '판다'], ['🐥', '병아리'], ['🐳', '고래'], ['🌈', '무지개'], ['☀️', '해 맑음'], ['🌧️', '비'], ['❄️', '눈 겨울'], ['🍎', '사과'], ['🍰', '케이크'], ['🍕', '피자'], ['🍜', '라면 음식'], ['🍻', '회식 맥주'], ['🎂', '생일'], ['🎄', '크리스마스'], ['💪', '힘 화이팅'], ['👍', '좋아요'], ['👀', '보기 확인'], ['🤔', '생각 고민'], ['😅', '난감'], ['🙏', '부탁 감사'], ['❤️', '하트 사랑']]],
  ['색 · 기호', [['🔴', '빨강 동그라미'], ['🟠', '주황'], ['🟡', '노랑'], ['🟢', '초록'], ['🔵', '파랑'], ['🟣', '보라'], ['🟤', '갈색'], ['⚫', '검정'], ['⚪', '흰색'], ['🟥', '빨강 네모'], ['🟧', '주황 네모'], ['🟨', '노랑 네모'], ['🟩', '초록 네모'], ['🟦', '파랑 네모'], ['🟪', '보라 네모'], ['1️⃣', '1 하나 숫자'], ['2️⃣', '2 둘'], ['3️⃣', '3 셋'], ['4️⃣', '4 넷'], ['5️⃣', '5 다섯'], ['➡️', '화살표 오른쪽'], ['⬅️', '화살표 왼쪽'], ['🔄', '반복 새로고침'], ['➕', '더하기'], ['➖', '빼기'], ['💯', '100 만점'], ['🆗', 'OK'], ['🔝', '위 TOP']]],
];
const ICONS_ALL = ICON_SETS.flatMap(([, l]) => l);

/** 노션처럼: 찾기 · 묶음별 아이콘 · 무작위 */
function IconPicker({ onPick, onClose }: { onPick: (x: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node) && !(e.target as HTMLElement).closest('.mn-icon')) onClose();
    };
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
  }, [onClose]);
  const t = q.trim();
  // 목록에 없는 이모지도: 찾기 칸에 직접 넣으면 (윈도우 Win + . / 맥 Ctrl+Cmd+Space) 그대로 쓸 수 있음
  const typed = t && /\p{Extended_Pictographic}/u.test(t) && !ICONS_ALL.some(([x]) => x === t) ? [[t, '직접 넣은 이모지'] as [string, string]] : [];
  const sets: [string, [string, string][]][] = t ? [['찾은 아이콘', [...typed, ...ICONS_ALL.filter(([x, w]) => w.includes(t) || x === t)]]] : ICON_SETS;
  return (
    <div className="mn-icon-pick" ref={box}>
      <div className="mn-ip-top">
        <input autoFocus placeholder="찾기 (예: 출고, 캐리어) · 이모지 직접 넣어도 돼요" title="목록에 없으면 이모지를 직접 넣어도 돼요 (윈도우: Win + .  ·  맥: Ctrl + Cmd + Space)" value={q} onChange={(e) => setQ(e.target.value)} />
        <button title="아무거나" onClick={() => onPick(ICONS_ALL[Math.floor(Math.random() * ICONS_ALL.length)][0])}>
          🎲
        </button>
      </div>
      <div className="mn-ip-list">
        {sets.map(([name, l]) => (
          <div key={name}>
            <div className="mn-ip-h">{name}</div>
            <div className="mn-ip-grid">
              {l.map(([x, w]) => (
                <button key={x} title={w} onClick={() => onPick(x)}>
                  {x}
                </button>
              ))}
              {!l.length && <span className="muted small">없어요</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
const COLORS: { name: string; fg: string; bg: string }[] = [
  { name: '기본', fg: 'inherit', bg: 'transparent' },
  { name: '회색', fg: '#8a817c', bg: '#f1efed' },
  { name: '빨강', fg: '#c4362c', bg: '#fde8e6' },
  { name: '주황', fg: '#c76a12', bg: '#fdeedd' },
  { name: '노랑', fg: '#a8840a', bg: '#fff5c2' },
  { name: '초록', fg: '#2e7d4f', bg: '#e2f3e8' },
  { name: '파랑', fg: '#2f5f9e', bg: '#e3edfa' },
  { name: '보라', fg: '#7b4aa8', bg: '#efe6f8' },
];
type BlockKey = 'p' | 'h1' | 'h2' | 'h3' | 'ul' | 'ol' | 'todo' | 'quote' | 'callout' | 'toggle' | 'code' | 'hr' | 'image';
const BLOCKS: { key: BlockKey; label: string; icon: string; hint: string; words: string }[] = [
  { key: 'p', label: '본문', icon: '¶', hint: '보통 글', words: 'text p 본문 글' },
  { key: 'h1', label: '제목 1', icon: 'H1', hint: '큰 제목', words: 'h1 heading 제목 큰' },
  { key: 'h2', label: '제목 2', icon: 'H2', hint: '중간 제목', words: 'h2 heading 제목 중간' },
  { key: 'h3', label: '제목 3', icon: 'H3', hint: '작은 제목', words: 'h3 heading 제목 작은' },
  { key: 'ul', label: '글머리 목록', icon: '•', hint: '- 띄어쓰기', words: 'ul bullet list 목록 글머리' },
  { key: 'ol', label: '번호 목록', icon: '1.', hint: '1. 띄어쓰기', words: 'ol number list 번호 목록' },
  { key: 'todo', label: '체크리스트', icon: '☑', hint: '[] 띄어쓰기', words: 'todo check 체크 할일' },
  { key: 'quote', label: '인용', icon: '❝', hint: '" 띄어쓰기', words: 'quote 인용' },
  { key: 'callout', label: '콜아웃', icon: '💡', hint: '눈에 띄는 상자', words: 'callout 콜아웃 강조 상자 박스' },
  { key: 'toggle', label: '토글', icon: '▸', hint: '> 띄어쓰기', words: 'toggle 토글 접기 펼치기' },
  { key: 'code', label: '코드', icon: '</>', hint: '``` 치기', words: 'code 코드' },
  { key: 'hr', label: '구분선', icon: '—', hint: '--- 치기', words: 'hr divider 구분선 줄' },
  { key: 'image', label: '사진', icon: '🖼', hint: '사진 올리기', words: 'image img 사진 이미지 그림' },
];

const fmtTime = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const BOOK_COLORS = ['#8f2d3c', '#2f5f9e', '#2e7d4f', '#c76a12', '#7b4aa8', '#3a6b73', '#a8840a', '#b8457a', '#5b4a42'];
// 컬렉션 색: 서로 잘 구분되게 (파랑 · 초록 · 주황 · 보라 · 빨강 · 청록 · 겨자 · 분홍 · 갈색)
const TAG_COLORS = ['#2f5f9e', '#2e7d4f', '#c76a12', '#7b4aa8', '#8f2d3c', '#3a6b73', '#a8840a', '#b8457a', '#5b4a42'];
// 컬렉션 색 고르기: 기본 색 + 몇 가지 더 (흰 글씨가 잘 보이는 진한 색)
const COLOR_CHOICES = [...TAG_COLORS, '#1f3a5f', '#4f7a28', '#d0482f', '#5a5fb0', '#0f7c8c', '#8a6d3b', '#3a3a3a'];
const bookColor = (id: string) => BOOK_COLORS[[...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % BOOK_COLORS.length];
const hashParam = (k: string) => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get(k);

/** 찾은 글자를 노랗게 표시하고 첫 곳으로 (접힌 토글은 펼침) */
function useFindHighlight(ref: React.RefObject<HTMLDivElement | null>, find: string | undefined, key: string) {
  useEffect(() => {
    const el = ref.current;
    const hl = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
    hl?.delete('mn-find');
    if (!el || !find) return;
    const t = window.setTimeout(() => {
      const ranges: Range[] = [];
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const f = find.toLowerCase();
      for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) {
        const low = n.data.toLowerCase();
        for (let i = low.indexOf(f); i >= 0; i = low.indexOf(f, i + f.length)) {
          const r = document.createRange();
          r.setStart(n, i);
          r.setEnd(n, i + f.length);
          ranges.push(r);
        }
      }
      if (!ranges.length) return;
      for (const r of ranges) {
        for (let x: HTMLElement | null = (r.startContainer as Text).parentElement; x && x !== el; x = x.parentElement) if (x.classList.contains('mn-toggle')) x.setAttribute('data-open', 'true');
      }
      const H = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
      if (hl && H) hl.set('mn-find', new H(...ranges));
      (ranges[0].startContainer as Text).parentElement?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 150);
    return () => window.clearTimeout(t);
  }, [ref, find, key]);
}

export default function Manual() {
  const acc = useAccess();
  const me = acc.email || 'local';
  const myName = acc.accountName || acc.email.split('@')[0] || '나';
  const readOnly = !!acc.auditor;
  const canDelete = (p: ManualPage) => !readOnly && (acc.role === 'admin' || acc.role === null || !p.createdBy || p.createdBy === me);
  const list = useManuals();
  const pickedColors = useTagColors(); // 컬렉션별로 직접 고른 책 색
  // 📚 라이브러리: readId = 보고 있는 페이지 (없으면 책 카드) · ✏️ 쓰기: editId = 고치는 페이지 (없으면 처음 화면)
  const [view, setView] = useState<'library' | 'write'>(() => (hashParam('p') ? 'write' : 'library'));
  const [readId, setReadId] = useState<string | null>(() => hashParam('r'));
  const [editId, setEditId] = useState<string | null>(() => hashParam('p'));
  const [q, setQ] = useState('');
  const [find, setFind] = useState(''); // 검색에서 열면 본문에 표시할 글자
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [navOpen, setNavOpen] = useState(false); // 휴대폰: 목록 펼치기
  const [pickEdit, setPickEdit] = useState(false); // 쓰기 처음: 고칠 것 고르기 펼침

  const kids = useMemo(() => {
    const m = new Map<string, ManualPage[]>();
    for (const p of list ?? []) {
      const k = p.parentId && (list ?? []).some((x) => x.id === p.parentId) ? p.parentId : '';
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    for (const v of m.values()) v.sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
    return m;
  }, [list]);
  const byId = useMemo(() => new Map((list ?? []).map((p) => [p.id, p])), [list]);
  const rootOf = (p: ManualPage): ManualPage => {
    let r = p;
    for (let i = 0; i < 30 && r.parentId && byId.has(r.parentId); i++) r = byId.get(r.parentId)!;
    return r;
  };
  const readPage = readId ? byId.get(readId) : undefined;
  const editPage = editId ? byId.get(editId) : undefined;
  const edCtl = useRef<EdCtl | null>(null); // 쓰기 화면 저장 (위쪽 버튼에서)
  const [edStatus, setEdStatus] = useState<EdStatus>('');
  const cur = view === 'library' ? readPage : editPage;
  const book = cur ? rootOf(cur) : undefined;

  useEffect(() => {
    const h = view === 'library' ? (readId ? `#/manual?r=${readId}` : '#/manual') : editId ? `#/manual?p=${editId}` : '#/manual?w=1';
    if (window.location.hash !== h) window.history.replaceState(null, '', h);
  }, [view, readId, editId]);
  useEffect(() => {
    if (hashParam('w')) setView('write');
  }, []);

  const openRead = (id: string | null, f = '') => {
    setView('library');
    setReadId(id);
    setFind(f);
    setQ('');
    setNavOpen(false);
    window.scrollTo({ top: 0 });
  };
  const openEdit = (id: string | null) => {
    setView('write');
    setEditId(id);
    setFind('');
    setNavOpen(false);
    setPickEdit(false);
    window.scrollTo({ top: 0 });
  };

  const [importing, setImporting] = useState('');
  const importFiles = async (files: File[]) => {
    if (!files.length) return;
    setImporting('준비 중…');
    try {
      const { importNotion } = await import('../lib/notionImport');
      const r = await importNotion(files, { me, myName, parentId: null, startOrder: kids.get('')?.at(-1)?.order ?? 0, onProgress: setImporting });
      if (r.rootIds[0]) openRead(r.rootIds[0]);
      const lines = [`노션에서 가져왔어요: 페이지 ${r.pages}개${r.images ? ` · 사진 ${r.images}장` : ''}${r.files ? ` · 파일 ${r.files}개` : ''} (📚 라이브러리에 들어갔어요)`];
      if (r.missing.length) lines.push(`zip 안에서 못 찾은 사진 ${r.missing.length}장: ${r.missing.slice(0, 5).join(', ')}${r.missing.length > 5 ? ' …' : ''}`);
      if (r.failed) lines.push(`올리기 실패: ${r.failed}${/permission|unauthorized/i.test(r.failed) ? ' — deploy.bat 를 돌려야 사진 · 파일을 올릴 수 있어요' : ''}`);
      window.alert(lines.join('\n'));
    } catch (e) {
      window.alert(`가져오지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setImporting('');
    }
  };
  const newPage = (parentId: string | null, extra: Partial<ManualPage> = {}): ManualPage => {
    const sib = kids.get(parentId ?? '') ?? [];
    const now = new Date().toISOString();
    return { id: uid(), title: '', icon: '📄', parentId, order: (sib.at(-1)?.order ?? 0) + 1, html: '', createdAt: now, createdBy: me, updatedAt: now, updatedBy: me, updatedName: myName, ...extra };
  };
  const create = async (parentId: string | null) => {
    const p = newPage(parentId);
    await saveManual(p);
    if (parentId) setClosed((s) => new Set([...s].filter((x) => x !== parentId)));
    openEdit(p.id);
  };
  // 📎 파일만 올리기: 파일 이름을 제목으로 새 매뉴얼 (사진은 사진 · 나머지는 받기 칸)
  const [fileUp, setFileUp] = useState('');
  const uploadFilesOnly = async (files: File[]) => {
    if (!files.length) return;
    const base = files[0].name.replace(/\.[^.]+$/, '');
    const p = newPage(null, { title: files.length > 1 ? `${base} 외 ${files.length - 1}개` : base, icon: '📎' });
    let html = '';
    try {
      for (const [i, f] of files.entries()) {
        setFileUp(`올리는 중 ${i + 1}/${files.length}…`);
        if (f.size > 50 * 1024 * 1024) throw new Error(`${f.name}: 50MB 넘는 파일은 못 올려요 — 구글 드라이브에 올리고 매뉴얼 꾸미기 줄의 [드라이브] 로 링크를 넣어 주세요`);
        const url = await uploadManualImage(p.id, f);
        html += /^image\/(png|jpe?g|gif|webp)$/.test(f.type) ? `<p><img src="${url.replace(/"/g, '%22')}" class="mn-img-l"></p>` : fileBlockHtml(url, f.name, f.size);
      }
      await saveManual({ ...p, html });
      openRead(p.id);
    } catch (e) {
      window.alert(`파일을 못 올렸어요: ${e instanceof Error ? e.message : String(e)}${/permission|unauthorized/i.test(String(e)) ? ' — deploy.bat 를 돌려야 파일을 올릴 수 있어요' : ''}`);
    } finally {
      setFileUp('');
    }
  };
  const remove = async (p: ManualPage) => {
    const all: string[] = [];
    const walk = (id: string) => {
      all.push(id);
      (kids.get(id) ?? []).forEach((c) => walk(c.id));
    };
    walk(p.id);
    if (!window.confirm(`'${p.title || '제목 없음'}' ${all.length > 1 ? `와 하위 페이지 ${all.length - 1}개를` : '를'} 지울까요? 되돌릴 수 없어요.`)) return;
    for (const id of all) await deleteManual(id);
    if (all.includes(editId ?? '')) setEditId(p.parentId ?? null);
    if (all.includes(readId ?? '')) setReadId(p.parentId ?? null);
  };
  const move = (p: ManualPage, dir: -1 | 1) => {
    const sib = kids.get(p.parentId && byId.has(p.parentId) ? p.parentId : '') ?? [];
    const i = sib.findIndex((x) => x.id === p.id);
    const o = sib[i + dir];
    if (!o) return;
    void saveManual({ ...p, order: o.order });
    void saveManual({ ...o, order: p.order === o.order ? o.order - dir : p.order });
  };

  // 검색용 글자 (페이지마다 한 번)
  const textOf = useMemo(() => {
    const m = new Map<string, string>();
    const dp = new DOMParser();
    for (const p of list ?? []) {
      const d = dp.parseFromString(`<body>${p.html.replace(/<\/(p|div|h[1-3]|li|pre|blockquote|tr)>/gi, '$& ').replace(/<br\s*\/?>/gi, ' ')}</body>`, 'text/html');
      m.set(p.id, (d.body.textContent ?? '').replace(/\s+/g, ' ').trim());
    }
    return m;
  }, [list]);
  const query = q.trim().toLowerCase();
  const books = kids.get('') ?? [];
  const countIn = (id: string): number => 1 + (kids.get(id) ?? []).reduce((a, c) => a + countIn(c.id), 0);
  // 책마다 첨부 수 (하위 페이지 포함 · 사진은 안 셈): 📎 파일 (올린 것 · 드라이브 칸) · 🔗 그냥 링크
  const attachOf = useMemo(() => {
    const one = new Map<string, { f: number; d: number; l: number }>();
    const dp = new DOMParser();
    for (const pg of list ?? []) {
      const c = { f: 0, d: 0, l: 0 };
      if (pg.html && pg.html.includes('<a')) {
        dp.parseFromString(pg.html, 'text/html').querySelectorAll('a[href]').forEach((a) => {
          if (a.classList.contains('mn-file')) c.f++; // 올린 파일 · 드라이브 칸 모두 '파일'
          else if (/^https?:/i.test(a.getAttribute('href') ?? '')) c.l++;
        });
      }
      one.set(pg.id, c);
    }
    const sum = (id: string): { f: number; d: number; l: number } =>
      (kids.get(id) ?? []).reduce((a, k) => {
        const x = sum(k.id);
        return { f: a.f + x.f, d: a.d + x.d, l: a.l + x.l };
      }, one.get(id) ?? { f: 0, d: 0, l: 0 });
    return sum;
  }, [list, kids]);
  const results = useMemo(() => {
    if (!query || !list) return null;
    const out: { book: ManualPage; pages: { p: ManualPage; path: string; snips: [string, string, string][]; n: number }[] }[] = [];
    const ordered: ManualPage[] = [];
    const walk = (id: string) => (kids.get(id) ?? []).forEach((c) => (ordered.push(c), walk(c.id)));
    walk('');
    for (const p of ordered) {
      const text = textOf.get(p.id) ?? '';
      const low = text.toLowerCase();
      const inTitle = (p.title || '').toLowerCase().includes(query) || (!p.parentId && (p.tags ?? []).some((t) => t.toLowerCase().includes(query.replace(/^#/, ''))));
      const snips: [string, string, string][] = [];
      let n = 0;
      for (let i = low.indexOf(query); i >= 0; i = low.indexOf(query, i + query.length)) {
        n++;
        if (snips.length < 3) snips.push([(i > 40 ? '…' : '') + text.slice(Math.max(0, i - 40), i), text.slice(i, i + query.length), text.slice(i + query.length, i + query.length + 70) + (i + query.length + 70 < text.length ? '…' : '')]);
      }
      if (!n && !inTitle) continue;
      const bk = rootOf(p);
      const trailT: string[] = [];
      for (let x: ManualPage | undefined = p; x && x.id !== bk.id; x = x.parentId ? byId.get(x.parentId) : undefined) trailT.unshift(x.title || '제목 없음');
      let g = out.find((o) => o.book.id === bk.id);
      if (!g) out.push((g = { book: bk, pages: [] }));
      g.pages.push({ p, path: trailT.join(' › '), snips, n });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, list, textOf, kids, byId]);
  const trail: ManualPage[] = [];
  for (let p = cur; p; p = p.parentId ? byId.get(p.parentId) : undefined) trail.unshift(p);

  /** 책 안 페이지 목록 (하위 탭) · edit = 고치기 버튼까지 */
  const row = (p: ManualPage, depth: number, edit: boolean): ReactNode => {
    const ch = kids.get(p.id) ?? [];
    const open = !closed.has(p.id);
    const on = cur?.id === p.id;
    return (
      <div key={p.id}>
        <div className={`mn-row ${on ? 'on' : ''}`} style={{ paddingLeft: 6 + depth * 14 }}>
          <button className="mn-caret" onClick={() => setClosed((s) => (s.has(p.id) ? new Set([...s].filter((x) => x !== p.id)) : new Set([...s, p.id])))} style={{ visibility: ch.length ? 'visible' : 'hidden' }} aria-label={open ? '접기' : '펼치기'}>
            {open ? '▾' : '▸'}
          </button>
          <button className="mn-row-name" onClick={() => (edit ? openEdit(p.id) : openRead(p.id))}>
            <span className="mn-row-ic">{p.icon || '📄'}</span>
            <span className="mn-row-t">{p.title || '제목 없음'}</span>
          </button>
          {edit && !readOnly && (
            <span className="mn-row-act">
              {depth > 0 && (
                <>
                  <button title="위로" onClick={() => move(p, -1)}>
                    ↑
                  </button>
                  <button title="아래로" onClick={() => move(p, 1)}>
                    ↓
                  </button>
                </>
              )}
              <button title="하위 페이지 추가" onClick={() => void create(p.id)}>
                ＋
              </button>
              {canDelete(p) && (
                <button title="지우기" onClick={() => void remove(p)}>
                  🗑
                </button>
              )}
            </span>
          )}
        </div>
        {open && ch.map((c) => row(c, depth + 1, edit))}
      </div>
    );
  };
  const side = (edit: boolean) =>
    book && (edit || countIn(book.id) > 1) ? (
      <aside className={`mn-side ${navOpen ? 'open' : ''}`}>
        <button className="mn-side-toggle" onClick={() => setNavOpen((v) => !v)}>
          {book.icon || '📘'} {book.title || '제목 없음'} 목차 {navOpen ? '▴' : '▾'}
        </button>
        <div className="mn-side-body">
          <div className="mn-tree">{row(book, 0, edit)}</div>
          {edit && !readOnly && (
            <button className="mn-new" onClick={() => void create(cur?.id ?? book.id)}>
              ＋ 하위 페이지
            </button>
          )}
        </div>
      </aside>
    ) : null;

  // ★ 별표 (사람마다) · 컬렉션 태그
  const starred = (b: ManualPage) => (b.starredBy ?? []).includes(me);
  const toggleStar = (b: ManualPage) => void patchManual(b.id, { starredBy: starred(b) ? (b.starredBy ?? []).filter((x) => x !== me) : [...(b.starredBy ?? []), me] });
  // 책 카드 '＋ 컬렉션 넣기' (태그 없는 책)
  const [addTag, setAddTag] = useState<string | null>(null);
  const putTag = async (b: ManualPage, t: string) => {
    setAddTag(null);
    await patchManual(b.id, { tags: [...(b.tags ?? []).filter((x) => x !== t), t] });
  };
  const allTags = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of kids.get('') ?? []) for (const t of b.tags ?? []) m.set(t, (m.get(t) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ko'));
  }, [kids]);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [col, setCol] = useState<{ name: string; ids: Set<string>; orig: string; color: string | null } | null>(null);
  const openCol = (name = '') => setCol({ name, orig: name, color: (name && pickedColors[name]) || null, ids: new Set(books.filter((b) => name && (b.tags ?? []).includes(name)).map((b) => b.id)) });
  const saveCol = async () => {
    if (!col) return;
    const name = col.name.trim().replace(/^#/, '');
    if (!name) return window.alert('컬렉션 이름을 넣어 주세요');
    for (const b of books) {
      const had = (b.tags ?? []).filter((t) => t !== col.orig && t !== name);
      const next = col.ids.has(b.id) ? [...had, name] : had;
      const cur = b.tags ?? [];
      if (next.length !== cur.length || next.some((t) => !cur.includes(t))) await patchManual(b.id, { tags: next });
    }
    // 색: 고른 색 저장 (이름을 바꿨으면 예전 이름 색은 지움)
    const nc = { ...pickedColors };
    if (col.orig && col.orig !== name) delete nc[col.orig];
    if (col.color) nc[name] = col.color;
    else delete nc[name];
    if (JSON.stringify(nc) !== JSON.stringify(pickedColors)) await saveTagColors(nc).catch(() => window.alert('색 저장이 안 됐어요 (권한) — 잠시 뒤 다시 해 주세요'));
    setCol(null);
    setTagFilter(name);
  };
  const dropCol = async () => {
    if (!col?.orig || !window.confirm(`'${col.orig}' 컬렉션을 지울까요? (책은 그대로, 태그만 빠져요)`)) return;
    for (const b of books) if ((b.tags ?? []).includes(col.orig)) await patchManual(b.id, { tags: (b.tags ?? []).filter((t) => t !== col.orig) });
    if (pickedColors[col.orig]) {
      const nc = { ...pickedColors };
      delete nc[col.orig];
      await saveTagColors(nc).catch(() => undefined);
    }
    setCol(null);
    setTagFilter(null);
  };
  // 라이브러리 순서: ★ 별표한 것 → 최근에 추가한 것
  const shelf = useMemo(
    () => [...books].filter((b) => !(b.draft && !b.title && !(b.html || '').trim())).filter((b) => !tagFilter || (b.tags ?? []).includes(tagFilter)).sort((a, b) => Number(starred(b)) - Number(starred(a)) || (b.createdAt || '').localeCompare(a.createdAt || '')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [books, tagFilter, me],
  );

  // 컬렉션(태그)마다 책 색 하나: 있는 태그를 가나다순으로 늘어놓고 색을 차례로 (첫 번째 태그 색 · 태그 없으면 예전처럼 책마다)
  const tagColor = useMemo(() => {
    // 직접 고른 색이 먼저 · 나머지는 아직 안 쓴 기본 색을 차례대로
    const all = [...new Set(books.flatMap((b) => b.tags ?? []))].sort((a, b) => a.localeCompare(b, 'ko'));
    const used = new Set(all.map((t) => pickedColors[t]).filter(Boolean));
    const free = TAG_COLORS.filter((c) => !used.has(c));
    let i = 0;
    return new Map(all.map((t) => [t, pickedColors[t] || (free.length ? free[i++ % free.length] : TAG_COLORS[i++ % TAG_COLORS.length])]));
  }, [books, pickedColors]);
  const colorOf = (b: ManualPage) => (b.tags?.[0] && tagColor.get(b.tags[0])) || bookColor(b.id);
  const bookCard = (b: ManualPage, onClick: () => void, lib = false) => (
    <div key={b.id} role="button" tabIndex={0} className={`mn-book ${addTag === b.id ? 'adding' : ''}`} onClick={onClick} onKeyDown={(e) => e.key === 'Enter' && onClick()} style={{ ['--bk' as string]: colorOf(b) }}>
      <span className="mn-book-cover">
        <span className="mn-book-ic">{b.icon || '📘'}</span>
        <span className="mn-book-t">{b.title || '제목 없음'}</span>
        {lib && !readOnly && (
          <button
            className={`mn-star ${starred(b) ? 'on' : ''}`}
            title={starred(b) ? '별표 빼기' : '별표 — 라이브러리 맨 앞에'}
            onClick={(e) => {
              e.stopPropagation();
              toggleStar(b);
            }}
          >
            {starred(b) ? '★' : '☆'}
          </button>
        )}
      </span>
      <span className="mn-book-info">
        <span className="mn-book-tags">
          {(b.tags ?? []).length ? (
            (b.tags ?? []).map((t) => (
              <button
                key={t}
                className={`mn-tag ${tagFilter === t ? 'on' : ''}`}
                style={{ ['--tg' as string]: tagColor.get(t) }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (lib) setTagFilter(t);
                }}
              >
                # {t}
              </button>
            ))
          ) : readOnly ? (
            <span className="mn-tag none">컬렉션 없음</span>
          ) : (
            <span className="mn-addtag-wrap" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
              <button className="mn-tag none add" title="이 매뉴얼을 컬렉션에 넣기" onClick={() => setAddTag(addTag === b.id ? null : b.id)}>
                ＋ 컬렉션 넣기
              </button>
              {addTag === b.id && (
                <span className="mn-addtag">
                  {allTags.map(([t]) => (
                    <button key={t} style={{ ['--tg' as string]: tagColor.get(t) }} className="mn-tag" onClick={() => void putTag(b, t)}>
                      # {t}
                    </button>
                  ))}
                  <input
                    autoFocus
                    placeholder="새 컬렉션 이름 + Enter"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setAddTag(null);
                      if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                      const t = (e.target as HTMLInputElement).value.trim().replace(/^#/, '');
                      if (t) void putTag(b, t);
                    }}
                  />
                </span>
              )}
            </span>
          )}
        </span>
        {(() => {
          const a = attachOf(b.id);
          return a.f + a.d + a.l ? (
            <span className="mn-book-att" title="이 매뉴얼(하위 페이지 포함)에 든 것 · 사진은 안 셈">
              {a.f > 0 && <span>📎 파일 {a.f}</span>}
              {a.l > 0 && <span>🔗 링크 {a.l}</span>}
            </span>
          ) : null;
        })()}
        {!lib && (
          <span className="mn-book-meta">
            페이지 {countIn(b.id)}개 · {b.updatedName || ''} {fmtTime(b.updatedAt)}
          </span>
        )}
      </span>
    </div>
  );

  return (
    <div className="page mn-page">
      <div className="page-head">
        <h1>📘 매뉴얼</h1>
      </div>
      <div className="seg ord-tabs">
        <button className={view === 'library' ? 'on' : ''} onClick={() => openRead(null)}>
          📚 라이브러리
        </button>
        {!readOnly && (
          <button className={view === 'write' ? 'on' : ''} onClick={() => openEdit(null)}>
            ✏️ 쓰기
          </button>
        )}
      </div>

      {view === 'library' && !readPage && (
        <>
          <div className="mn-libtop">
            <input className="mn-gsearch" placeholder="🔍 모든 매뉴얼에서 찾기 — 제목 · 내용 · #컬렉션" value={q} onChange={(e) => setQ(e.target.value)} />
            {!readOnly && (
              <button className="mn-col-btn" onClick={() => openCol(tagFilter ?? '')}>
                {tagFilter ? '✏️ 이 컬렉션 고치기' : '＋ 컬렉션 만들기'}
              </button>
            )}
          </div>
          {results ? (
            <div className="mn-results">
              <p className="muted small">
                ‘{q.trim()}’ — {results.length ? `${results.length}권 · 페이지 ${results.reduce((a, g) => a + g.pages.length, 0)}곳에서 찾았어요` : '찾는 내용이 없어요'}
              </p>
              {results.map((g) => (
                <section key={g.book.id} className="mn-res-book">
                  <h3>
                    <span className="mn-res-cover" style={{ background: colorOf(g.book) }}>
                      {g.book.icon || '📘'}
                    </span>
                    {g.book.title || '제목 없음'}
                  </h3>
                  {g.pages.map(({ p, path, snips, n }) => (
                    <button key={p.id} className="mn-res" onClick={() => openRead(p.id, q.trim())}>
                      <span className="mn-res-t">
                        {p.icon || '📄'} {path || p.title || '제목 없음'}
                        {n > 0 && <span className="mn-res-n">{n}곳</span>}
                      </span>
                      {snips.map(([a, m, b], i) => (
                        <span key={i} className="mn-res-s">
                          {a}
                          <mark>{m}</mark>
                          {b}
                        </span>
                      ))}
                    </button>
                  ))}
                </section>
              ))}
            </div>
          ) : (
            <>
              <div className="mn-tagbar">
                <button className={`mn-tag big ${!tagFilter ? 'on' : ''}`} onClick={() => setTagFilter(null)}>
                  전체 {books.length}
                </button>
                {allTags.map(([t, n]) => (
                  <button key={t} className={`mn-tag big ${tagFilter === t ? 'on' : ''}`} onClick={() => setTagFilter(tagFilter === t ? null : t)}>
                    # {t} <span className="n">{n}</span>
                  </button>
                ))}
              </div>
              <div className="mn-lib">
                {list === null ? <p className="muted small">불러오는 중…</p> : shelf.length ? shelf.map((b) => bookCard(b, () => openRead(b.id), true)) : <p className="muted">{books.length ? '이 컬렉션에 든 책이 없어요.' : '아직 매뉴얼이 없어요. ✏️ 쓰기에서 새로 쓰거나 노션에서 가져와 주세요.'}</p>}
              </div>
            </>
          )}
        </>
      )}

      {view === 'library' && readPage && (
        <div className={`mn-wrap ${side(false) ? '' : 'solo'}`}>
          {side(false)}
          <section className="mn-main">
            <div className="mn-edit-bar">
              <button className="ghost small" onClick={() => openRead(null)}>
                ← 라이브러리
              </button>
            </div>
            <PageReader
              page={readPage}
              trail={trail}
              subPages={kids.get(readPage.id) ?? []}
              find={find}
              onOpen={(id) => openRead(id)}
              onBack={() => openRead(null)}
              onEdit={readOnly ? undefined : () => openEdit(readPage.id)}
            />
          </section>
        </div>
      )}

      {view === 'write' && !editPage && (
        <div className="mn-start">
          <div className="mn-start-btns">
            <button className="mn-start-btn" onClick={() => void create(null)}>
              <span className="ic">＋</span>
              <b>새로 쓰기</b>
              <span className="muted small">빈 페이지에서 시작</span>
            </button>
            <label className={`mn-start-btn ${importing ? 'busy' : ''}`}>
              <span className="ic">📥</span>
              <b>{importing || '노션에서 가져오기'}</b>
              <span className="muted small">노션 ··· › 내보내기(HTML · 하위 페이지 포함) zip 을 그대로</span>
              <input type="file" accept=".zip,.html,.htm,.md" multiple hidden disabled={!!importing} onChange={(e) => {
                const fs = [...(e.target.files ?? [])];
                e.target.value = '';
                void importFiles(fs);
              }} />
            </label>
            <label className={`mn-start-btn ${fileUp ? 'busy' : ''}`}>
              <span className="ic">📎</span>
              <b>{fileUp || '파일만 올리기'}</b>
              <span className="muted small">PDF · 엑셀 · 한글 · 사진 … (50MB 까지)</span>
              <input type="file" multiple hidden disabled={!!fileUp} onChange={(e) => {
                const fs = [...(e.target.files ?? [])];
                e.target.value = '';
                void uploadFilesOnly(fs);
              }} />
            </label>
            <button className={`mn-start-btn ${pickEdit ? 'on' : ''}`} onClick={() => setPickEdit((v) => !v)}>
              <span className="ic">✏️</span>
              <b>수정하기</b>
              <span className="muted small">이미 올린 것 중에 골라서</span>
            </button>
          </div>
          {pickEdit && (
            <div className="mn-lib">
              {books.length ? books.map((b) => bookCard(b, () => openEdit(b.id))) : <p className="muted">아직 올린 매뉴얼이 없어요.</p>}
            </div>
          )}
          <p className="muted small mn-help">
            쓸 때: 글 안에서 <b>/</b> 를 치면 메뉴가 뜨고, 노션 단축키(<b>#</b> 제목 · <b>&gt;</b> 토글 · <b>-</b> 목록 · <b>[]</b> 체크 · <b>**굵게**</b> · <b>---</b> 등)도 그대로 돼요. 다 쓰면 <b>💾 저장</b>(Ctrl+S)을 눌러야 모두에게 보여요. 이어서 쓰려면 <b>📝 임시 저장</b> — 나만 보이고 라이브러리는 그대로예요.
          </p>
        </div>
      )}

      {col && (
        <div className="mn-modal-bg" onClick={() => setCol(null)}>
          <div className="mn-modal" onClick={(e) => e.stopPropagation()}>
            <h3>{col.orig ? `✏️ '${col.orig}' 컬렉션 고치기` : '＋ 컬렉션 만들기'}</h3>
            <label className="mn-col-name">
              이름 (태그)
              <input autoFocus list="mn-tag-list" placeholder="예: 수출 · 통관 · 신입 교육" value={col.name} onChange={(e) => setCol({ ...col, name: e.target.value })} />
              <datalist id="mn-tag-list">
                {allTags.map(([t]) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </label>
            <div className="mn-col-colors">
              <span>책 색</span>
              <button className={`auto ${col.color ? '' : 'on'}`} title="자동 (안 쓴 색 차례대로)" onClick={() => setCol({ ...col, color: null })}>
                자동
              </button>
              {COLOR_CHOICES.map((c) => (
                <button key={c} className={col.color === c ? 'on' : ''} style={{ background: c }} title={c} onClick={() => setCol({ ...col, color: c })} />
              ))}
            </div>
            <p className="muted small">묶을 매뉴얼을 고르세요 ({col.ids.size}권)</p>
            <div className="mn-col-list">
              {[...books].sort((a, b) => (a.title || '').localeCompare(b.title || '', 'ko')).map((b) => (
                <label key={b.id} className={col.ids.has(b.id) ? 'on' : ''}>
                  <input
                    type="checkbox"
                    checked={col.ids.has(b.id)}
                    onChange={() => {
                      const ids = new Set(col.ids);
                      if (ids.has(b.id)) ids.delete(b.id);
                      else ids.add(b.id);
                      setCol({ ...col, ids });
                    }}
                  />
                  <span>{b.icon || '📘'}</span> {b.title || '제목 없음'}
                  {(b.tags ?? []).filter((t) => t !== col.orig).map((t) => (
                    <span key={t} className="mn-tag">
                      # {t}
                    </span>
                  ))}
                </label>
              ))}
            </div>
            <div className="mn-modal-btns">
              {col.orig && (
                <button className="mn-del-btn" onClick={() => void dropCol()}>
                  🗑 컬렉션 지우기
                </button>
              )}
              <span style={{ flex: 1 }} />
              <button className="ghost" onClick={() => setCol(null)}>
                닫기
              </button>
              <button className="primary" onClick={() => void saveCol()}>
                저장
              </button>
            </div>
          </div>
        </div>
      )}

      {view === 'write' && editPage && (
        <div className="mn-wrap">
          {side(true)}
          <section className="mn-main">
            <div className="mn-edit-bar">
              <button className="ghost small" onClick={() => openRead(null)} title="저장 안 한 건 임시 저장본으로 남아요">
                ← 라이브러리
              </button>
              <span className="mn-edit-right">
                {canDelete(editPage) && (
                  <button className="mn-del-btn" onClick={() => void remove(editPage)} title={editPage.parentId ? '이 페이지와 그 안의 하위 페이지를 지워요' : '이 매뉴얼(책)과 하위 페이지를 모두 지워요'}>
                    🗑 {editPage.parentId ? '이 페이지 지우기' : '이 매뉴얼 지우기'}
                  </button>
                )}
                {!readOnly && (
                  <button className="ghost small mn-draft-btn" disabled={edStatus === 'saving'} onClick={() => void edCtl.current?.save('draft')} title="나만 이어서 쓸 수 있게 · 라이브러리에는 아직 안 바뀜">
                    📝 임시 저장
                  </button>
                )}
                {!readOnly && (
                  <button
                    className={`primary mn-pub-btn ${edStatus === 'dirty' ? 'dirty' : ''}`}
                    disabled={edStatus === 'saving'}
                    title="모두에게 보이게 저장 (Ctrl+S)"
                    onClick={() => void edCtl.current?.save('pub')}
                  >
                    {edStatus === 'saved' ? '✓ 저장됨' : `💾 저장${edStatus === 'dirty' ? ' ●' : ''}`}
                  </button>
                )}
              </span>
            </div>
            <PageEditor key={editPage.id} page={editPage} trail={trail} readOnly={readOnly} me={me} myName={myName} subPages={kids.get(editPage.id) ?? []} onOpen={(id) => openEdit(id)} onAddSub={() => void create(editPage.id)} ctl={edCtl} onStatus={setEdStatus} />
          </section>
        </div>
      )}
    </div>
  );
}

/** 📎 파일 미리보기: 누르면 아래에 펼쳐지고 다시 누르면 접힘 (PDF · 사진 · 동영상 · 소리 · 글자 파일) */
function fileName(a: HTMLAnchorElement) {
  const t = (a.textContent ?? '').replace(/^📎\s*/, '').replace(/\s*·\s*([\d.]+\s*(KB|MB)|드라이브)\s*$/, '').trim();
  if (t) return t;
  try {
    return decodeURIComponent(new URL(a.href).pathname.split('/').pop() ?? '').split('/').pop() ?? '';
  } catch {
    return '';
  }
}
function toggleFilePreview(a: HTMLAnchorElement) {
  const host = (a.closest('p, li, div.mn-callout') as HTMLElement | null) ?? a;
  const next = host.nextElementSibling;
  if (next?.classList.contains('mn-file-prev')) {
    next.remove();
    a.classList.remove('open');
    return;
  }
  const name = fileName(a);
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  const url = a.href;
  const box = document.createElement('div');
  box.className = 'mn-file-prev';
  const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const u = esc(url);
  let view = '';
  const drive = drivePreview(url);
  if (drive) view = `<iframe src="${esc(drive)}" title="${esc(name)}" allow="autoplay" allowfullscreen></iframe>`;
  else if (ext === 'pdf') view = `<iframe src="${u}#view=FitH" title="${esc(name)}"></iframe>`;
  else if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(ext)) view = `<img src="${u}" alt="${esc(name)}">`;
  else if (['mp4', 'webm', 'mov'].includes(ext)) view = `<video src="${u}" controls></video>`;
  else if (['mp3', 'wav', 'm4a'].includes(ext)) view = `<audio src="${u}" controls></audio>`;
  else if (['txt', 'csv', 'md', 'json', 'log'].includes(ext)) view = `<iframe class="text" src="${u}" title="${esc(name)}"></iframe>`;
  else if (['pptx', 'ppsx', 'potx'].includes(ext)) view = `<div class="mn-ppt"><div class="mn-ppt-msg">PPT 불러오는 중…</div></div>`;
  else if (ext === 'ppt') view = `<div class="mn-file-none">옛날 PPT(.ppt)는 미리보기가 안 돼요 — PowerPoint 에서 .pptx 로 다시 저장해 올리거나 ⬇ 받아서 열어 주세요</div>`;
  else view = `<div class="mn-file-none">이 파일(${esc(ext.toUpperCase() || '?')})은 브라우저에서 미리보기가 안 돼요 — ⬇ 받아서 열어 주세요</div>`;
  box.innerHTML = `${view}<div class="mn-file-bar"><span>📎 ${esc(name)}</span><a href="${u}" target="_blank" rel="noreferrer noopener" download="${esc(name)}">⬇ 받기</a><a href="${u}" target="_blank" rel="noreferrer noopener">↗ 새 창</a></div>`;
  host.after(box);
  a.classList.add('open');
  const ppt = box.querySelector<HTMLElement>('.mn-ppt');
  if (ppt) void renderPpt(ppt, url);
}

/** 저장소 주소(…/o/manuals%2F…?alt=media) → 저장소 경로 */
const storagePath = (url: string) => {
  const m = /\/o\/([^?]+)/.exec(url);
  return m ? decodeURIComponent(m[1]) : '';
};
/** PPT(.pptx)를 화면에서 슬라이드로 그림 — 회사 밖 서비스를 거치지 않음 (파일은 우리 서버가 넘겨 줌) */
async function renderPpt(el: HTMLElement, url: string) {
  const msg = el.querySelector<HTMLElement>('.mn-ppt-msg');
  try {
    let buf: ArrayBuffer;
    if (url.startsWith('data:') || url.startsWith('blob:') || DATA_MODE === 'local') buf = await (await fetch(url)).arrayBuffer();
    else {
      const path = storagePath(url);
      if (!path) throw new Error('파일 주소를 못 읽었어요');
      const { b64 } = (await httpsCallable(functions, 'manualFile', { timeout: 60000 })({ path })).data as { b64: string };
      const bin = atob(b64);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      buf = u8.buffer;
    }
    const { init } = await import('pptx-preview'); // 무거워서 PPT 를 열 때만 불러옴
    const w = Math.min(el.clientWidth || 860, 960);
    msg?.remove();
    const holder = document.createElement('div');
    el.appendChild(holder);
    await init(holder, { width: w, height: Math.round((w * 9) / 16) }).preview(buf);
  } catch (e) {
    if (msg) msg.textContent = `PPT 미리보기를 못 했어요: ${(e as Error).message} — ⬇ 받아서 열어 주세요 (처음이면 deploy.bat 가 필요해요)`;
  }
}

/** 완성된 페이지 보기 (라이브러리) — 고치려면 ✏️ 수정 */
function PageReader({ page, trail, subPages, find, onOpen, onBack, onEdit }: { page: ManualPage; trail: ManualPage[]; subPages: ManualPage[]; find?: string; onOpen: (id: string) => void; onBack: () => void; onEdit?: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const html = useMemo(() => sanitizeHtml(page.html), [page.html]);
  useFindHighlight(box, find, page.id + html.length);
  // 📎 파일 칸끼리는 간격 고르게: 두 파일 칸 사이에 빈 줄만 있으면 (들여쓰기가 달라도) 그 빈 줄은 숨김
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const blocks = [...el.querySelectorAll<HTMLElement>('p, div, li, h1, h2, h3')].filter((b) => !b.querySelector('p, div, li, h1, h2, h3, ul, ol, table'));
    const isFile = (b: HTMLElement) => !!b.querySelector('a.mn-file') && !(b.textContent ?? '').replace((b.querySelector('a.mn-file')?.textContent ?? ''), '').trim();
    const blank = (b: HTMLElement) => !(b.textContent ?? '').replace(/[\s\u200B\u00A0]/g, '') && !b.querySelector('img, a, hr, iframe, video');
    let gap: HTMLElement[] = [];
    let afterFile = false;
    for (const b of blocks) {
      if (isFile(b)) {
        if (afterFile) gap.forEach((g) => g.classList.add('mn-gap-hide'));
        gap = [];
        afterFile = true;
      } else if (afterFile && blank(b)) gap.push(b);
      else (afterFile = false), (gap = []);
    }
  }, [html]);
  // 파일만 있는 페이지는 미리보기를 바로 펼쳐 둠
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const files = [...el.querySelectorAll<HTMLAnchorElement>('a.mn-file')];
    if (!files.length) return;
    const rest = (el.textContent ?? '').replace(/\s/g, '').length - files.reduce((n, a) => n + (a.textContent ?? '').replace(/\s/g, '').length, 0);
    if (rest <= 0) files.forEach((a) => !a.classList.contains('open') && toggleFilePreview(a));
  }, [html]);
  return (
    <article className="mn-doc mn-reading">
      <div className="mn-crumbs">
        <button onClick={onBack}>📚 라이브러리</button>
        {trail.map((p) => (
          <span key={p.id}>
            <span className="mn-sep">/</span>
            <button onClick={() => onOpen(p.id)}>
              {p.icon || '📄'} {p.title || '제목 없음'}
            </button>
          </span>
        ))}
        <span className="mn-crumb-right">
          <span className="muted small">
            {page.updatedName ? `${page.updatedName} · ` : ''}
            {fmtTime(page.updatedAt)}
          </span>
          {onEdit && (
            <button className="mn-edit-btn" onClick={onEdit}>
              ✏️ 수정
            </button>
          )}
        </span>
      </div>
      <div className="mn-head">
        <div className="mn-icon static">{page.icon || '📄'}</div>
        <h2 className="mn-title mn-title-read">{page.title || '제목 없음'}</h2>
      </div>
      <div
        ref={box}
        className="mn-body mn-read"
        onClick={(e) => {
          const fa = (e.target as HTMLElement).closest('a.mn-file') as HTMLAnchorElement | null;
          if (fa) {
            e.preventDefault();
            toggleFilePreview(fa);
            return;
          }
          if ((e.target as HTMLElement).closest('.mn-file-prev')) return;
          const th = (e.target as HTMLElement).closest('.mn-toggle-h') as HTMLElement | null;
          if (th?.parentElement?.classList.contains('mn-toggle')) {
            const t = th.parentElement;
            t.setAttribute('data-open', t.getAttribute('data-open') === 'true' ? 'false' : 'true');
          }
          const img = (e.target as HTMLElement).closest('img');
          if (img) window.open(img.src, '_blank', 'noopener');
        }}
        dangerouslySetInnerHTML={{ __html: html || '<p class="muted">비어 있어요</p>' }}
      />
      {subPages.length > 0 && (
        <div className="mn-subs">
          {subPages.map((p) => (
            <button key={p.id} className="mn-sub" onClick={() => onOpen(p.id)}>
              {p.icon || '📄'} {p.title || '제목 없음'}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

/** 문서 하나: 아이콘 · 제목 · 꾸미기 줄 · 본문 (바로 고치고 저절로 저장) */
type EdStatus = '' | 'dirty' | 'saving' | 'saved' | 'drafted' | 'error';
type EdCtl = { save: (k: 'pub' | 'draft') => Promise<boolean> };
function PageEditor({ page, trail, readOnly, me, myName, subPages, onOpen, onAddSub, find, ctl, onStatus }: { page: ManualPage; trail: ManualPage[]; readOnly: boolean; me: string; myName: string; subPages: ManualPage[]; onOpen: (id: string) => void; onAddSub: () => void; find?: string; ctl?: React.MutableRefObject<EdCtl | null>; onStatus?: (s: EdStatus) => void }) {
  const ed = useRef<HTMLDivElement>(null);
  // 임시 저장본이 있으면 그걸 이어서 씀
  const [title, setTitle] = useState(page.draft ? page.draft.title : page.title);
  const [icon, setIcon] = useState(page.draft ? page.draft.icon : page.icon || '📄');
  const [fromDraft, setFromDraft] = useState(!!page.draft);
  const [iconPick, setIconPick] = useState(false);
  const closeIconPick = useCallback(() => setIconPick(false), []);
  const [status, setStatus0] = useState<EdStatus>('');
  const onStatusRef = useRef(onStatus);
  onStatusRef.current = onStatus;
  const setStatus = (x: EdStatus) => {
    setStatus0(x);
    onStatusRef.current?.(x); // 위쪽 저장 버튼도 같이 (저장 안 됨이면 눈에 띄게)
  };
  const dirty = useRef(false);
  const [pal, setPal] = useState<'' | 'fg' | 'bg'>('');
  const [slash, setSlash] = useState<{ x: number; y: number; q: string; i: number } | null>(null);
  const [img, setImg] = useState<{ el: HTMLImageElement; x: number; y: number } | null>(null);
  const [uploading, setUploading] = useState(0);
  const lastHtml = useRef(page.draft ? page.draft.html : page.html);
  // 비었으면 안내 글자 (placeholder)
  const markEmpty = () => {
    const el = ed.current;
    if (el) el.classList.toggle('is-empty', !el.textContent?.trim() && !el.querySelector('img,hr,li,table'));
  };
  const latest = useRef({ page, title, icon });
  latest.current = { page, title, icon };
  const fileIn = useRef<HTMLInputElement>(null);
  const savedRange = useRef<Range | null>(null);

  // 처음 · 다른 사람이 고쳐서 바뀌었을 때 (내가 쓰는 중이 아니면) 본문을 다시 그림
  useEffect(() => {
    const el = ed.current;
    if (!el) return;
    const src = page.draft ? page.draft.html : page.html;
    if (src === lastHtml.current && el.innerHTML) return;
    if ((document.activeElement === el || dirty.current) && el.innerHTML) return; // 쓰는 중 · 저장 안 한 게 있으면 덮지 않음
    el.innerHTML = sanitizeHtml(src) || '<p><br></p>';
    lastHtml.current = src;
    markEmpty();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.html]);
  useFindHighlight(ed, find, page.id);
  // 📎 파일 · 드라이브 칸은 통째로 한 덩어리 (글자처럼 한 자씩 지워지거나 고쳐지지 않게 · Backspace 한 번이면 칸이 통째로 빠짐)
  useEffect(() => {
    const el = ed.current;
    if (!el || readOnly) return;
    const lock = () => el.querySelectorAll<HTMLAnchorElement>('a.mn-file:not([contenteditable])').forEach((x) => x.setAttribute('contenteditable', 'false'));
    lock();
    const mo = new MutationObserver(lock);
    mo.observe(el, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [readOnly]);
  useEffect(() => {
    if (document.activeElement?.classList.contains('mn-title') || dirty.current || page.draft) return;
    setTitle(page.title);
  }, [page.title, page.draft]);

  // 💾 저장 = 모두에게 보이게 (임시 저장본은 지움) · 📝 임시 저장 = 나만 이어서 쓰게 (라이브러리는 그대로)
  //   쓰는 동안은 저장하지 않음 (자동 저장 없음)
  const doSave = useCallback(
    async (kind: 'pub' | 'draft') => {
      const el = ed.current;
      if (!el || readOnly) return false;
      const html = sanitizeHtml(el.innerHTML.replace(/\u200B/g, ''));
      const { page: p, title: t, icon: ic } = latest.current;
      setStatus('saving');
      try {
        if (kind === 'pub') await patchManual(p.id, { title: t, icon: ic, html, draft: null, updatedAt: new Date().toISOString(), updatedBy: me, updatedName: myName });
        else await patchManual(p.id, { draft: { title: t, icon: ic, html, at: new Date().toISOString(), by: me, byName: myName } });
        lastHtml.current = html;
        dirty.current = false;
        setFromDraft(kind === 'draft');
        setStatus(kind === 'pub' ? 'saved' : 'drafted');
        return true;
      } catch {
        setStatus('error');
        return false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [me, myName, readOnly],
  );
  if (ctl) ctl.current = { save: doSave };
  const later = useCallback(() => {
    dirty.current = true;
    setStatus('dirty');
  }, []);
  // Ctrl+S = 💾 저장
  useEffect(() => {
    if (readOnly) return;
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void doSave('pub');
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [doSave, readOnly]);
  // 다른 페이지로 갈 때 · 화면을 닫을 때 남은 것 저장
  // 제목도 내용도 없이 나가면 (하위 페이지도 없으면) 저장하지 않고 지움
  const subsRef = useRef(subPages.length);
  subsRef.current = subPages.length;
  const isBlank = (el: HTMLDivElement | null) => {
    if (!el || readOnly) return false;
    const empty = !(el.textContent ?? '').replace(/[\s\u200B]/g, '') && !el.querySelector('img,a,hr,table,li');
    return empty && !latest.current.title.trim() && subsRef.current === 0 && (!latest.current.page.createdBy || latest.current.page.createdBy === me);
  };
  useEffect(() => {
    const el = ed.current; // 화면을 떠날 때는 ed.current 가 이미 비어 있어서 미리 잡아 둠
    const flush = () => {
      if (isBlank(el)) {
        void deleteManual(latest.current.page.id);
        return;
      }
      // 저장 안 하고 다른 페이지로 가면: 지운 것 없이 임시 저장본으로 남겨 둠 (모두에게 보이는 글은 그대로)
      if (dirty.current) void doSave('draft');
    };
    // 창을 닫으려 할 때 저장 안 한 게 있으면 물어봄
    const warn = (e: BeforeUnloadEvent) => {
      if (!dirty.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doSave]);
  useEffect(() => {
    if (icon !== (page.draft ? page.draft.icon : page.icon || '📄')) later();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [icon]);

  // ---------- 꾸미기 ----------
  const focusEd = () => {
    const el = ed.current;
    if (!el) return;
    if (document.activeElement !== el) {
      el.focus();
      if (savedRange.current) {
        const s = window.getSelection();
        s?.removeAllRanges();
        s?.addRange(savedRange.current);
      }
    }
  };
  const cmd = (c: string, v?: string) => {
    focusEd();
    document.execCommand('styleWithCSS', false, c === 'foreColor' || c === 'hiliteColor' ? 'true' : 'false');
    document.execCommand(c, false, v);
    later();
  };
  /** 캐럿이 있는 블록 (본문 바로 아래 칸) */
  const curBlock = (): HTMLElement | null => {
    const el = ed.current;
    const s = window.getSelection();
    if (!el || !s || !s.rangeCount) return null;
    let n: Node | null = s.anchorNode;
    while (n && n.parentNode !== el && !(n.parentNode as HTMLElement | null)?.classList?.contains('mn-toggle-b') && !(n as HTMLElement).classList?.contains('mn-toggle-h')) n = n.parentNode;
    if (n && n.nodeType === Node.TEXT_NODE) {
      // 본문에 글자가 블록 없이 바로 있으면 <p> 로 감쌈
      const p = document.createElement('p');
      n.parentNode!.insertBefore(p, n);
      p.appendChild(n);
      caretTo(p, true);
      return p;
    }
    return n && n.nodeType === Node.ELEMENT_NODE ? (n as HTMLElement) : null;
  };
  const caretTo = (n: Node, atEnd = false) => {
    const r = document.createRange();
    r.selectNodeContents(n);
    r.collapse(!atEnd);
    const s = window.getSelection();
    s?.removeAllRanges();
    s?.addRange(r);
  };
  const block = (k: BlockKey) => {
    focusEd();
    const el = ed.current!;
    document.execCommand('styleWithCSS', false, 'false');
    if (k === 'image') {
      const s = window.getSelection();
      savedRange.current = s && s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
      fileIn.current?.click();
      return;
    }
    if (k === 'hr') {
      document.execCommand('insertHTML', false, '<hr><p><br></p>');
      return later();
    }
    let b = curBlock();
    if (k === 'toggle') {
      const t = document.createElement('div');
      t.className = 'mn-toggle';
      t.setAttribute('data-open', 'true');
      const h = document.createElement('p');
      h.className = 'mn-toggle-h';
      const plain = b && !b.classList.contains('mn-toggle-h') && ['P', 'H1', 'H2', 'H3'].includes(b.tagName);
      h.innerHTML = plain ? b!.innerHTML || '<br>' : '<br>';
      const body = document.createElement('div');
      body.className = 'mn-toggle-b';
      body.innerHTML = '<p><br></p>';
      t.append(h, body);
      if (plain) b!.replaceWith(t);
      else if (b && b.parentNode) b.after(t);
      else el.appendChild(t);
      caretTo(h, true);
      return later();
    }
    // 콜아웃 안이면 먼저 풀기
    if (b?.classList.contains('mn-callout') && k !== 'callout') {
      const p = document.createElement('p');
      p.innerHTML = b.innerHTML || '<br>';
      b.replaceWith(p);
      caretTo(p, true);
      b = p;
    }
    if (k === 'callout') {
      if (b?.classList.contains('mn-callout')) {
        const p = document.createElement('p');
        p.innerHTML = b.innerHTML || '<br>';
        b.replaceWith(p);
        caretTo(p, true);
      } else {
        const d = document.createElement('div');
        d.className = 'mn-callout';
        d.innerHTML = b && b.tagName !== 'UL' && b.tagName !== 'OL' ? b.innerHTML || '<br>' : '<br>';
        if (b && b.tagName !== 'UL' && b.tagName !== 'OL') b.replaceWith(d);
        else el.appendChild(d);
        caretTo(d, true);
      }
      return later();
    }
    if ((k === 'ul' || k === 'ol' || k === 'todo') && b && b.tagName !== 'UL' && b.tagName !== 'OL') {
      // 글 줄 → 목록: 직접 바꿈 (브라우저 명령은 <p> 안에 목록을 넣어 버려서)
      const list = document.createElement(k === 'ol' ? 'ol' : 'ul');
      if (k === 'todo') list.className = 'mn-todo';
      const li = document.createElement('li');
      if (k === 'todo') li.setAttribute('data-checked', 'false');
      li.innerHTML = b.innerHTML || '<br>';
      list.appendChild(li);
      b.replaceWith(list);
      caretTo(li, true);
      return later();
    }
    if (k === 'ul' || k === 'ol' || k === 'todo') {
      const inTodo = b?.tagName === 'UL' && b.classList.contains('mn-todo');
      if (k === 'todo') {
        if (inTodo) {
          document.execCommand('insertUnorderedList');
        } else {
          if (b?.tagName !== 'UL') document.execCommand('insertUnorderedList');
          const ul = curBlock();
          if (ul?.tagName === 'UL') {
            ul.classList.add('mn-todo');
            ul.querySelectorAll('li').forEach((li) => !li.hasAttribute('data-checked') && li.setAttribute('data-checked', 'false'));
          }
        }
      } else {
        if (inTodo && k === 'ul') {
          b!.classList.remove('mn-todo');
          b!.querySelectorAll('li').forEach((li) => li.removeAttribute('data-checked'));
        } else document.execCommand(k === 'ul' ? 'insertUnorderedList' : 'insertOrderedList');
      }
      return later();
    }
    const tag = { p: 'p', h1: 'h1', h2: 'h2', h3: 'h3', quote: 'blockquote', code: 'pre' }[k];
    document.execCommand('formatBlock', false, `<${tag}>`);
    later();
  };
  const link = () => {
    const s = window.getSelection();
    const r = s && s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
    const url = window.prompt('링크 주소 (https://…)');
    if (!url) return;
    const u = /^(https?:|mailto:)/i.test(url) ? url : `https://${url}`;
    focusEd();
    if (r) {
      s?.removeAllRanges();
      s?.addRange(r);
    }
    if (r && r.collapsed) document.execCommand('insertHTML', false, `<a href="${u.replace(/"/g, '%22')}" target="_blank" rel="noreferrer noopener">${u.replace(/</g, '&lt;')}</a>`);
    else document.execCommand('createLink', false, u);
    later();
  };
  /** 구글 드라이브 링크 → 📎 칸 (누르면 드라이브 미리보기 · 우리 저장소를 안 써서 요금 없음) */
  const driveLink = () => {
    const s = window.getSelection();
    const r = s && s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
    const url = window.prompt('구글 드라이브 · 문서 · 슬라이드 링크 (드라이브에서 [공유] → 링크 복사)');
    if (!url) return;
    if (!drivePreview(url.trim())) return void window.alert('구글 드라이브 · 문서 · 슬라이드 · 시트 링크가 아니에요');
    const name = window.prompt('보일 이름 (예: 출고 교육 영상)', '') || '드라이브 파일';
    focusEd();
    if (r) {
      s?.removeAllRanges();
      s?.addRange(r);
    }
    document.execCommand('insertHTML', false, `${driveBlockHtml(url.trim(), name.trim())}<p><br></p>`);
    later();
  };
  /** 사진은 사진으로 · 그 밖의 파일은 📎 첨부 칸으로 */
  const insertImages = async (files: File[]) => {
    const imgs = files;
    if (!imgs.length) return;
    setUploading((n) => n + imgs.length);
    for (const f of imgs) {
      try {
        if (f.size > 50 * 1024 * 1024) throw new Error('50MB 넘는 파일은 못 올려요 — 구글 드라이브에 올리고 꾸미기 줄의 [드라이브] 로 링크를 넣어 주세요');
        const url = await uploadManualImage(page.id, f);
        focusEd();
        const isImg = /^image\/(png|jpe?g|gif|webp)$/.test(f.type);
        document.execCommand('insertHTML', false, isImg ? `<p><img src="${url.replace(/"/g, '%22')}" alt="${f.name.replace(/["<>]/g, '')}" class="mn-img-l"></p><p><br></p>` : `${fileBlockHtml(url, f.name, f.size)}<p><br></p>`);
        later();
      } catch (e) {
        window.alert(`파일을 못 올렸어요: ${(e as Error).message}`);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  // ---------- '/' 메뉴 · 마크다운처럼 바로 바꾸기 ----------
  const slashItems = slash ? BLOCKS.filter((b) => !slash.q || b.words.includes(slash.q.toLowerCase()) || b.label.includes(slash.q)) : [];
  const checkSlash = () => {
    const b = curBlock();
    const s = window.getSelection();
    const t = b?.textContent ?? '';
    if (!b || !s?.isCollapsed || !/^\/[^\s/]{0,12}$/.test(t)) return setSlash(null);
    const r = s.getRangeAt(0).getBoundingClientRect();
    const box = b.getBoundingClientRect();
    setSlash((o) => ({ x: (r.left || box.left) + window.scrollX, y: (r.bottom || box.bottom) + window.scrollY + 4, q: t.slice(1), i: o && o.q === t.slice(1) ? o.i : 0 }));
  };
  const pickSlash = (k: BlockKey) => {
    const b = curBlock();
    if (b) {
      if (b.tagName === 'UL' || b.tagName === 'OL') {
        const li = window.getSelection()?.anchorNode?.parentElement?.closest('li');
        if (li) li.innerHTML = '<br>';
      } else b.innerHTML = '<br>';
      caretTo(b.tagName === 'UL' || b.tagName === 'OL' ? (b.querySelector('li') ?? b) : b);
    }
    setSlash(null);
    block(k);
  };
  /** 고른 글자를 <code> 등으로 감싸기 (이미 감싸져 있으면 풀기) */
  const wrapInline = (tag: 'code') => {
    focusEd();
    const s = window.getSelection();
    if (!s || !s.rangeCount) return;
    const r = s.getRangeAt(0);
    const n = r.commonAncestorContainer;
    const inside = (n.nodeType === Node.ELEMENT_NODE ? (n as HTMLElement) : n.parentElement)?.closest(tag);
    if (inside && ed.current?.contains(inside)) {
      inside.replaceWith(...inside.childNodes);
      return later();
    }
    if (r.collapsed) return;
    const w = document.createElement(tag);
    w.appendChild(r.extractContents());
    r.insertNode(w);
    const after = document.createTextNode('\u200B');
    w.after(after);
    const rr = document.createRange();
    rr.setStart(after, 1);
    rr.collapse(true);
    s.removeAllRanges();
    s.addRange(rr);
    later();
  };
  /** 방금 친 글자로 **…** 같은 게 닫히면 꾸미기로 바꿈 → 바꿨으면 true */
  const inlineMd = (ch: string): boolean => {
    const s = window.getSelection();
    if (!s || !s.isCollapsed || !s.anchorNode || s.anchorNode.nodeType !== Node.TEXT_NODE) return false;
    const node = s.anchorNode as Text;
    if (node.parentElement?.closest('code, pre')) return false;
    const before = node.data.slice(0, s.anchorOffset) + ch;
    // [규칙, 태그, 앞뒤 기호 길이]
    const rules: [RegExp, string, number][] =
      ch === '*' ? [[/\*\*([^*]+)\*\*$/, 'b', 2], [/(?:^|[^*])\*([^*\s][^*]*)\*$/, 'i', 1]]
      : ch === '_' ? [[/__([^_]+)__$/, 'b', 2], [/(?:^|[^_\w])_([^_\s][^_]*)_$/, 'i', 1]]
      : ch === '`' ? [[/`([^`]+)`$/, 'code', 1]]
      : [[/~~([^~]+)~~$/, 's', 2], [/(?:^|[^~])~([^~\s][^~]*)~$/, 's', 1]];
    for (const [re, tag, d] of rules) {
      const m = before.match(re);
      if (!m) continue;
      const inner = m[1];
      const start = s.anchorOffset - (inner.length + 2 * d - 1);
      if (start < 0) continue;
      const r = document.createRange();
      r.setStart(node, start);
      r.setEnd(node, s.anchorOffset);
      r.deleteContents();
      const el = document.createElement(tag);
      el.textContent = inner;
      r.insertNode(el);
      const after = document.createTextNode('\u200B');
      el.after(after);
      const rr = document.createRange();
      rr.setStart(after, 1);
      rr.collapse(true);
      s.removeAllRanges();
      s.addRange(rr);
      later();
      return true;
    }
    return false;
  };
  const onKeyDown = (e: RKeyboardEvent<HTMLDivElement>) => {
    if (slash && slashItems.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setSlash({ ...slash, i: (slash.i + (e.key === 'ArrowDown' ? 1 : -1) + slashItems.length) % slashItems.length });
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        pickSlash(slashItems[Math.min(slash.i, slashItems.length - 1)].key);
        return;
      }
      if (e.key === 'Escape') return setSlash(null);
    }
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    // 노션 단축키: Ctrl+B 굵게 · I 기울임 · U 밑줄 · Shift+S 취소선 · E 코드 · K 링크 · Shift+H 형광펜
    if (mod && !e.shiftKey && !e.altKey && ['b', 'i', 'u'].includes(key)) {
      e.preventDefault();
      cmd(key === 'b' ? 'bold' : key === 'i' ? 'italic' : 'underline');
      return;
    }
    if (mod && e.shiftKey && !e.altKey && (key === 's' || e.code === 'KeyS')) {
      e.preventDefault();
      cmd('strikeThrough');
      return;
    }
    if (mod && e.shiftKey && !e.altKey && (key === 'h' || e.code === 'KeyH')) {
      e.preventDefault();
      cmd('hiliteColor', '#fff5c2');
      return;
    }
    if (mod && !e.shiftKey && !e.altKey && key === 'e') {
      e.preventDefault();
      wrapInline('code');
      return;
    }
    if (mod && !e.shiftKey && !e.altKey && key === 'k') {
      e.preventDefault();
      link();
      return;
    }
    // Ctrl+Alt+0~8: 본문 · 제목1~3 · 체크리스트 · 글머리 · 번호 · 토글 · 코드
    if (mod && e.altKey && /^Digit[0-8]$/.test(e.code)) {
      e.preventDefault();
      const k = (['p', 'h1', 'h2', 'h3', 'todo', 'ul', 'ol', 'toggle', 'code'] as BlockKey[])[Number(e.code.slice(5))];
      block(k);
      return;
    }
    // 목록에서 Tab = 들여쓰기 · Shift+Tab = 내어쓰기
    if (e.key === 'Tab') {
      const n = window.getSelection()?.anchorNode;
      const inLi = (n?.nodeType === Node.ELEMENT_NODE ? (n as HTMLElement) : n?.parentElement)?.closest('li');
      e.preventDefault();
      if (inLi) {
        document.execCommand(e.shiftKey ? 'outdent' : 'indent');
        later();
        return;
      }
      // 목록이 아닌 줄: Tab = 한 칸 들여쓰기 · Shift+Tab = 한 칸 내어쓰기 (📎 파일 칸 줄도)
      const root = ed.current;
      const sel = window.getSelection();
      let b = (n?.nodeType === Node.ELEMENT_NODE ? (n as HTMLElement) : n?.parentElement)?.closest<HTMLElement>('p, h1, h2, h3, blockquote, pre, .mn-callout, .mn-toggle') ?? null;
      if (!b && n === root && sel?.rangeCount) b = (root?.childNodes[sel.getRangeAt(0).startOffset] as HTMLElement) ?? null; // 파일 칸만 있는 줄
      if (!root || !b || !root.contains(b) || b === root) return;
      const par = b.parentElement!;
      if (!e.shiftKey) {
        const prev = b.previousElementSibling;
        if (prev?.classList.contains('mn-indent')) prev.appendChild(b); // 바로 위가 들여쓴 묶음이면 거기에 붙임
        else {
          const d = document.createElement('div');
          d.className = 'mn-indent';
          par.insertBefore(d, b);
          d.appendChild(b);
        }
      } else if (par.classList.contains('mn-indent')) {
        // 묶음에서 빼기: 뒤에 남은 줄들은 새 묶음으로 따라감
        const after = [...par.children].slice([...par.children].indexOf(b) + 1);
        par.parentElement!.insertBefore(b, par.nextSibling);
        if (after.length) {
          const d = document.createElement('div');
          d.className = 'mn-indent';
          after.forEach((x) => d.appendChild(x));
          b.after(d);
        }
        if (!par.children.length) par.remove();
      } else return;
      // 커서는 옮긴 줄 끝에 (다시 Tab · Shift+Tab 해도 같은 줄)
      if (sel) {
        const r = document.createRange();
        r.selectNodeContents(b);
        r.collapse(false);
        sel.removeAllRanges();
        sel.addRange(r);
      }
      later();
      return;
    }
    // 노션처럼 줄 맨 앞에 치고 띄어쓰기 (> 는 Enter 도)
    if (e.key === ' ' || (e.key === 'Enter' && !e.shiftKey && !slash)) {
      const b = curBlock();
      const t = (b?.textContent ?? '').replace(/\u200B/g, '');
      const map: Record<string, BlockKey> = { '#': 'h1', '##': 'h2', '###': 'h3', '-': 'ul', '*': 'ul', '+': 'ul', '1.': 'ol', 'a.': 'ol', 'i.': 'ol', '[]': 'todo', '[ ]': 'todo', '>': 'toggle', '"': 'quote', '“': 'quote', '|': 'quote', '!': 'callout' };
      const k = e.key === 'Enter' ? (t === '>' ? 'toggle' : undefined) : map[t];
      if (b && k && b.tagName === 'P' && !b.classList.contains('mn-toggle-h')) {
        e.preventDefault();
        b.innerHTML = '<br>';
        caretTo(b);
        block(k);
        return;
      }
    }
    // --- → 구분선 · ``` → 코드 블록 (세 번째 글자를 치는 순간)
    if ((e.key === '-' || e.key === '`') && !mod) {
      const b = curBlock();
      const t = (b?.textContent ?? '').replace(/\u200B/g, '');
      if (b && b.tagName === 'P' && !b.classList.contains('mn-toggle-h') && t === e.key.repeat(2)) {
        e.preventDefault();
        if (e.key === '-') {
          const p = document.createElement('p');
          p.innerHTML = '<br>';
          b.replaceWith(document.createElement('hr'), p);
          caretTo(p);
          later();
        } else {
          b.innerHTML = '<br>';
          caretTo(b);
          block('code');
        }
        return;
      }
    }
    // 글 안 마크다운: **굵게** *기울임* `코드` ~취소선~ (닫는 글자를 치는 순간)
    if ((e.key === '*' || e.key === '`' || e.key === '~' || e.key === '_') && !mod && inlineMd(e.key)) {
      e.preventDefault();
      return;
    }
    // 토글 제목에서 Enter → 펼쳐서 안쪽 첫 줄로
    if (e.key === 'Enter' && !e.shiftKey && !slash) {
      const b = curBlock();
      if (b?.classList.contains('mn-toggle-h')) {
        e.preventDefault();
        const t = b.parentElement!;
        t.setAttribute('data-open', 'true');
        let body = t.querySelector(':scope > .mn-toggle-b');
        if (!body) {
          body = document.createElement('div');
          body.className = 'mn-toggle-b';
          t.appendChild(body);
        }
        const first = body.firstElementChild as HTMLElement | null;
        const p = first && first.tagName === 'P' && !first.textContent?.trim() && !first.querySelector('img') ? first : document.createElement('p');
        if (p !== first) {
          p.innerHTML = '<br>';
          body.prepend(p);
        }
        caretTo(p);
        later();
        return;
      }
    }
    // 콜아웃 · 인용에서 Enter → 다음 줄은 보통 글 (상자 안에서 줄 바꿈은 Shift+Enter)
    if (e.key === 'Enter' && !e.shiftKey && !slash) {
      const b = curBlock();
      if (b && (b.classList.contains('mn-callout') || b.tagName === 'BLOCKQUOTE')) {
        e.preventDefault();
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        b.after(p);
        caretTo(p);
        later();
        return;
      }
    }
    // 빈 체크리스트 줄에서 Enter 두 번 → 목록 끝
    if (e.key === 'Enter' && !e.shiftKey) {
      const li = window.getSelection()?.anchorNode?.parentElement?.closest('li') ?? (window.getSelection()?.anchorNode as HTMLElement | null)?.closest?.('li');
      if (li && li.parentElement?.classList.contains('mn-todo')) window.setTimeout(() => {
        const n = window.getSelection()?.anchorNode;
        const nl = (n?.nodeType === Node.ELEMENT_NODE ? (n as HTMLElement) : n?.parentElement)?.closest('li');
        if (nl && nl !== li) nl.setAttribute('data-checked', 'false');
      });
    }
  };

  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    // 체크리스트: 왼쪽 네모를 누르면 체크
    if (t.tagName === 'LI' && t.parentElement?.classList.contains('mn-todo')) {
      const x = e.clientX - t.getBoundingClientRect().left;
      if (x < 26) {
        t.setAttribute('data-checked', t.getAttribute('data-checked') === 'true' ? 'false' : 'true');
        if (readOnly) return;
        later();
        return;
      }
    }
    // 토글: 제목 왼쪽 ▸ 를 누르면 접고 펴기
    const th = t.closest('.mn-toggle-h') as HTMLElement | null;
    if (th && th.parentElement?.classList.contains('mn-toggle') && e.clientX - th.getBoundingClientRect().left < 24) {
      const tg = th.parentElement;
      tg.setAttribute('data-open', tg.getAttribute('data-open') === 'true' ? 'false' : 'true');
      if (!readOnly) later();
      return;
    }
    if (t.tagName === 'IMG' && !readOnly) {
      const r = t.getBoundingClientRect();
      setImg({ el: t as HTMLImageElement, x: r.left + window.scrollX, y: r.top + window.scrollY });
    } else setImg(null);
  };
  const imgSize = (c: 'mn-img-s' | 'mn-img-m' | 'mn-img-l') => {
    if (!img) return;
    img.el.classList.remove('mn-img-s', 'mn-img-m', 'mn-img-l');
    img.el.classList.add(c);
    const r = img.el.getBoundingClientRect();
    setImg({ ...img, x: r.left + window.scrollX, y: r.top + window.scrollY });
    later();
  };

  const Btn = ({ on, title: t, children, wide }: { on: () => void; title: string; children: ReactNode; wide?: boolean }) => (
    <button
      className={`mn-tb ${wide ? 'wide' : ''}`}
      title={t}
      onMouseDown={(e) => {
        e.preventDefault();
        on();
      }}
    >
      {children}
    </button>
  );

  return (
    <article className="mn-doc">
      <div className="mn-crumbs">
        {trail.map((p, i) => (
          <span key={p.id}>
            {i > 0 && <span className="mn-sep">/</span>}
            <button onClick={() => onOpen(p.id)}>
              {p.icon || '📄'} {p.title || '제목 없음'}
            </button>
          </span>
        ))}
        <span className="mn-status">
          {uploading > 0 ? `📤 올리는 중 (${uploading})…` : status === 'dirty' ? '● 저장 안 됨' : status === 'saving' ? '저장 중…' : status === 'saved' ? '✓ 저장됨 · 모두에게 보여요' : status === 'drafted' ? '📝 임시 저장됨 · 아직 나만 봐요' : status === 'error' ? '⚠ 저장 못 함 — 인터넷 확인' : ''}

          {page.updatedAt && <span className="muted"> · 마지막 수정 {page.updatedName ? `${page.updatedName} ` : ''}{fmtTime(page.updatedAt)}</span>}
        </span>
      </div>

      {fromDraft && !readOnly && (
        <div className="mn-draft-note">📝 임시 저장본을 이어서 쓰는 중이에요{page.draft?.at ? ` (${page.draft.byName ?? ''} ${fmtTime(page.draft.at)})` : ''} · 라이브러리에는 아직 예전 글이 보여요. 다 쓰면 <b>💾 저장</b>을 눌러 주세요.</div>
      )}
      <div className="mn-head">
        <div className="mn-icon-wrap">
          <button className="mn-icon" disabled={readOnly} onClick={() => setIconPick((v) => !v)} title="아이콘 바꾸기">
            {icon}
          </button>
          {iconPick && (
            <IconPicker
              onClose={closeIconPick}
              onPick={(x) => {
                setIcon(x);
                setIconPick(false);
                later();
              }}
            />
          )}
        </div>
        <input
          className="mn-title"
          value={title}
          readOnly={readOnly}
          placeholder="제목 없음"
          onChange={(e) => {
            setTitle(e.target.value);
            later();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              ed.current?.focus();
            }
          }}
        />
      </div>

      {!readOnly && (
        <div className="mn-toolbar">
          <select
            className="mn-tb-sel"
            value=""
            title="블록 바꾸기"
            onMouseDown={() => {
              const s = window.getSelection();
              savedRange.current = s && s.rangeCount && ed.current?.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : savedRange.current;
            }}
            onChange={(e) => e.target.value && block(e.target.value as BlockKey)}
          >
            <option value="">글 모양 ▾</option>
            {BLOCKS.map((b) => (
              <option key={b.key} value={b.key}>
                {b.icon} {b.label}
              </option>
            ))}
          </select>
          <span className="mn-tb-gap" />
          <Btn on={() => block('h1')} title="제목 1 (# 띄어쓰기)">
            H1
          </Btn>
          <Btn on={() => block('h2')} title="제목 2 (## 띄어쓰기)">
            H2
          </Btn>
          <Btn on={() => block('h3')} title="제목 3 (### 띄어쓰기)">
            H3
          </Btn>
          <span className="mn-tb-gap" />
          <Btn on={() => cmd('bold')} title="굵게 (Ctrl+B)">
            <b>B</b>
          </Btn>
          <Btn on={() => cmd('italic')} title="기울임 (Ctrl+I)">
            <i>I</i>
          </Btn>
          <Btn on={() => cmd('underline')} title="밑줄 (Ctrl+U)">
            <u>U</u>
          </Btn>
          <Btn on={() => cmd('strikeThrough')} title="취소선 (Ctrl+Shift+S)">
            <s>S</s>
          </Btn>
          <span className="mn-pal-wrap">
            <Btn on={() => setPal(pal === 'fg' ? '' : 'fg')} title="글자색">
              <span className="mn-a-fg">A</span>
            </Btn>
            <Btn on={() => setPal(pal === 'bg' ? '' : 'bg')} title="형광펜 (배경색)">
              <span className="mn-a-bg">A</span>
            </Btn>
            {pal && (
              <div className="mn-pal">
                <div className="muted small">{pal === 'fg' ? '글자색' : '형광펜'}</div>
                {COLORS.map((c) => (
                  <button
                    key={c.name}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      cmd(pal === 'fg' ? 'foreColor' : 'hiliteColor', pal === 'fg' ? (c.fg === 'inherit' ? '#3a2f2c' : c.fg) : c.bg);
                      setPal('');
                    }}
                  >
                    <span className="mn-sw" style={pal === 'fg' ? { color: c.fg } : { background: c.bg }}>
                      A
                    </span>
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </span>
          <span className="mn-tb-gap" />
          <Btn on={() => block('ul')} title="글머리 목록 (- 띄어쓰기)">
            •≡
          </Btn>
          <Btn on={() => block('ol')} title="번호 목록 (1. 띄어쓰기)">
            1.≡
          </Btn>
          <Btn on={() => block('todo')} title="체크리스트 ([] 띄어쓰기)">
            ☑
          </Btn>
          <Btn on={() => block('quote')} title="인용 (&quot; 띄어쓰기)">
            ❝
          </Btn>
          <Btn on={() => block('callout')} title="💡 콜아웃 (! 띄어쓰기)">
            💡
          </Btn>
          <Btn on={() => block('toggle')} title="▸ 토글 (> 띄어쓰기 · Ctrl+Alt+7)">
            ▸
          </Btn>
          <Btn on={() => block('code')} title="코드 블록 (``` · Ctrl+Alt+8) — 글 안 코드는 Ctrl+E">
            {'</>'}
          </Btn>
          <Btn on={() => block('hr')} title="구분선 (--- 치기)">
            —
          </Btn>
          <span className="mn-tb-gap" />
          <Btn on={() => cmd('justifyLeft')} title="왼쪽 정렬">
            ⇤
          </Btn>
          <Btn on={() => cmd('justifyCenter')} title="가운데 정렬">
            ≡
          </Btn>
          <span className="mn-tb-gap" />
          <Btn on={link} title="링크 (Ctrl+K)">
            🔗
          </Btn>
          <Btn on={() => block('image')} title="사진 넣기 (붙여넣기 · 끌어다 놓기도 돼요)" wide>
            🖼 사진
          </Btn>
          <Btn on={() => block('image')} title="파일 첨부 (PDF · 엑셀 · 한글 등 · 끌어다 놓기도 돼요)" wide>
            📎 파일
          </Btn>
          <Btn on={driveLink} title="구글 드라이브 링크 넣기 — 큰 파일 · 영상은 드라이브에 올리고 링크로 (누르면 미리보기)" wide>
            🟢 드라이브
          </Btn>
          <Btn
            on={() => {
              cmd('removeFormat');
              cmd('unlink');
            }}
            title="꾸미기 지우기"
          >
            ⌫
          </Btn>
        </div>
      )}
      <input
        ref={fileIn}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          void insertImages([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />

      <div
        ref={ed}
        className="mn-body"
        contentEditable={!readOnly}
        spellCheck={false}
        suppressContentEditableWarning
        data-ph="여기에 쓰세요 — '/' 를 치면 블록 메뉴"
        onFocus={() => document.execCommand('defaultParagraphSeparator', false, 'p')}
        onInput={() => {
          markEmpty();
          later();
          checkSlash();
        }}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => !['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key) && checkSlash()}
        onClick={onClick}
        onBlur={() => {
          const s = window.getSelection();
          if (s && s.rangeCount && ed.current?.contains(s.anchorNode)) savedRange.current = s.getRangeAt(0).cloneRange();
          window.setTimeout(() => setSlash(null), 150);
        }}
        onPaste={(e) => {
          if (readOnly) return;
          const files = [...e.clipboardData.files];
          if (files.length) {
            e.preventDefault();
            void insertImages(files);
            return;
          }
          // 드라이브 링크 하나만 붙여넣으면 📎 드라이브 칸으로
          const plain = e.clipboardData.getData('text/plain').trim();
          if (plain && !/\s/.test(plain) && drivePreview(plain)) {
            e.preventDefault();
            document.execCommand('insertHTML', false, `${driveBlockHtml(plain, '드라이브 파일')}<p><br></p>`);
            later();
            return;
          }
          const html = e.clipboardData.getData('text/html');
          if (html) {
            e.preventDefault();
            document.execCommand('insertHTML', false, sanitizeHtml(html));
            later();
          }
        }}
        onDrop={(e) => {
          if (readOnly) return;
          const files = [...e.dataTransfer.files];
          if (files.length) {
            e.preventDefault();
            const pos = (document as Document & { caretRangeFromPoint?: (x: number, y: number) => Range | null }).caretRangeFromPoint?.(e.clientX, e.clientY);
            if (pos) {
              const s = window.getSelection();
              s?.removeAllRanges();
              s?.addRange(pos);
              savedRange.current = pos;
            }
            void insertImages(files);
          }
        }}
      />
      <FileGapTool ed={ed} off={readOnly} />

      {slash && slashItems.length > 0 && (
        <div className="mn-slash" style={{ left: slash.x, top: slash.y }}>
          <div className="muted small">블록</div>
          {slashItems.map((b, i) => (
            <button
              key={b.key}
              className={i === slash.i ? 'on' : ''}
              onMouseDown={(e) => {
                e.preventDefault();
                pickSlash(b.key);
              }}
            >
              <span className="mn-sl-ic">{b.icon}</span>
              <span>
                <b>{b.label}</b>
                <span className="muted small"> {b.hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      {img && (
        <div className="mn-imgbar" style={{ left: img.x, top: Math.max(0, img.y - 38) }}>
          <button onMouseDown={(e) => (e.preventDefault(), imgSize('mn-img-s'))}>작게</button>
          <button onMouseDown={(e) => (e.preventDefault(), imgSize('mn-img-m'))}>중간</button>
          <button onMouseDown={(e) => (e.preventDefault(), imgSize('mn-img-l'))}>크게</button>
          <button
            onMouseDown={(e) => {
              e.preventDefault();
              img.el.remove();
              setImg(null);
              later();
            }}
          >
            🗑 지우기
          </button>
        </div>
      )}

      {/* 하위 페이지 */}
      {(subPages.length > 0 || !readOnly) && (
        <div className="mn-subs">
          {subPages.map((p) => (
            <button key={p.id} className="mn-sub" onClick={() => onOpen(p.id)}>
              {p.icon || '📄'} <u>{p.title || '제목 없음'}</u>
            </button>
          ))}
          {!readOnly && (
            <button className="mn-sub add" onClick={onAddSub}>
              ＋ 하위 페이지
            </button>
          )}
        </div>
      )}
    </article>
  );
}

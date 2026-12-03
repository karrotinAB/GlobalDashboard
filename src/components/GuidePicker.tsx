// 📘 글사부 설명 모드: 목차에서 보여줄 장 고르기 (저장) → 설명 시작하면 고른 장만
import { useEffect, useState } from 'react';
import { GUIDE_DECK, readGuidePick, readStars, saveGuidePick, setStarOnly } from '../lib/guideDeck';
import { tocOf } from '../lib/presentDeck';
import { startPresent } from './PresentMode';

const FIXED = new Set(['cover', 'end']); // 늘 들어감
export default function GuidePicker() {
  const toc = tocOf(GUIDE_DECK);
  const allIds = GUIDE_DECK.map((s) => s.id).filter((id) => !FIXED.has(id));
  const [pick, setPick] = useState<Set<string>>(() => new Set(readGuidePick() ?? allIds));
  const [saved, setSaved] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  // ⭐ 발표하며 별표 친 장
  const [stars, setStars] = useState(readStars);
  useEffect(() => {
    const f = () => setStars(readStars());
    window.addEventListener('gd-guide-stars', f);
    window.addEventListener('focus', f);
    return () => {
      window.removeEventListener('gd-guide-stars', f);
      window.removeEventListener('focus', f);
    };
  }, []);
  const starIds = allIds.filter((id) => stars.has(id));
  const flip = (ids: string[], on: boolean) => {
    const n = new Set(pick);
    ids.forEach((id) => (on ? n.add(id) : n.delete(id)));
    setPick(n);
    setSaved(false);
  };
  const save = () => {
    saveGuidePick(pick.size === allIds.length ? null : allIds.filter((id) => pick.has(id)));
    setSaved(true);
  };
  const n = allIds.filter((id) => pick.has(id)).length;
  return (
    <div className="gp">
      <div className="gp-tools small">
        <span>
          고른 장 <b>{n}</b> / {allIds.length} <span className="muted">(표지 · 마무리는 늘 들어가요)</span>
        </span>
        <button className="link small" onClick={() => flip(allIds, true)}>
          전체 선택
        </button>
        <button className="link small" onClick={() => flip(allIds, false)}>
          전체 해제
        </button>
        <button
          className="link small"
          disabled={!starIds.length}
          onClick={() => {
            setPick(new Set(starIds));
            setSaved(false);
          }}
          title="발표하며 ☆ 를 눌러 표시한 장만 고르기"
        >
          ★ 별표만 고르기 ({starIds.length})
        </button>
      </div>
      <div className="gp-toc">
        {toc.map((g) => {
          const ids = g.steps.map((x) => GUIDE_DECK[x.i].id).filter((id) => !FIXED.has(id));
          if (!ids.length) return null;
          const on = ids.filter((id) => pick.has(id)).length;
          return (
            <div key={g.section} className={`gp-sec ${on ? 'on' : ''}`}>
              <div className="gp-sec-h">
                <label>
                  <input
                    type="checkbox"
                    checked={on === ids.length}
                    ref={(el) => {
                      if (el) el.indeterminate = on > 0 && on < ids.length;
                    }}
                    onChange={(e) => flip(ids, e.target.checked)}
                  />
                  <b>{g.section}</b>
                  {ids.some((id) => GUIDE_DECK.find((s) => s.id === id)?.fresh) && <span className="gp-new">NEW</span>}
                </label>
                <button className="link small" onClick={() => setOpen(open === g.section ? null : g.section)}>
                  {ids.some((id) => stars.has(id)) && <span className="gp-star">★{ids.filter((id) => stars.has(id)).length}</span>} {on}/{ids.length}장 {open === g.section ? '▴' : '▾'}
                </button>
              </div>
              {open === g.section && (
                <div className="gp-steps">
                  {g.steps
                    .filter((x) => !FIXED.has(GUIDE_DECK[x.i].id))
                    .map((x) => {
                      const id = GUIDE_DECK[x.i].id;
                      return (
                        <label key={id} className="small">
                          <input type="checkbox" checked={pick.has(id)} onChange={(e) => flip([id], e.target.checked)} /> {x.title}
                          {stars.has(id) && <span className="gp-star"> ★</span>}
                          {GUIDE_DECK[x.i].fresh && <span className="gp-new"> NEW</span>}
                        </label>
                      );
                    })}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="btn-row">
        <button disabled={saved} onClick={save}>
          {saved ? '✓ 저장됨' : '💾 선택 저장'}
        </button>
        <button
          className="primary"
          disabled={!n}
          onClick={() => {
            save();
            setStarOnly(false); // 고른 장 전체로 시작 (발표 중 '★만 보기' 로 바꿀 수 있음)
            startPresent('guide');
          }}
        >
          📘 설명 시작 ({n + 2}장)
        </button>
      </div>
      <p className="muted small" style={{ margin: 0 }}>
        ← → 로 넘기고 · T 목차 · S 또는 ☆ 로 별표 · '★만 보기'로 별표 친 장만 · Esc 끝내기. 선택 · 별표는 이 컴퓨터에 저장돼요.
      </p>
    </div>
  );
}

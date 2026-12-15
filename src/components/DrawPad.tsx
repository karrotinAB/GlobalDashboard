// 그림판 (광장 그림 쪽지 · 🎨 텔레스트레이션에서 같이 씀): 색 · 굵기 · 되돌리기 · 새로 → 보내기
import { useEffect, useRef, useState } from 'react';

export const PAD_COLORS = ['#3b2626', '#8c2f3c', '#e0544b', '#f2a93b', '#f7d84a', '#5f9e4a', '#3f7fd0', '#8a5cc7', '#ffffff'];
export const PAD_W = 520;
export const PAD_H = 360;
const PAPER = '#fffaf2';

export default function DrawPad({ onSend, sendLabel = '보내기', busyLabel = '보내는 중…', disabled }: { onSend: (img: string) => Promise<void>; sendLabel?: string; busyLabel?: string; disabled?: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState(PAD_COLORS[0]);
  const [size, setSize] = useState(6);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [drawn, setDrawn] = useState(false);
  const history = useRef<ImageData[]>([]);
  const drawing = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const c = cv.current!.getContext('2d')!;
    c.fillStyle = PAPER;
    c.fillRect(0, 0, PAD_W, PAD_H);
  }, []);
  const pos = (e: React.PointerEvent) => {
    const r = cv.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * PAD_W, y: ((e.clientY - r.top) / r.height) * PAD_H };
  };
  const line = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const c = cv.current!.getContext('2d')!;
    c.strokeStyle = color;
    c.lineWidth = size;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  };
  const down = (e: React.PointerEvent) => {
    const c = cv.current!.getContext('2d')!;
    history.current.push(c.getImageData(0, 0, PAD_W, PAD_H));
    if (history.current.length > 30) history.current.shift();
    cv.current!.setPointerCapture(e.pointerId);
    const p = pos(e);
    drawing.current = p;
    line(p, { x: p.x + 0.01, y: p.y });
    setDrawn(true);
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const p = pos(e);
    line(drawing.current, p);
    drawing.current = p;
  };
  const up = () => (drawing.current = null);
  const undo = () => {
    const h = history.current.pop();
    if (h) cv.current!.getContext('2d')!.putImageData(h, 0, 0);
  };
  const clear = () => {
    const c = cv.current!.getContext('2d')!;
    history.current.push(c.getImageData(0, 0, PAD_W, PAD_H));
    c.fillStyle = PAPER;
    c.fillRect(0, 0, PAD_W, PAD_H);
  };
  const send = async () => {
    setBusy(true);
    setErr('');
    try {
      await onSend(cv.current!.toDataURL('image/webp', 0.85));
    } catch (e) {
      setErr(`못 보냈어요: ${(e as Error).message}`);
    }
    setBusy(false);
  };
  return (
    <div className="pz-draw">
      <canvas ref={cv} width={PAD_W} height={PAD_H} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={up} />
      <div className="pz-draw-tools">
        <div className="pz-colors">
          {PAD_COLORS.map((c) => (
            <button key={c} className={color === c ? 'on' : ''} style={{ background: c }} onClick={() => setColor(c)} aria-label={c === '#ffffff' ? '지우개(흰색)' : c} />
          ))}
        </div>
        <div className="pz-sizes">
          {[3, 6, 12, 22].map((s) => (
            <button key={s} className={size === s ? 'on' : ''} onClick={() => setSize(s)} aria-label={`굵기 ${s}`}>
              <i style={{ width: s, height: s }} />
            </button>
          ))}
        </div>
        <button onClick={undo}>↶ 되돌리기</button>
        <button onClick={clear}>새로</button>
        <span className="pz-draw-gap" />
        <button className="primary" disabled={!drawn || busy || disabled} onClick={send}>
          {busy ? busyLabel : sendLabel}
        </button>
      </div>
      {err && <p className="pz-err">{err}</p>}
    </div>
  );
}

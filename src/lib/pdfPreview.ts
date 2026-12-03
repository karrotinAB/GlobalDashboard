// PDF → 그림 (앞 몇 쪽을 세로로 이어 붙인 PNG/JPEG): 전도금 영수증처럼 PDF 내용을 화면 · 프린트에 그대로 보여 줄 때
//   pdf.js 는 쓸 때만 불러옴 (처음 화면이 무거워지지 않게)
type Src = ArrayBuffer | string;

async function pdfjs() {
  const lib = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  lib.GlobalWorkerOptions.workerSrc = worker;
  return lib;
}

/** PDF 앞 maxPages 쪽 → 그림 하나 (폭 width px) */
export async function pdfToImage(src: Src, { maxPages = 3, width = 1100, type = 'image/jpeg', quality = 0.85 } = {}): Promise<Blob> {
  const lib = await pdfjs();
  const doc = await lib.getDocument(typeof src === 'string' ? { url: src } : { data: new Uint8Array(src) }).promise;
  try {
    const n = Math.min(doc.numPages, maxPages);
    const pages: HTMLCanvasElement[] = [];
    for (let i = 1; i <= n; i++) {
      const page = await doc.getPage(i);
      const v0 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: width / v0.width });
      const c = document.createElement('canvas');
      c.width = Math.ceil(vp.width);
      c.height = Math.ceil(vp.height);
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      pages.push(c);
    }
    const gap = 8;
    const out = document.createElement('canvas');
    out.width = Math.max(...pages.map((p) => p.width));
    out.height = pages.reduce((a, p) => a + p.height, 0) + gap * (pages.length - 1);
    const ctx = out.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, out.width, out.height);
    let y = 0;
    for (const p of pages) {
      ctx.drawImage(p, 0, y);
      y += p.height + gap;
    }
    return await new Promise<Blob>((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('그림으로 못 바꿨어요'))), type, quality));
  } finally {
    void doc.destroy();
  }
}

export const isPdfName = (name?: string, url?: string) => /\.pdf$/i.test(name ?? '') || (url ?? '').startsWith('data:application/pdf');

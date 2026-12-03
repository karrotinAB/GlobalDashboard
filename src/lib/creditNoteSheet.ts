/**
 * Credit Note 시트 한 장의 모양 (칸 · 글씨 · 색 · 테두리 · 숫자 형식) — 엑셀 다운로드와 화면 미리보기가 같이 씀
 * 자리: A1~A6 회사 머리글 · A9 CREDIT NOTE · A11~A15 정보 · B17~ 1) 2) 3) 표 · 마지막에 Total
 */
export type CNStyle = 'pctVal' | 'pctLbl' | 'head' | 'title' | 'info' | 'sec' | 'th' | 'code' | 'td' | 'money' | 'taxv' | 'date' | 'sum' | 'sumBlank' | 'totLbl' | 'totVal' | 'memo' | 'grandLbl' | 'grandVal';
export interface CNCell {
  r: number; // 1부터
  c: number; // 1 = A
  v?: string | number;
  f?: string; // 엑셀 수식 (= 빼고) · v 는 그 결과
  st: CNStyle;
}
export interface CNRowIn {
  code: string;
  name?: string;
  qty?: number;
  unit?: number;
  tax?: number;
  reason?: string;
}
export interface CNSheetIn {
  cur: string;
  receiptDate?: string;
  shipDate?: string;
  buyer?: string;
  note?: string;
  sections: { title: string; rows: CNRowIn[] }[]; // shortage · defective · excess 순서
  surplusRate?: number; // Excess 에서 빼는 비율 (0.7) · 0 이면 줄 없음
  surplusMode?: 'discount' | 'dispose';
  orderTotal?: number; // 연결한 주문 금액 합계 (맨 아래 '% of the order total')
}

export const CN_HEAD = ['ARTBOX CO., LTD', '1490-24, SEOCHO-DONG, SEOCHO-GU', 'SEOUL, KOREA', 'Tel: 82-2-520-0288', 'Fax: 82-2-3471-4866', 'E-Mail: export@artbox.co.kr'];
export const CN_WIDTHS = [2.5, 11.1, 29.0, 10.4, 10.5, 13.2, 14.1, 16.1, 15.1]; // A~I (엑셀 글자 폭)
export const CN_PINK = 'FFFFD9EC';
const col = (c: number) => String.fromCharCode(64 + c);
const r2 = (n: number) => Math.round(n * 100) / 100;
const dot = (s?: string) => (s ? s.slice(0, 10).replace(/-/g, '.') : '');
export const cnMoney = (cur: string, n: number) => `${cur} ${n.toLocaleString('en-US', { minimumFractionDigits: cur === 'KRW' ? 0 : 2, maximumFractionDigits: cur === 'KRW' ? 0 : 2 })}`;

/** 엑셀 숫자 형식 (통화별) */
export function cnFormats(cur: string) {
  const d = cur === 'KRW' ? '#,##0' : '#,##0.00';
  return {
    acct: `_-[$${cur}]\\ * ${d}_-;\\-[$${cur}]\\ * ${d}_-;_-[$${cur}]\\ * "-"??_-;_-@_-`,
    money: cur === 'USD' ? `\\$${d}_);[Red]\\(\\$${d}\\)` : `"${cur} "${d}_);[Red]\\("${cur} "${d}\\)`,
  };
}

export function cnSheet(x: CNSheetIn): { cells: CNCell[]; lastRow: number; total: number } {
  const cells: CNCell[] = [];
  const put = (r: number, c: number, st: CNStyle, v?: string | number, f?: string) => cells.push({ r, c, st, v, f });
  CN_HEAD.forEach((t, i) => put(i + 1, 1, 'head', t));
  put(9, 1, 'title', 'CREDIT NOTE');
  let r = 17;
  const secTot: { row: number; val: number }[] = [];
  for (const s of x.sections) {
    put(r, 2, 'sec', s.title);
    r += 2;
    ['CODE', 'DESCRIPTION', 'CLAIMQTY', 'UNIT PRICE', 'AMOUNT', 'TAX&FEE', 'RELEASE DATE', 'REASON'].forEach((h, i) => put(r, 2 + i, 'th', h));
    r++;
    const first = r;
    for (const row of s.rows) {
      const code = /^\d+$/.test(row.code) && row.code.length < 16 ? Number(row.code) : row.code;
      put(r, 2, 'code', code);
      put(r, 3, 'td', row.name ?? '');
      put(r, 4, 'td', row.qty);
      put(r, 5, 'money', row.unit);
      put(r, 6, 'money', r2((row.qty ?? 0) * (row.unit ?? 0)), `D${r}*E${r}`);
      put(r, 7, 'taxv', row.tax);
      put(r, 8, 'td', dot(x.shipDate));
      put(r, 9, 'td', row.reason ?? '');
      r++;
    }
    // 빈 줄 하나 (테두리만) — 보내 준 양식처럼
    for (let c = 2; c <= 9; c++) put(r, c, c === 2 ? 'code' : c === 5 || c === 6 ? 'money' : c === 7 ? 'taxv' : 'td');
    r++;
    const amt = r2(s.rows.reduce((a, w) => a + r2((w.qty ?? 0) * (w.unit ?? 0)), 0));
    const tax = r2(s.rows.reduce((a, w) => a + (w.tax ?? 0), 0));
    for (let c = 2; c <= 5; c++) put(r, c, 'sumBlank');
    put(r, 6, 'sum', amt, `SUM(F${first}:F${r - 1})`);
    put(r, 7, 'sum', tax, `SUM(G${first}:G${r - 1})`);
    put(r, 8, 'totLbl', 'TOTAL: ');
    put(r, 9, 'totVal', r2(amt + tax), `F${r}+G${r}`);
    secTot.push({ row: r, val: r2(amt + tax) });
    if (secTot.length === 1) put(r + 1, 2, 'memo', '※ TAX&FEE(관세&비용): ');
    r += 3;
  }
  // 아래 합계: Shortage + Defective (− Excess × 비율)
  const [sh, de, ex] = secTot;
  const rate = x.surplusRate ?? 0;
  const surplus = ex && rate && ex.val ? r2(ex.val * rate) : 0;
  // 화면 아래 합계와 같은 줄: Shortage Total · (Defective Total) · Surplus · Total · % of the order total
  r--;
  if (sh) {
    put(r, 6, 'grandLbl', 'Shortage Total: ');
    put(r, 7, 'grandVal', sh.val, `I${sh.row}`);
    r++;
  }
  if (de && de.val) {
    put(r, 6, 'grandLbl', 'Defective Total: ');
    put(r, 7, 'grandVal', de.val, `I${de.row}`);
    r++;
  }
  if (ex && ex.val) {
    put(r, 6, 'grandLbl', x.surplusMode === 'dispose' ? 'Surplus (disposed): ' : `Surplus ${Math.round((1 - rate) * 100)}%: `);
    put(r, 7, 'grandVal', -surplus, surplus ? `-I${ex.row}*${rate}` : undefined);
    r++;
  }
  const total = r2((sh?.val ?? 0) + (de?.val ?? 0) - surplus);
  put(r, 6, 'grandLbl', 'Total: ');
  put(r, 7, 'grandVal', total, [de && `I${de.row}`, sh && `I${sh.row}`].filter(Boolean).join('+') + (surplus ? `-I${ex.row}*${rate}` : ''));
  const totalRow = r;
  if (x.orderTotal) {
    r += 2;
    put(r, 6, 'pctVal', r2((total / x.orderTotal) * 100) / 100, `G${totalRow}/H${r}`);
    put(r, 7, 'pctLbl', 'of the order total');
    put(r, 8, 'grandVal', x.orderTotal);
  }
  // 정보 줄 (Total 은 위에서 계산한 값)
  put(11, 1, 'info', `Date of claim receipt: ${dot(x.receiptDate)}`);
  put(12, 1, 'info', `Date of shipment: ${dot(x.shipDate)}`);
  put(13, 1, 'info', `BUYER: ${x.buyer ?? ''}`);
  put(14, 1, 'info', `Total credit amount: ${cnMoney(x.cur, total)}`);
  put(15, 1, 'info', x.note ?? '');
  return { cells, lastRow: Math.max(r + 6, 71), total };
}

/** 엑셀로 내려받기 (exceljs — 글씨 · 색 · 테두리 · 숫자 형식까지) */
export async function downloadCN(x: CNSheetIn, fileName: string) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1', { views: [{ showGridLines: false }] });
  ws.properties.defaultRowHeight = 15;
  CN_WIDTHS.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  const { cells, lastRow } = cnSheet(x);
  const fm = cnFormats(x.cur);
  const thin = { style: 'thin' as const };
  const box = { top: thin, left: thin, bottom: thin, right: thin };
  const pink = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: CN_PINK } };
  const F = (sz: number, bold = false) => ({ name: '맑은 고딕', size: sz, bold });
  for (const k of cells) {
    const cell = ws.getCell(`${col(k.c)}${k.r}`);
    if (k.f) cell.value = { formula: k.f, result: typeof k.v === 'number' ? k.v : undefined } as never;
    else if (k.v !== undefined && k.v !== '') cell.value = k.v;
    cell.font = F(10);
    switch (k.st) {
      case 'title':
        cell.font = F(20, true);
        ws.getRow(k.r).height = 30;
        break;
      case 'info':
      case 'sec':
        cell.font = F(10, true);
        break;
      case 'th':
        Object.assign(cell, { font: F(10, true), fill: pink, border: box, alignment: { horizontal: 'center', vertical: 'middle' } });
        break;
      case 'code':
        Object.assign(cell, { font: F(11), border: box, alignment: { horizontal: 'center' }, numFmt: '0' });
        break;
      case 'td':
        Object.assign(cell, { font: F(9), border: box, alignment: { horizontal: 'center', vertical: 'middle', wrapText: true } });
        break;
      case 'money':
        Object.assign(cell, { font: F(9), border: box, alignment: { horizontal: 'center' }, numFmt: fm.money });
        break;
      case 'taxv':
        Object.assign(cell, { font: F(9), border: box, alignment: { horizontal: 'center' }, numFmt: '0.00_ ' });
        break;
      case 'sumBlank':
        Object.assign(cell, { font: F(11), fill: pink, border: box });
        break;
      case 'sum':
        Object.assign(cell, { font: F(9), fill: pink, border: box, alignment: { horizontal: 'center' }, numFmt: fm.acct });
        break;
      case 'totLbl':
        Object.assign(cell, { font: F(10, true), fill: pink, border: { top: thin, left: thin, bottom: thin }, alignment: { horizontal: 'right' } });
        break;
      case 'totVal':
        Object.assign(cell, { font: F(10, true), fill: pink, border: { top: thin, right: thin, bottom: thin }, numFmt: fm.acct });
        break;
      case 'memo':
        cell.font = F(9);
        break;
      case 'grandLbl':
        Object.assign(cell, { font: F(10, true), alignment: { horizontal: 'right' } });
        break;
      case 'grandVal':
        Object.assign(cell, { font: F(11, true), numFmt: fm.acct });
        break;
      case 'pctVal':
        Object.assign(cell, { font: F(10, true), alignment: { horizontal: 'right' }, numFmt: '0.00%' });
        break;
      case 'pctLbl':
        Object.assign(cell, { font: F(10), alignment: { horizontal: 'center' } });
        break;
    }
  }
  ws.pageSetup = { orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0, printArea: `A1:I${lastRow}` };
  // Sheet2: 결재 칸
  const s2 = wb.addWorksheet('Sheet2', { views: [{ showGridLines: false }] });
  s2.getColumn(1).width = 10.4;
  for (let c = 2; c <= 6; c++) s2.getColumn(c).width = 10.4;
  s2.mergeCells('A2:A3');
  s2.getRow(3).height = 62.4;
  const head = ['결\n재', '담당', '팀장', '이사', '상무', '사장'];
  for (let c = 1; c <= 6; c++)
    for (const r of [2, 3]) {
      const cell = s2.getCell(`${col(c)}${r}`);
      if (r === 2) cell.value = head[c - 1];
      Object.assign(cell, { font: F(10, true), border: box, alignment: { horizontal: 'center', vertical: 'middle', wrapText: true } });
    }
  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

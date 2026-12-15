/** 연차검색 → 엑셀 내보내기. 화면(연차검색)에서 이미 읽어 온 기록으로 만든다 — 추가로 DB 를 읽지 않는다.
 *  시트: ① 요약(기간 누적: 사람별 종류별 횟수 · 환산) ② 달마다 한 시트(사람 × 날짜 표 + 그 달 환산) */
import ExcelJS from 'exceljs';
import type { AttendanceStatus } from '../types';
import { LEAVE_DAY_WEIGHT } from '../types';

export const LEAVE_KINDS: AttendanceStatus[] = ['연차', '반차', '반반차', '결혼반차', '생일반차', '병가', '경조사', '휴무'];

export interface LeaveRow {
  name: string;
  dept: string;
  /** 비고 — 비활성 · 휴직 · 현재 명단 없음 등 */
  note?: string;
  count: Partial<Record<AttendanceStatus, number>>;
  /** 환산 일수 (휴무 제외) */
  days: number;
  list: { date: string; statuses: AttendanceStatus[] }[];
}

/** 하루 기록의 환산 일수 (휴무 제외) */
export const dayValue = (st: AttendanceStatus[]) =>
  st.reduce((s, k) => s + (k === '휴무' ? 0 : LEAVE_DAY_WEIGHT[k] || 0), 0);

/** 날짜 칸에 들어가는 짧은 표기 */
const SHORT: Record<AttendanceStatus, string> = {
  출근: '', 연차: '연', 반차: '반', 반반차: '반반', 결혼반차: '결반', 생일반차: '생반', 병가: '병', 경조사: '경조', 휴무: '휴',
};
/** 칸 색 (앱 화면 색과 맞춤) */
const FILL: Partial<Record<AttendanceStatus, string>> = {
  연차: 'FFFFEDD5', 반차: 'FFFEF3C7', 반반차: 'FFFEF9C3', 결혼반차: 'FFFCE7F3', 생일반차: 'FFFAE8FF',
  병가: 'FFFFE4E6', 경조사: 'FFEDE9FE', 휴무: 'FFF3F4F6',
};

const RULE = '환산(일) = 연차 1 · 반차 0.5 · 반반차 0.25 · 결혼/생일반차 0.5 · 병가 · 경조사 1 (휴무 제외) · 근태 화면 기록 기준';
const LEGEND = '연=연차 · 반=반차 · 반반=반반차 · 결반=결혼반차 · 생반=생일반차 · 병=병가 · 경조=경조사 · 휴=휴무 · 빈칸=출근';
const NAVY = 'FF1F2D5A';
const thin = { style: 'thin' as const, color: { argb: 'FFBFBFBF' } };
const border = { top: thin, left: thin, bottom: thin, right: thin };
const DAYS_FMT = '0.0#;-0.0#;0';
const COUNT_FMT = '0;-0;""';
const DOW = '일월화수목금토';

function periodLabel(months: string[]): string {
  if (months.length === 0) return '';
  const y = months[0].slice(0, 4);
  const ms = months.map((m) => Number(m.slice(5)));
  return ms.length === 1 ? `${y}년 ${ms[0]}월` : `${y}년 ${ms[0]}~${ms[ms.length - 1]}월`;
}

function titleRows(ws: ExcelJS.Worksheet, title: string, notes: string[], lastCol: number) {
  ws.getCell(1, 1).value = title;
  ws.getCell(1, 1).font = { bold: true, size: 14 };
  ws.mergeCells(1, 1, 1, lastCol);
  notes.forEach((t, i) => {
    ws.getCell(2 + i, 1).value = t;
    ws.getCell(2 + i, 1).font = { size: 9, color: { argb: 'FF7F7F7F' } };
    ws.mergeCells(2 + i, 1, 2 + i, lastCol);
  });
}

function headCell(c: ExcelJS.Cell, v: string | number, color = 'FFFFFFFF') {
  c.value = v;
  c.font = { bold: true, color: { argb: color } };
  c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  c.border = border;
}

function grayRow(ws: ExcelJS.Worksheet, r: number, cols: number) {
  for (let c = 1; c <= cols; c++) {
    const cell = ws.getCell(r, c);
    cell.font = { bold: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDEDED' } };
    cell.border = border;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  }
}

const sortRows = (rows: LeaveRow[]) =>
  [...rows].sort((a, b) => (a.dept || '').localeCompare(b.dept || '', 'ko') || a.name.localeCompare(b.name, 'ko'));

/** months: 'YYYY-MM' 목록 (조회 기간의 달, 오름차순) */
export function buildLeaveWorkbook(rows: LeaveRow[], months: string[]): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const sorted = sortRows(rows);
  const n = sorted.length;

  // ① 요약 — 기간 누적
  const s1 = wb.addWorksheet('요약');
  const h1 = ['번호', '이름', '부서', ...LEAVE_KINDS, '환산(일)', '비고'];
  const daysCol = 4 + LEAVE_KINDS.length;
  titleRows(s1, `연차 사용현황 (누적) — ${periodLabel(months)}`, [RULE], h1.length);
  h1.forEach((h, i) => headCell(s1.getCell(4, i + 1), h));
  s1.getRow(4).height = 22;
  sorted.forEach((r, i) => {
    const row = s1.getRow(5 + i);
    row.values = [i + 1, r.name, r.dept, ...LEAVE_KINDS.map((k) => r.count[k] || 0), r.days, r.note || ''];
    for (let c = 1; c <= h1.length; c++) {
      const cell = row.getCell(c);
      cell.border = border;
      cell.alignment = { horizontal: [2, 3, h1.length].includes(c) ? 'left' : 'center', vertical: 'middle' };
      if (c >= 4 && c < daysCol) cell.numFmt = COUNT_FMT;
      if (c === daysCol) { cell.numFmt = DAYS_FMT; cell.font = { bold: true, color: { argb: 'FF1D4ED8' } }; }
    }
  });
  if (n > 0) {
    const t = 5 + n;
    grayRow(s1, t, h1.length);
    s1.getCell(t, 1).value = '합계';
    s1.mergeCells(t, 1, t, 3);
    for (let c = 4; c <= daysCol; c++) {
      const L = s1.getColumn(c).letter;
      s1.getCell(t, c).value = { formula: `SUM(${L}5:${L}${t - 1})` };
      s1.getCell(t, c).numFmt = c === daysCol ? DAYS_FMT : COUNT_FMT;
    }
  }
  h1.forEach((_, i) => { s1.getColumn(i + 1).width = i === 0 ? 6 : i <= 2 ? 12 : i === h1.length - 1 ? 16 : 9; });
  s1.getColumn(daysCol).width = 10;
  s1.views = [{ state: 'frozen', xSplit: 3, ySplit: 4 }];
  s1.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };

  // ② 달마다 한 시트 — 사람 × 날짜
  months.forEach((ym) => {
    const [y, m] = ym.split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    const ws = wb.addWorksheet(`${m}월`);
    const cols = 3 + last + 1;                              // 번호 · 이름 · 부서 · 1~말일 · 환산
    const sumCol = cols;
    titleRows(ws, `${y}년 ${m}월 연차 사용내역`, [LEGEND, RULE], cols);
    // 머리글 2줄: 날짜 / 요일
    ['번호', '이름', '부서'].forEach((h, i) => { headCell(ws.getCell(5, i + 1), h); ws.mergeCells(5, i + 1, 6, i + 1); });
    headCell(ws.getCell(5, sumCol), '환산(일)');
    ws.mergeCells(5, sumCol, 6, sumCol);
    for (let d = 1; d <= last; d++) {
      const dw = new Date(y, m - 1, d).getDay();
      const red = dw === 0 ? 'FFFCA5A5' : 'FFFFFFFF';
      headCell(ws.getCell(5, 3 + d), d, red);
      headCell(ws.getCell(6, 3 + d), DOW[dw], red);
    }
    sorted.forEach((r, i) => {
      const rowNo = 7 + i;
      const byDate = new Map(r.list.filter((x) => x.date.startsWith(ym)).map((x) => [x.date, x.statuses]));
      ws.getCell(rowNo, 1).value = i + 1;
      ws.getCell(rowNo, 2).value = r.name;
      ws.getCell(rowNo, 3).value = r.dept;
      let monthDays = 0;
      for (let d = 1; d <= last; d++) {
        const key = `${ym}-${String(d).padStart(2, '0')}`;
        const st = byDate.get(key);
        const cell = ws.getCell(rowNo, 3 + d);
        if (st && st.length > 0) {
          cell.value = st.map((s) => SHORT[s]).filter(Boolean).join('+');
          const f = FILL[st[0]];
          if (f) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: f } };
          monthDays += dayValue(st);
        } else if (new Date(y, m - 1, d).getDay() === 0) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F7F7' } };
        }
      }
      ws.getCell(rowNo, sumCol).value = monthDays;
      for (let c = 1; c <= cols; c++) {
        const cell = ws.getCell(rowNo, c);
        cell.border = border;
        cell.alignment = { horizontal: c === 2 || c === 3 ? 'left' : 'center', vertical: 'middle', shrinkToFit: c > 3 && c < sumCol };
        if (c > 3 && c < sumCol) cell.font = { size: 9 };
      }
      ws.getCell(rowNo, sumCol).numFmt = DAYS_FMT;
      ws.getCell(rowNo, sumCol).font = { bold: true, color: { argb: 'FF1D4ED8' } };
    });
    if (n > 0) {
      const t = 7 + n;
      grayRow(ws, t, cols);
      ws.getCell(t, 1).value = '합계';
      ws.mergeCells(t, 1, t, 3);
      // 날짜별: 그날 기록이 있는 인원 수 (휴무 포함)
      for (let d = 1; d <= last; d++) {
        const L = ws.getColumn(3 + d).letter;
        ws.getCell(t, 3 + d).value = { formula: `COUNTA(${L}7:${L}${t - 1})` };
        ws.getCell(t, 3 + d).numFmt = COUNT_FMT;
        ws.getCell(t, 3 + d).font = { bold: true, size: 9 };
      }
      const L = ws.getColumn(sumCol).letter;
      ws.getCell(t, sumCol).value = { formula: `SUM(${L}7:${L}${t - 1})` };
      ws.getCell(t, sumCol).numFmt = DAYS_FMT;
      ws.getCell(t + 1, 1).value = '※ 합계 줄의 날짜 칸 = 그날 기록이 있는 인원 수 (휴무 포함)';
      ws.getCell(t + 1, 1).font = { size: 9, color: { argb: 'FF7F7F7F' } };
    }
    ws.getColumn(1).width = 5;
    ws.getColumn(2).width = 10;
    ws.getColumn(3).width = 10;
    for (let d = 1; d <= last; d++) ws.getColumn(3 + d).width = 4.6;
    ws.getColumn(sumCol).width = 8;
    ws.views = [{ state: 'frozen', xSplit: 3, ySplit: 6 }];
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
  });

  return wb;
}

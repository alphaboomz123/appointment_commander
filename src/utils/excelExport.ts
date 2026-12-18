// =============================================================================
// Appointment Commander - Dependency-free SpreadsheetML (.xls) export
// =============================================================================

import { record } from './activity';
import type { AppointmentRow, DailyCount, HourCount } from '@/services/appointmentService';
import {
  formatThaiDate,
  formatThaiDayFull,
  statusBadgeMeta,
  formatTime,
} from '@/utils/appointmentUtils';

// The export row cap lives in `appointmentService.MAX_EXPORT_ROWS`, next to the
// paging code that enforces it, so the UI and the limit cannot drift apart.

export interface SheetColumn {
  header: string;
  key: string;
  type?: 'String' | 'Number';
  width?: number;
}

export interface SheetSpec {
  name: string;
  columns: SheetColumn[];
  rows: Record<string, unknown>[];
}

/** Escape XML special characters for element text and attribute values. */
export function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeSheetName(name: string): string {
  return name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet';
}

function renderCell(value: unknown, type: 'String' | 'Number'): string {
  if (type === 'Number') {
    const num = typeof value === 'number' ? value : Number(value);
    if (Number.isFinite(num)) {
      return `<Cell><Data ss:Type="Number">${num}</Data></Cell>`;
    }
    return '<Cell><Data ss:Type="String"></Data></Cell>';
  }
  return `<Cell><Data ss:Type="String">${escapeXml(value)}</Data></Cell>`;
}

/** Build a SpreadsheetML 2003 XML workbook string from sheet specs. */
export function buildSpreadsheetXml(sheets: SheetSpec[]): string {
  const worksheets = sheets
    .map((sheet) => {
      const name = sanitizeSheetName(sheet.name);
      const columns = sheet.columns;
      const columnDefs = columns
        .map((col) => `<Column ss:AutoFitWidth="0" ss:Width="${col.width ?? 120}"/>`)
        .join('');
      const headerRow = `<Row ss:StyleID="sHeader">${columns
        .map((col) => `<Cell><Data ss:Type="String">${escapeXml(col.header)}</Data></Cell>`)
        .join('')}</Row>`;
      const bodyRows = sheet.rows
        .map(
          (row) =>
            `<Row>${columns
              .map((col) => renderCell(row[col.key], col.type ?? 'String'))
              .join('')}</Row>`,
        )
        .join('');
      const totalRows = sheet.rows.length + 1;
      return `<Worksheet ss:Name="${escapeXml(name)}"><Table ss:ExpandedColumnCount="${columns.length}" ss:ExpandedRowCount="${totalRows}" x:FullColumns="1" x:FullRows="1">${columnDefs}${headerRow}${bodyRows}</Table></Worksheet>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:html="http://www.w3.org/TR/REC-html40">
<Styles>
<Style ss:ID="sHeader"><Font ss:Bold="1"/><Interior ss:Color="#E2E8F0" ss:Pattern="Solid"/></Style>
</Styles>
${worksheets}
</Workbook>`;
}

/** Build the three-sheet appointment export workbook. */
export function buildAppointmentWorkbook(
  appointments: AppointmentRow[],
  dailyCounts: DailyCount[],
  hourCounts: HourCount[],
): string {
  const appointmentSheet: SheetSpec = {
    name: 'รายการนัดหมาย',
    columns: [
      { header: 'HN', key: 'hn', width: 90 },
      { header: 'ชื่อผู้ป่วย', key: 'patientName', width: 180 },
      { header: 'วันนัด (ISO)', key: 'nextdate', width: 95 },
      { header: 'วันนัด (พ.ศ.)', key: 'nextdateThai', width: 120 },
      { header: 'เวลานัด', key: 'nexttime', width: 70 },
      { header: 'รหัสคลินิก', key: 'clinicCode', width: 70 },
      { header: 'คลินิก', key: 'clinicName', width: 180 },
      { header: 'รหัสจุดซัก', key: 'depcode', width: 75 },
      { header: 'จุดซัก/จุดบริการ', key: 'departmentName', width: 200 },
      { header: 'รหัสแพทย์', key: 'doctorCode', width: 75 },
      { header: 'แพทย์', key: 'doctorName', width: 120 },
      { header: 'สถานะนัด', key: 'statusName', width: 120 },
    ],
    rows: appointments.map((row) => ({
      hn: row.hn,
      patientName: row.patientName,
      nextdate: row.nextdate,
      nextdateThai: formatThaiDate(row.nextdate, 'long'),
      nexttime: formatTime(row.nexttime),
      clinicCode: row.clinicCode,
      clinicName: row.clinicName,
      depcode: row.depcode,
      departmentName: row.departmentName,
      doctorCode: row.doctorCode,
      doctorName: row.doctorName,
      statusName: statusBadgeMeta(row.statusId, row.statusName).label,
    })),
  };

  const dailySheet: SheetSpec = {
    name: 'สรุปรายวัน',
    columns: [
      { header: 'วันที่ (ISO)', key: 'date', width: 95 },
      { header: 'วันที่ (พ.ศ.)', key: 'dateThai', width: 190 },
      { header: 'จำนวนนัด', key: 'count', type: 'Number', width: 80 },
    ],
    rows: dailyCounts.map((item) => ({
      date: item.date,
      dateThai: formatThaiDayFull(item.date),
      count: item.count,
    })),
  };

  const hourSheet: SheetSpec = {
    name: 'สรุปช่วงเวลา',
    columns: [
      { header: 'ชั่วโมง', key: 'hour', type: 'Number', width: 70 },
      { header: 'ช่วงเวลา', key: 'range', width: 110 },
      { header: 'จำนวนนัด', key: 'count', type: 'Number', width: 80 },
    ],
    rows: hourCounts.map((item) => ({
      hour: item.hour,
      range: `${String(item.hour).padStart(2, '0')}:00–${String(item.hour).padStart(2, '0')}:59`,
      count: item.count,
    })),
  };

  return buildSpreadsheetXml([appointmentSheet, dailySheet, hourSheet]);
}

/** Trigger a browser download of the generated XML as a `.xls` file. */
export function downloadSpreadsheetXml(xml: string, fileName: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const blob = new Blob([`\uFEFF${xml}`], {
    type: 'application/vnd.ms-excel;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    record('export');
    document.body.removeChild(anchor);
  } finally {
    URL.revokeObjectURL(url);
  }
}

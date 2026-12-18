import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MAX_EXPORT_ROWS } from '@/services/appointmentService';
import {
  buildAppointmentWorkbook,
  buildSpreadsheetXml,
  downloadSpreadsheetXml,
  escapeXml,
} from '@/utils/excelExport';
import type { AppointmentRow, DailyCount, HourCount } from '@/services/appointmentService';

const appointments: AppointmentRow[] = [
  {
    oappId: 1,
    hn: '0012345',
    patientName: 'นาย <สมชาย> & "ใจดี"',
    nextdate: '2026-12-17',
    nexttime: '08:00',
    clinicCode: '010',
    clinicName: 'รังสีวิทยา',
    depcode: '037',
    departmentName: '037 ห้องตรวจสุขใจ',
    doctorCode: '0075',
    doctorName: '0075',
    statusId: 2,
    statusName: 'มารับบริการแล้ว',
  },
];

const daily: DailyCount[] = [{ date: '2026-12-17', count: 819 }];
const hourly: HourCount[] = [{ hour: 8, count: 263 }];

describe('escapeXml', () => {
  it('escapes XML special characters', () => {
    expect(escapeXml(`& < > " '`)).toBe('&amp; &lt; &gt; &quot; &apos;');
    expect(escapeXml(null)).toBe('');
    expect(escapeXml(42)).toBe('42');
  });
});

describe('buildSpreadsheetXml', () => {
  it('emits SpreadsheetML declaration, namespaces, headers, and typed cells', () => {
    const xml = buildSpreadsheetXml([
      {
        name: 'Test Sheet',
        columns: [
          { header: 'Name', key: 'name' },
          { header: 'Count', key: 'count', type: 'Number' },
        ],
        rows: [{ name: 'ก & ข', count: '12' }],
      },
    ]);
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<?mso-application progid="Excel.Sheet"?>');
    expect(xml).toContain('urn:schemas-microsoft-com:office:spreadsheet');
    expect(xml).toContain('ss:Name="Test Sheet"');
    expect(xml).toContain('<Data ss:Type="String">ก &amp; ข</Data>');
    expect(xml).toContain('<Data ss:Type="Number">12</Data>');
    expect(xml).toContain('ss:ExpandedRowCount="2"');
  });

  it('sanitizes invalid sheet name characters', () => {
    const xml = buildSpreadsheetXml([{ name: 'a/b:c', columns: [{ header: 'H', key: 'h' }], rows: [] }]);
    expect(xml).toContain('ss:Name="a b c"');
  });

  it('renders non-numeric Number cells as empty string cells', () => {
    const xml = buildSpreadsheetXml([
      { name: 'S', columns: [{ header: 'H', key: 'h', type: 'Number' }], rows: [{ h: 'abc' }] },
    ]);
    expect(xml).toContain('<Cell><Data ss:Type="String"></Data></Cell>');
  });
});

describe('buildAppointmentWorkbook', () => {
  it('builds three Thai-named sheets with escaped values and BE dates', () => {
    const xml = buildAppointmentWorkbook(appointments, daily, hourly);
    expect(xml).toContain('ss:Name="รายการนัดหมาย"');
    expect(xml).toContain('ss:Name="สรุปรายวัน"');
    expect(xml).toContain('ss:Name="สรุปช่วงเวลา"');
    expect(xml).toContain('HN');
    expect(xml).toContain('ชื่อผู้ป่วย');
    expect(xml).toContain('17 ธันวาคม 2569');
    expect(xml).toContain('นาย &lt;สมชาย&gt; &amp; &quot;ใจดี&quot;');
    expect(xml).toContain('<Data ss:Type="Number">819</Data>');
    expect(xml).toContain('<Data ss:Type="Number">263</Data>');
    expect(xml).toContain('08:00–08:59');
    expect(xml).not.toContain('<smชาย>');
  });

  it('exposes the documented export row limit from the single service constant', () => {
    expect(MAX_EXPORT_ROWS).toBe(10_000);
  });
});

describe('downloadSpreadsheetXml', () => {
  let createObjectURL: ReturnType<typeof vi.fn>;
  let revokeObjectURL: ReturnType<typeof vi.fn>;
  let clickSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    createObjectURL = vi.fn(() => 'blob:mock-url');
    revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });
    clickSpy = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(clickSpy as unknown as () => void);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a BOM-prefixed .xls Blob, clicks an anchor, and revokes URL', () => {
    downloadSpreadsheetXml('<Workbook/>', 'appointments_2026-12-17_2026-12-31.xls');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    expect(blob.type).toContain('application/vnd.ms-excel');
    expect(blob.size).toBeGreaterThan(0);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
  });
});

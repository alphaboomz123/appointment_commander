import { describe, it, expect } from 'vitest';
import {
  buildExportFileName,
  calculateAverage,
  computeSummary,
  defaultDateRange,
  deriveTimeSlots,
  fillMissingDays,
  formatClinicDisplay,
  formatDepartmentDisplay,
  formatDoctorDisplay,
  formatNumber,
  formatPatientName,
  formatPercent,
  formatThaiDate,
  formatThaiDateTime,
  formatThaiDayFull,
  formatThaiDayLabel,
  formatTime,
  formatClockTime,
  isCancelledStatus,
  isMaskedName,
  FIRST_CANCELLED_STATUS_ID,
  mapErrorMessage,
  sortAppointmentRows,
  statusBadgeMeta,
  validateDateRange,
} from '@/utils/appointmentUtils';
import type { AppointmentRow } from '@/services/appointmentService';

describe('Thai date formatting', () => {
  it('formats BE dates with short and long Thai month names', () => {
    expect(formatThaiDate('2026-12-17')).toBe('17 ธ.ค. 2569');
    expect(formatThaiDate('2027-01-05', 'long')).toBe('5 มกราคม 2570');
    expect(formatThaiDate('2026-12-17', 'short')).not.toMatch(/2026/);
  });

  it('formats day labels and full day names', () => {
    // 2026-12-17 is a Thursday
    expect(formatThaiDayLabel('2026-12-17')).toBe('พฤ. 17 ธ.ค.');
    expect(formatThaiDayFull('2026-12-17')).toBe('วันพฤหัสบดีที่ 17 ธันวาคม 2569');
  });

  it('handles invalid input with em dash', () => {
    expect(formatThaiDate('')).toBe('—');
    expect(formatThaiDate(null)).toBe('—');
    expect(formatThaiDayFull('bad')).toBe('—');
  });

  it('formats date-time and time values', () => {
    expect(formatThaiDateTime('2026-12-17', '08:00:00')).toBe('17 ธ.ค. 2569 08:00');
    expect(formatTime('8:05:00')).toBe('08:05');
    expect(formatTime(null)).toBe('—');
  });
});

describe('number and percent formatting', () => {
  it('formats with thousands separators', () => {
    expect(formatNumber(1234567)).toBe('1,234,567');
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(Number.NaN)).toBe('0');
    expect(formatNumber(12.345)).toBe('12.35');
  });

  it('formats percentages safely', () => {
    expect(formatPercent(1, 4)).toBe('25.0%');
    expect(formatPercent(0, 0)).toBe('0.0%');
    expect(formatPercent(5, 10)).toBe('50.0%');
  });
});

describe('display name helpers', () => {
  it('detects masked names', () => {
    expect(isMaskedName('[MASKED]')).toBe(true);
    expect(isMaskedName('  [masked] ')).toBe(true);
    expect(isMaskedName('')).toBe(true);
    expect(isMaskedName(null)).toBe(true);
    expect(isMaskedName('Dr. Somchai')).toBe(false);
  });

  it('falls back to codes when names are masked or empty', () => {
    expect(formatDoctorDisplay('[MASKED]', '0075')).toBe('0075');
    expect(formatDoctorDisplay('', '0075')).toBe('0075');
    expect(formatDoctorDisplay('Dr. A', '0075')).toBe('Dr. A');
    expect(formatDoctorDisplay('[MASKED]', '')).toBe('—');
    expect(formatClinicDisplay(null, '010')).toBe('010');
    expect(formatDepartmentDisplay('[MASKED]', '037')).toBe('037');
  });

  it('joins patient name parts and falls back to em dash', () => {
    expect(formatPatientName('นาย', '[MASKED]', '[MASKED]')).toBe('นาย [MASKED] [MASKED]');
    expect(formatPatientName('', '', '')).toBe('—');
    expect(formatPatientName(null, '  สมชาย ', undefined)).toBe('สมชาย');
  });
});

describe('statusBadgeMeta', () => {
  it('maps statuses to semantic tones', () => {
    expect(statusBadgeMeta(2).tone).toBe('success');
    expect(statusBadgeMeta(3).tone).toBe('danger');
    expect(statusBadgeMeta(1).tone).toBe('warning');
    expect(statusBadgeMeta(4).tone).toBe('neutral');
    expect(statusBadgeMeta(99).tone).toBe('neutral');
  });

  it('uses provided name and falls back to default Thai names', () => {
    expect(statusBadgeMeta(2, 'มารับบริการแล้ว').label).toBe('มารับบริการแล้ว');
    expect(statusBadgeMeta(3).label).toBe('ไม่มาตามนัด');
    expect(statusBadgeMeta(4, '').label).toBe('ยกเลิก');
    expect(statusBadgeMeta(77).label).toBe('สถานะ 77');
    expect(statusBadgeMeta(2).className).toContain('emerald');
    expect(statusBadgeMeta(3).className).toContain('red');
  });

  it('labels a NULL or zero status as unspecified and keeps it live-toned', () => {
    // HOSxP: a NULL status still counts as a live appointment (OAPP_ACTIVE_SQL),
    // so it must not read as a bogus "status 0" nor take the cancelled tone.
    expect(statusBadgeMeta(0).label).toBe('ไม่ระบุสถานะ');
    expect(statusBadgeMeta(0).tone).toBe('warning');
    expect(statusBadgeMeta(0, '').label).toBe('ไม่ระบุสถานะ');
    expect(statusBadgeMeta(Number.NaN).label).toBe('ไม่ระบุสถานะ');
    expect(statusBadgeMeta(-1).label).toBe('ไม่ระบุสถานะ');
  });
});

// HOSxP: statuses 1-3 (and NULL) are live appointments; 4 and above are
// cancel types (HOSxPAppointmentRulesUnit.pas, OAPP_ACTIVE_SQL).
describe('isCancelledStatus', () => {
  it('treats status 4 and above as cancelled, matching the badge tone', () => {
    expect(FIRST_CANCELLED_STATUS_ID).toBe(4);
    expect([0, 1, 2, 3].map(isCancelledStatus)).toEqual([false, false, false, false]);
    expect([4, 5, 40].map(isCancelledStatus)).toEqual([true, true, true]);
    for (const statusId of [1, 2, 3, 4, 5]) {
      expect(statusBadgeMeta(statusId).tone === 'neutral').toBe(isCancelledStatus(statusId));
    }
  });

  it('rejects non-numeric status ids', () => {
    expect(isCancelledStatus(Number.NaN)).toBe(false);
    expect(isCancelledStatus(Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe('formatClockTime', () => {
  const localNoon = new Date(2026, 11, 17, 9, 5, 42).getTime();

  it('formats a timestamp as a local 24-hour Thai clock time', () => {
    expect(formatClockTime(localNoon)).toBe('09:05 น.');
    expect(formatClockTime(new Date(2026, 11, 17, 18, 0).getTime())).toBe('18:00 น.');
  });

  it('renders an em dash for missing or invalid timestamps', () => {
    expect(formatClockTime(Number.NaN)).toBe('—');
  });
});

describe('validateDateRange and defaultDateRange', () => {
  it('rejects missing, inverted, malformed, and >366-day ranges with Thai messages', () => {
    expect(validateDateRange('', '2026-12-31').valid).toBe(false);
    expect(validateDateRange('2026-12-31', '2026-12-01').error).toContain('วันที่เริ่มต้น');
    expect(validateDateRange('bad', '2026-12-01').valid).toBe(false);
    expect(validateDateRange('2025-01-01', '2026-12-31').error).toContain('366');
    expect(validateDateRange('2026-01-01', '2026-12-31').valid).toBe(true); // 365 days
    expect(validateDateRange('2026-12-17', '2026-12-17').valid).toBe(true);
  });

  it('builds default range today..today+30', () => {
    const range = defaultDateRange(new Date(2026, 11, 17, 15, 30));
    expect(range).toEqual({ startDate: '2026-12-17', endDate: '2027-01-16' });
  });
});

describe('time slots and daily series', () => {
  it('derives slots preserving total including other hours', () => {
    const slots = deriveTimeSlots([
      { hour: 6, count: 273 },
      { hour: 8, count: 555 },
      { hour: 10, count: 31 },
      { hour: 12, count: 7 },
      { hour: 18, count: 3 },
    ]);
    const bySlot: Record<string, number> = Object.fromEntries(slots.map((s) => [s.slot, s.count]));
    expect(bySlot.morning).toBe(586);
    expect(bySlot.midday).toBe(7);
    expect(bySlot.afternoon).toBe(3);
    expect(bySlot.other).toBe(273);
    expect(slots.reduce((acc, s) => acc + s.count, 0)).toBe(869);
  });

  it('fills missing days and caps at 366', () => {
    const filled = fillMissingDays('2026-12-17', '2026-12-20', [{ date: '2026-12-18', count: 5 }]);
    expect(filled).toEqual([
      { date: '2026-12-17', count: 0 },
      { date: '2026-12-18', count: 5 },
      { date: '2026-12-19', count: 0 },
      { date: '2026-12-20', count: 0 },
    ]);
    const long = fillMissingDays('2025-01-01', '2026-12-31', []);
    expect(long.length).toBe(366);
    expect(fillMissingDays('2026-12-20', '2026-12-17', [])).toEqual([]);
  });

  it('calculates average with one decimal', () => {
    expect(calculateAverage([])).toBe(0);
    expect(calculateAverage([{ date: '2026-12-17', count: 1 }, { date: '2026-12-18', count: 2 }])).toBe(1.5);
  });

  it('computes summary with tie-breaking to earliest date', () => {
    const summary = computeSummary('2026-12-17', '2026-12-20', 10, [
      { date: '2026-12-17', count: 4 },
      { date: '2026-12-18', count: 6 },
      { date: '2026-12-19', count: 4 },
      { date: '2026-12-20', count: 0 },
    ]);
    expect(summary.total).toBe(10);
    expect(summary.daysInRange).toBe(4);
    expect(summary.avgPerDay).toBe(2.5);
    expect(summary.peakDay).toEqual({ date: '2026-12-18', count: 6 });
    expect(summary.quietDay).toEqual({ date: '2026-12-17', count: 4 });
    expect(summary.hasData).toBe(true);
  });

  it('returns no peak/quiet when there is no data', () => {
    const summary = computeSummary('2026-12-17', '2026-12-18', 0, []);
    expect(summary.peakDay).toBeNull();
    expect(summary.quietDay).toBeNull();
    expect(summary.hasData).toBe(false);
    expect(summary.avgPerDay).toBe(0);
  });
});

describe('sortAppointmentRows', () => {
  const rows: AppointmentRow[] = [
    { oappId: 3, hn: '003', patientName: 'C', nextdate: '2026-12-18', nexttime: '09:00', clinicCode: '010', clinicName: 'ข', depcode: '', departmentName: '', doctorCode: '1', doctorName: 'ก', statusId: 2, statusName: 'มารับบริการแล้ว' },
    { oappId: 1, hn: '001', patientName: 'A', nextdate: '2026-12-17', nexttime: null, clinicCode: '011', clinicName: 'ก', depcode: '', departmentName: '', doctorCode: '2', doctorName: 'ข', statusId: 1, statusName: 'รอให้ถึงวันนัด' },
    { oappId: 2, hn: '002', patientName: 'B', nextdate: '2026-12-17', nexttime: '08:00', clinicCode: '012', clinicName: 'ค', depcode: '', departmentName: '', doctorCode: '3', doctorName: 'ค', statusId: 3, statusName: 'ไม่มาตามนัด' },
  ];

  it('defaults to date, time (null last), oapp_id', () => {
    const sorted = sortAppointmentRows(rows, null);
    expect(sorted.map((r) => r.oappId)).toEqual([2, 1, 3]);
  });

  it('sorts ascending and descending by each column', () => {
    expect(sortAppointmentRows(rows, { key: 'hn', direction: 'desc' }).map((r) => r.hn)).toEqual(['003', '002', '001']);
    expect(sortAppointmentRows(rows, { key: 'nexttime', direction: 'asc' }).map((r) => r.oappId)).toEqual([2, 3, 1]);
    expect(sortAppointmentRows(rows, { key: 'nexttime', direction: 'desc' }).map((r) => r.oappId)).toEqual([3, 2, 1]);
    expect(sortAppointmentRows(rows, { key: 'clinicName', direction: 'asc' }).map((r) => r.oappId)).toEqual([1, 3, 2]);
  });
});

describe('export filename and error mapping', () => {
  it('builds sanitized filenames with range', () => {
    expect(buildExportFileName('2026-12-01', '2026-12-31')).toBe('appointments_2026-12-01_2026-12-31.xls');
    expect(buildExportFileName('bad/../x', '2026-12-31')).toBe('appointments_badx_2026-12-31.xls');
    expect(buildExportFileName('', '')).toBe('appointments.xls');
  });

  it('maps errors to actionable Thai messages', () => {
    expect(mapErrorMessage(new Error('SENSITIVE_BLOCKED: ...'))).toContain('HN');
    expect(mapErrorMessage(new Error('HTTP 429 rate limit'))).toContain('บ่อยเกินไป');
    expect(mapErrorMessage(new Error('Query timed out after 60 seconds'))).toContain('นานเกินไป');
    expect(mapErrorMessage(new Error('Failed to fetch'))).toContain('เชื่อมต่อ');
    expect(mapErrorMessage(new Error('Session unauthorized'))).toContain('เซสชัน');
    expect(mapErrorMessage(new Error('something weird'))).toContain('ไม่สามารถโหลดข้อมูลนัดหมายได้');
  });
});

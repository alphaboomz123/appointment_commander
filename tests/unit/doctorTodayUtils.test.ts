import { describe, it, expect } from 'vitest';
import type { AppointmentRow } from '@/services/appointmentService';
import {
  analyzeDoctorDay,
  appointmentHour,
  buildHourWindows,
  collectClinicOptions,
  findDuplicateHns,
  formatHourWindow,
  groupAppointmentsByHourSlot,
} from '@/utils/doctorTodayUtils';

function makeRow(overrides: Partial<AppointmentRow>): AppointmentRow {
  return {
    oappId: 1,
    hn: '0012345',
    patientName: 'นาย [MASKED] [MASKED]',
    nextdate: '2026-12-17',
    nexttime: '09:00',
    clinicCode: '010',
    clinicName: 'รังสีวิทยา',
    depcode: '037',
    departmentName: '037 ห้องตรวจสุขใจ',
    doctorCode: '0075',
    doctorName: '0075',
    statusId: 1,
    statusName: 'รอให้ถึงวันนัด',
    ...overrides,
  };
}

describe('formatHourWindow', () => {
  it('formats one-hour windows with padded hours', () => {
    expect(formatHourWindow(9)).toBe('09:00 – 10:00 น.');
    expect(formatHourWindow(0)).toBe('00:00 – 01:00 น.');
    expect(formatHourWindow(23)).toBe('23:00 – 24:00 น.');
  });
});

describe('appointmentHour', () => {
  it('extracts the hour from HH:mm or HH:mm:ss times', () => {
    expect(appointmentHour(makeRow({ nexttime: '09:30' }))).toBe(9);
    expect(appointmentHour(makeRow({ nexttime: '13:05:00' }))).toBe(13);
    expect(appointmentHour(makeRow({ nexttime: null }))).toBeNull();
    expect(appointmentHour(makeRow({ nexttime: 'bad' }))).toBeNull();
  });
});

describe('groupAppointmentsByHourSlot', () => {
  it('groups rows into sorted hour windows with times ordered inside', () => {
    const groups = groupAppointmentsByHourSlot([
      makeRow({ oappId: 3, nexttime: '09:40' }),
      makeRow({ oappId: 1, nexttime: '09:05' }),
      makeRow({ oappId: 2, nexttime: '08:30' }),
    ]);
    expect(groups.map((g) => g.hour)).toEqual([8, 9]);
    expect(groups[0].label).toBe('08:00 – 09:00 น.');
    expect(groups[1].label).toBe('09:00 – 10:00 น.');
    expect(groups[1].rows.map((r) => r.oappId)).toEqual([1, 3]);
  });

  it('puts untimed rows in a trailing group', () => {
    const groups = groupAppointmentsByHourSlot([
      makeRow({ oappId: 1, nexttime: null }),
      makeRow({ oappId: 2, nexttime: '10:00' }),
    ]);
    expect(groups.map((g) => g.hour)).toEqual([10, null]);
    expect(groups[1].label).toBe('ไม่ระบุเวลานัด');
    expect(groups[1].rows).toHaveLength(1);
  });

  it('returns an empty list for no rows', () => {
    expect(groupAppointmentsByHourSlot([])).toEqual([]);
  });
});

describe('buildHourWindows', () => {
  it('fills the 08:00-17:00 baseline and counts each hour', () => {
    const groups = groupAppointmentsByHourSlot([
      makeRow({ oappId: 1, nexttime: '09:10' }),
      makeRow({ oappId: 2, nexttime: '09:50' }),
      makeRow({ oappId: 3, nexttime: '08:00' }),
    ]);
    const windows = buildHourWindows(groups);
    expect(windows[0]).toMatchObject({ hour: 8, count: 1 });
    expect(windows.find((w) => w.hour === 9)?.count).toBe(2);
    expect(windows[windows.length - 1].hour).toBe(17);
    expect(windows).toHaveLength(10);
  });

  it('returns empty when there are no timed groups', () => {
    expect(buildHourWindows([])).toEqual([]);
  });
});

describe('collectClinicOptions', () => {
  it('dedupes clinics by code and sorts by display name', () => {
    const options = collectClinicOptions([
      makeRow({ clinicCode: '016', clinicName: 'สุขใจ' }),
      makeRow({ clinicCode: '010', clinicName: 'รังสีวิทยา' }),
      makeRow({ clinicCode: '010', clinicName: 'รังสีวิทยา' }),
    ]);
    expect(options).toHaveLength(2);
    expect(options.map((o) => o.code)).toEqual(['010', '016']);
  });

  it('falls back to the code when the clinic name is blank', () => {
    expect(collectClinicOptions([makeRow({ clinicCode: '099', clinicName: '' })])).toEqual([
      { code: '099', name: '099' },
    ]);
  });
});

describe('analyzeDoctorDay', () => {
  it('reports peak window, untimed count, clinic mix and duplicate HN advice', () => {
    const rows = [
      makeRow({ oappId: 1, hn: '001', nexttime: '09:10', clinicCode: '010', clinicName: 'รังสีวิทยา' }),
      makeRow({ oappId: 2, hn: '001', nexttime: '09:40', clinicCode: '016', clinicName: 'สุขใจ' }),
      makeRow({ oappId: 3, hn: '002', nexttime: null, clinicCode: '010', clinicName: 'รังสีวิทยา' }),
    ];
    const analysis = analyzeDoctorDay(rows);
    expect(analysis.total).toBe(3);
    expect(analysis.timedTotal).toBe(2);
    expect(analysis.untimedTotal).toBe(1);
    expect(analysis.peakWindow).toEqual({ label: '09:00 – 10:00 น.', count: 2 });
    expect(analysis.peakHour).toBe(9);
    expect(analysis.avgPerWindow).toBe(2);
    expect(analysis.duplicateHnCount).toBe(1);
    expect(analysis.clinicMix[0]).toEqual({ label: 'รังสีวิทยา', count: 2 });
    expect(analysis.advice.some((line) => line.includes('ยังไม่ระบุเวลา'))).toBe(true);
    expect(analysis.advice.some((line) => line.includes('HN ซ้ำ'))).toBe(true);
  });

  it('handles an empty day without advice noise', () => {
    const analysis = analyzeDoctorDay([]);
    expect(analysis.total).toBe(0);
    expect(analysis.peakWindow).toBeNull();
    expect(analysis.advice).toEqual(['ไม่มีนัดของแพทย์ในวันที่เลือก']);
  });
});

describe('findDuplicateHns', () => {
  it('returns HNs that appear more than once, sorted', () => {
    const result = findDuplicateHns([
      makeRow({ hn: '002' }),
      makeRow({ hn: '001' }),
      makeRow({ hn: '002' }),
      makeRow({ hn: '001' }),
      makeRow({ hn: '003' }),
    ]);
    expect(result).toEqual(['001', '002']);
  });

  it('ignores blank HNs and returns empty when no duplicates', () => {
    expect(findDuplicateHns([makeRow({ hn: '' }), makeRow({ hn: '' })])).toEqual([]);
    expect(findDuplicateHns([makeRow({ hn: '001' }), makeRow({ hn: '002' })])).toEqual([]);
  });
});

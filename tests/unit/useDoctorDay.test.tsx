import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { ConnectionConfig } from '@/types';
import { useDoctorDay } from '@/hooks/useDoctorDay';

vi.mock('@/services/bmsSession', () => ({
  executeSqlViaApi: vi.fn(),
}));

import { executeSqlViaApi } from '@/services/bmsSession';

const mockedExecute = vi.mocked(executeSqlViaApi);

const config: ConnectionConfig = {
  apiUrl: 'https://api.example',
  bearerToken: 'token-1',
  databaseType: 'postgresql',
  appIdentifier: 'BMS.Dashboard.React',
};

function responseFor(rows: Record<string, unknown>[]) {
  return {
    result: {},
    MessageCode: 200,
    Message: 'OK',
    RequestTime: '',
    data: rows,
    field_name: Object.keys(rows[0] ?? {}),
    record_count: rows.length,
  };
}

function mockSuccess() {
  mockedExecute.mockImplementation(async (sql: string) => {
    if (sql.includes('SELECT DISTINCT o.doctor')) {
      return responseFor([
        { code: '0075', name: '[MASKED]' },
        { code: '1116', name: '[MASKED]' },
      ]);
    }
    if (sql.includes('GROUP BY o.nextdate')) {
      return responseFor([{ appt_date: '2026-12-17', appointment_count: 2 }]);
    }
    if (sql.includes('COUNT(*) AS total_count')) {
      return responseFor([{ total_count: 2 }]);
    }
    return responseFor([
      {
        oapp_id: 1,
        hn: '001',
        pname: 'นาย',
        fname: '[MASKED]',
        lname: '[MASKED]',
        nextdate: '2026-12-17',
        nexttime: '09:00:00',
        clinic: '010',
        clinic_name: 'รังสีวิทยา',
        depcode: '037',
        department_name: '037 ห้องตรวจสุขใจ',
        doctor: '0075',
        doctor_name: '[MASKED]',
        oapp_status_id: 1,
        oapp_status_name: 'รอให้ถึงวันนัด',
      },
      {
        oapp_id: 2,
        hn: '002',
        pname: 'นาง',
        fname: '[MASKED]',
        lname: '[MASKED]',
        nextdate: '2026-12-17',
        nexttime: '09:30:00',
        clinic: '016',
        clinic_name: 'สุขใจ',
        depcode: '037',
        department_name: '037 ห้องตรวจสุขใจ',
        doctor: '0075',
        doctor_name: '[MASKED]',
        oapp_status_id: 1,
        oapp_status_name: 'รอให้ถึงวันนัด',
      },
    ]);
  });
}

beforeEach(() => {
  mockedExecute.mockReset();
});

describe('useDoctorDay', () => {
  it('loads doctors and the selected doctor schedule for the day', async () => {
    mockSuccess();
    const { result } = renderHook(() =>
      useDoctorDay({
        config,
        marketplaceToken: 'mkt',
        enabled: true,
        initialDoctorCode: '0075',
      }),
    );

    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    expect(result.current.doctors.map((d) => d.code)).toEqual(['0075', '1116']);
    expect(result.current.groups).toHaveLength(1);
    expect(result.current.groups[0].label).toBe('09:00 – 10:00 น.');
    expect(result.current.clinicOptions.map((c) => c.code)).toEqual(['010', '016']);

    const dayQuery = mockedExecute.mock.calls
      .map(([sql]) => sql)
      .find((sql) => sql.includes('o.doctor = :doctor_code'));
    expect(dayQuery).toBeTruthy();
    expect(dayQuery).toContain("o.nextdate BETWEEN :start_date AND :end_date");
    expect(dayQuery).toContain('o.oapp_status_id < 4');
  });

  it('reuses shared doctor options when the day is inside the dashboard range', async () => {
    mockSuccess();
    const { result } = renderHook(() =>
      useDoctorDay({
        config,
        marketplaceToken: 'mkt',
        enabled: true,
        initialDoctorCode: '0075',
        sharedDoctors: [{ code: '0075', name: '0075' }],
        sharedRange: { startDate: '2026-12-01', endDate: '2026-12-31' },
      }),
    );

    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    const optionCalls = mockedExecute.mock.calls.filter(([sql]) =>
      sql.includes('SELECT DISTINCT o.doctor'),
    );
    expect(optionCalls).toHaveLength(0);
    expect(result.current.doctors).toEqual([{ code: '0075', name: '0075' }]);

    act(() => result.current.setSelectedDate('2027-01-15'));
    await waitFor(() =>
      expect(
        mockedExecute.mock.calls.some(([sql]) => sql.includes('SELECT DISTINCT o.doctor')),
      ).toBe(true),
    );
  });

  it('does not query rows until a doctor is selected', async () => {
    mockSuccess();
    const { result } = renderHook(() =>
      useDoctorDay({ config, enabled: true }),
    );
    await waitFor(() => expect(result.current.doctors.length).toBeGreaterThan(0));
    expect(result.current.rows).toEqual([]);
    expect(
      mockedExecute.mock.calls.some(([sql]) => sql.includes('o.doctor = :doctor_code')),
    ).toBe(false);
  });

  it('loads monthly daily counts and builds calendar days for the doctor', async () => {
    mockSuccess();
    const { result } = renderHook(() =>
      useDoctorDay({ config, enabled: true, initialDoctorCode: '0075' }),
    );
    await waitFor(() =>
      expect(result.current.days.some((d) => d.date === '2026-12-17' && d.booked === 2)).toBe(true),
    );
    const calendarQuery = mockedExecute.mock.calls
      .map(([sql]) => sql)
      .find((sql) => sql.includes('GROUP BY o.nextdate') && sql.includes('o.doctor = :doctor_code'));
    expect(calendarQuery).toBeTruthy();
  });

  it('maps errors to Thai messages', async () => {
    mockedExecute.mockRejectedValue(new Error('Failed to fetch'));
    const { result } = renderHook(() =>
      useDoctorDay({ config, enabled: true, initialDoctorCode: '0075' }),
    );
    await waitFor(() => expect(result.current.error).toMatch(/ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้/));
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ConnectionConfig } from '@/types';
import {
  buildAppointmentListQuery,
  buildDailyCountQuery,
  fetchAppointments,
  fetchDailyCounts,
} from '@/services/appointmentService';

const config: ConnectionConfig = {
  apiUrl: 'https://mock-api.example',
  bearerToken: 'fixture-session-token',
  databaseType: 'postgresql',
  appIdentifier: 'BMS.Dashboard.React',
};

const filters = {
  startDate: '2026-12-17',
  endDate: '2026-12-18',
  doctorCode: '1116',
  depcode: '',
  clinicCode: '',
  statusId: 1,
  search: 'HN001',
  drillDownDate: null,
  drillDownHour: null,
};

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('appointment /api/sql contract', () => {
  it('sends a POST with sql, app, params, and marketplace-token; search only in params', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          result: {},
          MessageCode: 200,
          Message: 'OK',
          RequestTime: '',
          data: [
            {
              oapp_id: 2087991,
              hn: '0078961',
              pname: 'นาย',
              fname: '[MASKED]',
              lname: '[MASKED]',
              nextdate: '2026-12-17',
              nexttime: '06:00:00',
              clinic: '016',
              clinic_name: 'สุขใจ',
              depcode: '037',
              department_name: '037 ห้องตรวจสุขใจ',
              doctor: '1116',
              doctor_name: '[MASKED]',
              oapp_status_id: 1,
              oapp_status_name: 'รอให้ถึงวันนัด',
            },
          ],
          field: [2, 6, 6, 6, 6, 4, 5, 1, 6, 1, 6, 6, 6, 2, 6],
          field_name: ['oapp_id', 'hn', 'pname', 'fname', 'lname', 'nextdate', 'nexttime', 'clinic', 'clinic_name', 'depcode', 'department_name', 'doctor', 'doctor_name', 'oapp_status_id', 'oapp_status_name'],
          record_count: 1,
        }),
    });

    const rows = await fetchAppointments(config, 'mkt-abc', filters, { page: 1, pageSize: 50 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/api/sql');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer fixture-session-token');

    const body = JSON.parse(init.body);
    expect(body.app).toBe('BMS.Dashboard.React');
    expect(body['marketplace-token']).toBe('mkt-abc');
    expect(body.sql).toMatch(/^SELECT/);
    expect(body.sql).not.toContain('HN001');
    expect(body.params).toEqual({
      start_date: { value: '2026-12-17', value_type: 'date' },
      end_date: { value: '2026-12-18', value_type: 'date' },
      doctor_code: { value: '1116', value_type: 'string' },
      status_id: { value: 1, value_type: 'integer' },
      search: { value: '%HN001%', value_type: 'string' },
      limit: { value: 50, value_type: 'integer' },
      offset: { value: 0, value_type: 'integer' },
    });

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      oappId: 2087991,
      hn: '0078961',
      patientName: 'นาย [MASKED] [MASKED]',
      nextdate: '2026-12-17',
      nexttime: '06:00',
      clinicName: 'สุขใจ',
      departmentName: '037 ห้องตรวจสุขใจ',
      doctorCode: '1116',
      doctorName: '1116',
      statusId: 1,
      statusName: 'รอให้ถึงวันนัด',
    });
  });

  it('omits marketplace-token when not provided and parses daily counts', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          result: {},
          MessageCode: 200,
          Message: 'OK',
          RequestTime: '',
          data: [{ appt_date: '2026-12-17', appointment_count: 819 }],
          field_name: ['appt_date', 'appointment_count'],
          record_count: 1,
        }),
    });

    const counts = await fetchDailyCounts(config, undefined, filters);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).not.toHaveProperty('marketplace-token');
    expect(counts).toEqual([{ date: '2026-12-17', count: 819 }]);
  });

  it('raises a session error on MessageCode 401', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ result: {}, MessageCode: 401, Message: 'Unauthorized', RequestTime: '' }),
    });
    await expect(
      fetchDailyCounts(config, undefined, filters),
    ).rejects.toThrow(/Session unauthorized/);
  });

  it('raises a rate-limit error on HTTP 429', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 429,
      headers: { get: () => '10' },
      json: () => Promise.resolve({ message: 'too many requests' }),
    });
    await expect(
      fetchDailyCounts(config, undefined, filters),
    ).rejects.toThrow(/429/);
  });

  it('builders produce SELECT-only SQL with correct param value_types', () => {
    const list = buildAppointmentListQuery(filters, { page: 2, pageSize: 25 });
    expect(list.sql).toMatch(/^SELECT/);
    expect(list.params.limit).toEqual({ value: 25, value_type: 'integer' });
    expect(list.params.offset).toEqual({ value: 25, value_type: 'integer' });
    const daily = buildDailyCountQuery(filters);
    expect(daily.sql).toMatch(/^SELECT/);
    expect(daily.params.status_id).toEqual({ value: 1, value_type: 'integer' });
  });
});

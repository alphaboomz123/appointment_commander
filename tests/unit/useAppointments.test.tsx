import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { ConnectionConfig } from '@/types';
import { useAppointments } from '@/hooks/useAppointments';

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
      return responseFor([{ code: '0075', name: '[MASKED]' }]);
    }
    if (sql.includes('SELECT DISTINCT o.clinic')) {
      return responseFor([{ code: '010', name: 'รังสีวิทยา' }]);
    }
    if (sql.includes('SELECT DISTINCT o.depcode')) {
      return responseFor([{ code: '037', name: '037 ห้องตรวจสุขใจ' }]);
    }
    if (/^SELECT oapp_status_id AS code/.test(sql.trim())) {
      return responseFor([{ code: 1, name: 'รอให้ถึงวันนัด' }]);
    }
    if (sql.includes('COUNT(*) AS total_count')) {
      return responseFor([{ total_count: 2 }]);
    }
    if (sql.includes('GROUP BY o.nextdate')) {
      return responseFor([{ appt_date: '2026-12-17', appointment_count: 2 }]);
    }
    if (sql.includes('GROUP BY EXTRACT(HOUR FROM o.nexttime)')) {
      return responseFor([{ hour_slot: 8, appointment_count: 2 }]);
    }
    if (sql.includes('GROUP BY o.oapp_status_id')) {
      return responseFor([{ status_id: 1, status_name: 'รอให้ถึงวันนัด', appointment_count: 2 }]);
    }
    return responseFor([
      { oapp_id: 1, hn: '001', pname: 'นาย', fname: '[MASKED]', lname: '[MASKED]', nextdate: '2026-12-17', nexttime: '08:00:00', clinic: '010', clinic_name: 'รังสีวิทยา', depcode: '037', department_name: '037 ห้องตรวจสุขใจ', doctor: '0075', doctor_name: '[MASKED]', oapp_status_id: 1, oapp_status_name: 'รอให้ถึงวันนัด' },
      { oapp_id: 2, hn: '002', pname: 'นาง', fname: '[MASKED]', lname: '[MASKED]', nextdate: '2026-12-17', nexttime: '09:00:00', clinic: '010', clinic_name: 'รังสีวิทยา', depcode: null, department_name: null, doctor: '0075', doctor_name: '[MASKED]', oapp_status_id: 1, oapp_status_name: 'รอให้ถึงวันนัด' },
    ]);
  });
}

beforeEach(() => {
  mockedExecute.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useAppointments', () => {
  it('fetches list, counts, aggregates, and options when enabled', async () => {
    mockSuccess();
    const { result } = renderHook(() =>
      useAppointments({ config, marketplaceToken: 'mkt', enabled: true }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));
    await waitFor(() => expect(result.current.loadingOptions).toBe(false));

    expect(result.current.total).toBe(2);
    expect(result.current.sortedRows).toHaveLength(2);
    expect(result.current.sortedRows[0].doctorName).toBe('0075');
    expect(result.current.options.doctors).toEqual([{ code: '0075', name: '0075' }]);
    expect(result.current.summary.total).toBe(2);
    expect(result.current.timeSlots.find((s) => s.slot === 'morning')?.count).toBe(2);
    expect(result.current.statusCounts).toHaveLength(1);
    expect(result.current.filledDailyCounts.length).toBeGreaterThan(0);
  });

  it('does not fetch when disabled', async () => {
    mockSuccess();
    const { result } = renderHook(() =>
      useAppointments({ config: null, enabled: false }),
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockedExecute).not.toHaveBeenCalled();
    expect(result.current.rows).toEqual([]);
  });

  it('refetches on filter change and resets page to 1', async () => {
    mockSuccess();
    const { result } = renderHook(() =>
      useAppointments({ config, enabled: true }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => result.current.setPage(2));
    await waitFor(() => expect(result.current.page).toBe(2));

    mockedExecute.mockClear();
    act(() => result.current.setFilter({ doctorCode: '0075' }));
    await waitFor(() => expect(result.current.page).toBe(1));
    await waitFor(() => expect(result.current.loading).toBe(false));

    const listCall = mockedExecute.mock.calls.find(([sql]) => sql.includes('LIMIT :limit OFFSET :offset'));
    expect(listCall).toBeTruthy();
    expect(listCall?.[2]?.doctor_code).toEqual({ value: '0075', value_type: 'string' });
  });

  it('clears filters and drill-down', async () => {
    mockSuccess();
    const { result } = renderHook(() =>
      useAppointments({ config, enabled: true }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => result.current.setFilter({ doctorCode: '0075', search: 'abc', statusId: 2, includeCancelled: true }));
    expect(result.current.filters.includeCancelled).toBe(true);
    act(() => result.current.setDrillDown({ date: '2026-12-18', hour: 8 }));
    expect(result.current.filters.drillDownDate).toBe('2026-12-18');
    expect(result.current.filters.drillDownHour).toBe(8);

    act(() => result.current.clearDrillDown());
    expect(result.current.filters.drillDownDate).toBeNull();
    expect(result.current.filters.drillDownHour).toBeNull();

    act(() => result.current.clearFilters());
    expect(result.current.filters.doctorCode).toBe('');
    expect(result.current.filters.search).toBe('');
    expect(result.current.filters.statusId).toBeNull();
    expect(result.current.filters.includeCancelled).toBe(false);
    expect(result.current.sort).toBeNull();
  });

  // HOSxP: cancelled appointments (oapp_status_id >= 4) are not live load.
  it('excludes cancelled appointments by default and includes them on request', async () => {
    mockSuccess();
    const { result } = renderHook(() =>
      useAppointments({ config, enabled: true }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.filters.includeCancelled).toBe(false);

    // Every query against the appointment table itself (list, count and three
    // aggregates, plus the three range-scoped option lookups). The status
    // directory reads `oapp_status` and is deliberately excluded.
    const appointmentQueries = (): string[] =>
      mockedExecute.mock.calls
        .map(([sql]) => sql)
        .filter((sql) => /\bFROM oapp\s+o\b/.test(sql));
    const initialQueries = appointmentQueries();
    expect(initialQueries).toHaveLength(8);
    for (const sql of initialQueries) {
      expect(sql).toContain('o.oapp_status_id < 4');
    }

    mockedExecute.mockClear();
    act(() => result.current.setFilter({ includeCancelled: true }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.filters.includeCancelled).toBe(true);
    const widenedQueries = appointmentQueries();
    expect(widenedQueries.length).toBe(initialQueries.length);
    for (const sql of widenedQueries) {
      expect(sql).not.toContain('oapp_status_id < 4');
    }
  });

  it('records the last successful load time and keeps it across a failed refresh', async () => {
    mockSuccess();
    const { result } = renderHook(() =>
      useAppointments({ config, enabled: true }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    const firstLoadedAt = result.current.lastLoadedAt;
    expect(typeof firstLoadedAt).toBe('number');
    expect(firstLoadedAt).toBeGreaterThan(0);

    mockedExecute.mockRejectedValue(new Error('Failed to fetch'));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.error).toContain('เชื่อมต่อ'));
    // The timestamp must not advance: no newer data was actually loaded.
    expect(result.current.lastLoadedAt).toBe(firstLoadedAt);
  });

  it('has no load timestamp when the first load fails', async () => {
    mockedExecute.mockRejectedValue(new Error('Failed to fetch'));
    const { result } = renderHook(() =>
      useAppointments({ config, enabled: true }),
    );
    await waitFor(() => expect(result.current.error).toContain('เชื่อมต่อ'));
    expect(result.current.lastLoadedAt).toBeNull();
  });

  it('never keeps the previous total when a refresh fails', async () => {
    mockSuccess();
    const { result } = renderHook(() =>
      useAppointments({ config, enabled: true }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.total).toBe(2);

    mockedExecute.mockRejectedValue(new Error('Failed to fetch'));
    act(() => result.current.setFilter({ endDate: '2026-12-20' }));
    await waitFor(() => expect(result.current.error).toContain('เชื่อมต่อ'));
    // A stale count would enable export, drive paging and feed the KPI card
    // with a number that belongs to a different query.
    expect(result.current.total).toBe(0);
    expect(result.current.totalPages).toBe(1);
    expect(result.current.summaryError).toContain('เชื่อมต่อ');
  });

  it('ignores stale responses when filters change rapidly', async () => {
    let resolveFirst: ((value: ReturnType<typeof responseFor>) => void) | null = null;
    let callCount = 0;
    mockedExecute.mockImplementation((sql: string) => {
      if (!sql.includes('LIMIT :limit OFFSET :offset')) return Promise.resolve(responseFor([{ total: 0 }]));
      callCount += 1;
      if (callCount === 1) {
        return new Promise((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve(responseFor([{ oapp_id: 2, hn: '002', nextdate: '2026-12-17', nexttime: '09:00:00', oapp_status_id: 1, oapp_status_name: 'รอให้ถึงวันนัด' }]));
    });

    const { result } = renderHook(() =>
      useAppointments({ config, enabled: true }),
    );
    await waitFor(() => expect(callCount).toBe(1));
    act(() => result.current.setFilter({ doctorCode: '0075' }));
    await waitFor(() => expect(result.current.sortedRows[0]?.oappId).toBe(2));

    await act(async () => {
      resolveFirst?.(responseFor([{ oapp_id: 1, hn: '001', nextdate: '2026-12-17', nexttime: '08:00:00', oapp_status_id: 1, oapp_status_name: 'รอให้ถึงวันนัด' }]));
      await Promise.resolve();
    });
    expect(result.current.sortedRows.map((r) => r.oappId)).toEqual([2]);
  });

  it('sets Thai error from rejected list query and recovers on retry', async () => {
    mockSuccess();
    const { result } = renderHook(() =>
      useAppointments({ config, enabled: true }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    mockedExecute.mockRejectedValue(new Error('Failed to fetch'));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.error).toContain('เชื่อมต่อ'));

    mockSuccess();
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBeNull();
    expect(result.current.sortedRows).toHaveLength(2);
  });

  it('toggles sort asc → desc → none', async () => {
    mockSuccess();
    const { result } = renderHook(() =>
      useAppointments({ config, enabled: true }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => result.current.toggleSort('hn'));
    expect(result.current.sort).toEqual({ key: 'hn', direction: 'asc' });
    act(() => result.current.toggleSort('hn'));
    expect(result.current.sort).toEqual({ key: 'hn', direction: 'desc' });
    act(() => result.current.toggleSort('hn'));
    expect(result.current.sort).toBeNull();
  });

  it('exports workbook with current filters and reports outcome', async () => {
    mockSuccess();
    const download = vi.fn();
    const { result } = renderHook(() =>
      useAppointments({ config, enabled: true, download }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.exportToExcel();
    });
    expect(download).toHaveBeenCalledTimes(1);
    const [xml, fileName] = download.mock.calls[0] as [string, string];
    expect(xml).toContain('ss:Name="รายการนัดหมาย"');
    expect(xml).toContain('HN');
    expect(fileName).toMatch(/^appointments_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.xls$/);
    expect(outcome).toEqual({ truncated: false, rowCount: 2 });
    expect(result.current.lastExport).toEqual({ truncated: false, rowCount: 2 });
  });

  it('reports export error when no rows match', async () => {
    mockSuccess();
    const download = vi.fn();
    const { result } = renderHook(() =>
      useAppointments({ config, enabled: true, download }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));

    mockedExecute.mockResolvedValue(responseFor([]));
    await act(async () => {
      await result.current.exportToExcel();
    });
    expect(download).not.toHaveBeenCalled();
    expect(result.current.exportError).toContain('ไม่มีข้อมูล');
  });

  // The count query carries the drill-down (it drives paging and export) while
  // the daily and status aggregates describe the whole filtered period. The KPI
  // summary and the status breakdown are period views, so they must be based on
  // the period total: dividing a drilled day's count by the whole range's day
  // count produces an "average per day" that belongs to no real query.
  it('keeps the summary on the filtered period while the table total follows the drill-down', async () => {
    mockedExecute.mockImplementation(
      async (sql: string, _config: unknown, params) => {
        if (sql.includes('SELECT DISTINCT o.doctor')) return responseFor([{ code: '0075', name: '[MASKED]' }]);
        if (sql.includes('SELECT DISTINCT o.clinic')) return responseFor([{ code: '010', name: 'รังสีวิทยา' }]);
        if (sql.includes('SELECT DISTINCT o.depcode')) return responseFor([{ code: '037', name: '037 ห้องตรวจสุขใจ' }]);
        if (/^SELECT oapp_status_id AS code/.test(sql.trim())) return responseFor([{ code: 1, name: 'รอให้ถึงวันนัด' }]);
        const drilled = params?.drill_date?.value !== undefined;
        if (sql.includes('COUNT(*) AS total_count')) {
          return responseFor([{ total_count: drilled ? 1 : 3 }]);
        }
        if (sql.includes('GROUP BY o.nextdate')) {
          return responseFor([
            { appt_date: '2026-12-17', appointment_count: 2 },
            { appt_date: '2026-12-18', appointment_count: 1 },
          ]);
        }
        if (sql.includes('GROUP BY EXTRACT(HOUR FROM o.nexttime)')) {
          return responseFor([{ hour_slot: 8, appointment_count: 3 }]);
        }
        if (sql.includes('GROUP BY o.oapp_status_id')) {
          return responseFor([{ status_id: 1, status_name: 'รอให้ถึงวันนัด', appointment_count: 3 }]);
        }
        return responseFor([
          { oapp_id: 1, hn: '001', nextdate: '2026-12-17', nexttime: '08:00:00', oapp_status_id: 1, oapp_status_name: 'รอให้ถึงวันนัด' },
        ]);
      },
    );

    const { result } = renderHook(() =>
      useAppointments({ config, enabled: true }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.total).toBe(3);
    expect(result.current.periodTotal).toBe(3);
    expect(result.current.summary.total).toBe(3);

    act(() => result.current.setDrillDown({ date: '2026-12-17' }));
    await waitFor(() => expect(result.current.total).toBe(1));

    // Paging and export follow the drill-down; the summary stays on the period.
    expect(result.current.periodTotal).toBe(3);
    expect(result.current.summary.total).toBe(3);
    expect(result.current.summary.avgPerDay).toBe(
      Math.round((3 / result.current.summary.daysInRange) * 10) / 10,
    );
  });

  it('debounces search before querying', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockSuccess();
    const { result } = renderHook(() =>
      useAppointments({ config, enabled: true }),
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    mockedExecute.mockClear();

    act(() => result.current.setFilter({ search: 'HN001' }));
    expect(mockedExecute).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(350);
    });
    await waitFor(() => {
      const searchCall = mockedExecute.mock.calls.find(([sql]) => sql.includes('LIKE LOWER(:search)'));
      expect(searchCall).toBeTruthy();
    });
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ConnectionConfig, SqlApiResponse } from '@/types';
import {
  assertReadOnlySql,
  buildAppointmentFilterClause,
  buildAppointmentListQuery,
  buildClinicOptionsQuery,
  buildClinicDailyCountsQuery,
  buildClinicDailyLimitsQuery,
  buildClinicDirectoryQuery,
  buildDoctorDailyCountsQuery,
  buildDoctorDepartmentOptionsQuery,
  buildCountQuery,
  buildDailyCountQuery,
  buildDepartmentOptionsQuery,
  buildDoctorOptionsQuery,
  buildHourDistributionQuery,
  buildStatusBreakdownQuery,
  buildStatusOptionsQuery,
  fetchAllAppointmentsForExport,
  fetchAppointments,
  fetchDailyCounts,
  fetchClinicDailyLoad,
  fetchClinicDirectory,
  fetchDoctorDailyCounts,
  fetchDoctorDepartmentOptions,
  fetchFilterOptions,
  fetchHourDistribution,
  fetchStatusBreakdown,
  fetchTotalCount,
  mapClinicOption,
  mapDepartmentOption,
  mapDoctorOption,
  mapRows,
  mapStatusOption,
  toAppointmentRow,
  toDailyCount,
  toHourCount,
  toStatusCount,
  type AppointmentFilters,
} from '@/services/appointmentService';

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

const baseFilters: AppointmentFilters = {
  startDate: '2026-12-17',
  endDate: '2026-12-31',
  doctorCode: '',
  depcode: '',
  clinicCode: '',
  statusId: null,
  search: '',
  drillDownDate: null,
  drillDownHour: null,
};

function makeResponse(rows: Record<string, unknown>[], fieldNames?: string[]): SqlApiResponse {
  const names = fieldNames ?? Object.keys(rows[0] ?? {});
  return {
    result: {},
    MessageCode: 200,
    Message: 'OK',
    RequestTime: '',
    data: rows,
    field_name: names,
    record_count: rows.length,
  };
}

beforeEach(() => {
  mockedExecute.mockReset();
});

// ---------------------------------------------------------------------------
// Read-only guard
// ---------------------------------------------------------------------------

describe('assertReadOnlySql', () => {
  it('allows SELECT, WITH, SHOW, DESCRIBE, EXPLAIN', () => {
    expect(() => assertReadOnlySql('SELECT * FROM oapp')).not.toThrow();
    expect(() => assertReadOnlySql('WITH x AS (SELECT 1) SELECT * FROM x')).not.toThrow();
    expect(() => assertReadOnlySql('SHOW TABLES')).not.toThrow();
    expect(() => assertReadOnlySql('DESCRIBE oapp')).not.toThrow();
    expect(() => assertReadOnlySql('EXPLAIN SELECT 1')).not.toThrow();
  });

  it('rejects INSERT, UPDATE, DELETE, CREATE, DROP, ALTER, TRUNCATE, GRANT, REVOKE, MERGE, COPY', () => {
    for (const verb of ['INSERT INTO oapp', 'UPDATE oapp SET note=\'x\'', 'DELETE FROM oapp', 'CREATE TABLE x', 'DROP TABLE oapp', 'ALTER TABLE oapp', 'TRUNCATE oapp', 'GRANT ALL', 'REVOKE ALL', 'MERGE INTO oapp', 'COPY oapp TO STDOUT']) {
      expect(() => assertReadOnlySql(verb)).toThrow();
    }
  });

  it('rejects multi-statement payloads and empty strings', () => {
    expect(() => assertReadOnlySql('SELECT 1; DELETE FROM oapp')).toThrow();
    expect(() => assertReadOnlySql('   ')).toThrow();
    expect(() => assertReadOnlySql('')).toThrow();
  });

  it('rejects SELECT with write keyword tokens outside literals', () => {
    expect(() => assertReadOnlySql('SELECT 1 FROM oapp WHERE 1=1 UNION DELETE FROM oapp')).toThrow();
  });

  it('ignores keywords inside string literals', () => {
    expect(() => assertReadOnlySql("SELECT 'delete' AS word FROM oapp")).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Filter clause & builders
// ---------------------------------------------------------------------------

describe('buildAppointmentFilterClause', () => {
  it('binds date range with date value_type and no user interpolation', () => {
    const { sql, params } = buildAppointmentFilterClause({
      ...baseFilters,
      search: "'; DROP TABLE oapp; --",
    });
    expect(sql).toContain('o.nextdate BETWEEN :start_date AND :end_date');
    expect(params.start_date).toEqual({ value: '2026-12-17', value_type: 'date' });
    expect(params.end_date).toEqual({ value: '2026-12-31', value_type: 'date' });
    expect(sql).not.toContain('DROP TABLE');
    expect(params.search).toEqual({ value: "%'; DROP TABLE oapp; --%", value_type: 'string' });
  });

  it('adds doctor, depcode, clinic, status, search parameters when set', () => {
    const { sql, params } = buildAppointmentFilterClause({
      ...baseFilters,
      doctorCode: '0075',
      depcode: '010',
      clinicCode: '016',
      statusId: 2,
      search: 'HN123',
    });
    expect(sql).toContain('o.doctor = :doctor_code');
    expect(sql).toContain('o.depcode = :depcode');
    expect(sql).toContain('o.clinic = :clinic_code');
    expect(sql).toContain('o.oapp_status_id = :status_id');
    expect(sql).toContain('LOWER(o.hn) LIKE LOWER(:search)');
    expect(sql).toContain('LOWER(COALESCE(c.name, \'\')) LIKE LOWER(:search)');
    expect(params.doctor_code).toEqual({ value: '0075', value_type: 'string' });
    expect(params.depcode).toEqual({ value: '010', value_type: 'string' });
    expect(params.clinic_code).toEqual({ value: '016', value_type: 'string' });
    expect(params.status_id).toEqual({ value: 2, value_type: 'integer' });
    expect(params.search).toEqual({ value: '%HN123%', value_type: 'string' });
  });

  it('never references sensitive name columns in search', () => {
    const { sql } = buildAppointmentFilterClause({ ...baseFilters, search: 'abc' });
    expect(sql).not.toMatch(/fname|lname|d\.name/i);
  });

  it('applies drill-down date and hour only when requested', () => {
    const without = buildAppointmentFilterClause(
      { ...baseFilters, drillDownDate: '2026-12-18', drillDownHour: 8 },
      { includeDrillDown: false },
    );
    expect(without.sql).not.toContain('drill_date');
    expect(without.sql).not.toContain('drill_hour');

    const withDrill = buildAppointmentFilterClause(
      { ...baseFilters, drillDownDate: '2026-12-18', drillDownHour: 8 },
      { includeDrillDown: true },
    );
    expect(withDrill.sql).toContain('o.nextdate = :drill_date');
    expect(withDrill.sql).toContain('EXTRACT(HOUR FROM o.nexttime) = :drill_hour');
    expect(withDrill.params.drill_date).toEqual({ value: '2026-12-18', value_type: 'date' });
    expect(withDrill.params.drill_hour).toEqual({ value: 8, value_type: 'integer' });
  });

  it('throws on invalid date ranges', () => {
    expect(() => buildAppointmentFilterClause({ ...baseFilters, startDate: '2026-12-31', endDate: '2026-12-01' })).toThrow();
    expect(() => buildAppointmentFilterClause({ ...baseFilters, startDate: '', endDate: '2026-12-01' })).toThrow();
    expect(() => buildAppointmentFilterClause({ ...baseFilters, startDate: '2025-01-01', endDate: '2026-12-31' })).toThrow();
  });

  // HOSxP convention (HOSxPAppointmentRulesUnit.pas, OAPP_ACTIVE_SQL):
  // status 1 = waiting, 2 = came, 3 = missed; 4 and above are cancel types.
  // "Live" appointments are `(oapp_status_id < 4 or oapp_status_id is null)`.
  it('excludes cancelled appointments (status >= 4) by default', () => {
    const live = buildAppointmentFilterClause(baseFilters);
    expect(live.sql).toContain('(o.oapp_status_id < 4 OR o.oapp_status_id IS NULL)');
    expect(live.params.status_id).toBeUndefined();
  });

  it('includes cancelled appointments only when explicitly requested', () => {
    const all = buildAppointmentFilterClause({ ...baseFilters, includeCancelled: true });
    expect(all.sql).not.toContain('oapp_status_id < 4');
    expect(all.sql).not.toContain('o.oapp_status_id = :status_id');
    expect(all.params.status_id).toBeUndefined();
  });

  it('lets a specific status filter win over the live rule, including cancelled types', () => {
    const cancelledOnly = buildAppointmentFilterClause({ ...baseFilters, statusId: 4 });
    expect(cancelledOnly.sql).toContain('o.oapp_status_id = :status_id');
    expect(cancelledOnly.sql).not.toContain('oapp_status_id < 4');
    expect(cancelledOnly.params.status_id).toEqual({ value: 4, value_type: 'integer' });

    const specificLive = buildAppointmentFilterClause({
      ...baseFilters,
      statusId: 2,
      includeCancelled: true,
    });
    expect(specificLive.sql).toContain('o.oapp_status_id = :status_id');
    expect(specificLive.sql).not.toContain('oapp_status_id < 4');
  });

  it('ignores a non-numeric status id instead of binding NaN', () => {
    const spec = buildAppointmentFilterClause({ ...baseFilters, statusId: Number.NaN });
    expect(spec.sql).toContain('(o.oapp_status_id < 4 OR o.oapp_status_id IS NULL)');
    expect(spec.params.status_id).toBeUndefined();
  });
});

describe('SQL builders', () => {
  it('list query has joins, ordering, bound LIMIT/OFFSET, and drill-down', () => {
    const spec = buildAppointmentListQuery({ ...baseFilters, drillDownDate: '2026-12-18' }, { page: 2, pageSize: 25 });
    expect(spec.sql).toMatch(/^SELECT/);
    expect(spec.sql).toContain('LEFT JOIN patient p ON p.hn = o.hn');
    expect(spec.sql).toContain('LEFT JOIN clinic c ON c.clinic = o.clinic');
    expect(spec.sql).toContain('LEFT JOIN kskdepartment k ON k.depcode = o.depcode');
    expect(spec.sql).toContain('LEFT JOIN doctor d ON d.code = o.doctor');
    expect(spec.sql).toContain('LEFT JOIN oapp_status s ON s.oapp_status_id = o.oapp_status_id');
    expect(spec.sql).toContain('ORDER BY o.nextdate ASC, o.nexttime ASC, o.oapp_id ASC');
    expect(spec.sql).toContain('LIMIT :limit OFFSET :offset');
    expect(spec.params.limit).toEqual({ value: 25, value_type: 'integer' });
    expect(spec.params.offset).toEqual({ value: 25, value_type: 'integer' });
    expect(spec.params.drill_date).toEqual({ value: '2026-12-18', value_type: 'date' });
  });

  it('clamps page and page size bounds', () => {
    const low = buildAppointmentListQuery(baseFilters, { page: 0, pageSize: 0 });
    expect(low.params.limit).toEqual({ value: 50, value_type: 'integer' });
    expect(low.params.offset).toEqual({ value: 0, value_type: 'integer' });
    const high = buildAppointmentListQuery(baseFilters, { page: 1, pageSize: 9999 });
    expect(high.params.limit).toEqual({ value: 100, value_type: 'integer' });
  });

  it('count, daily, hour, status queries are SELECT-only and parameterized', () => {
    const specs = [
      buildCountQuery(baseFilters),
      buildDailyCountQuery(baseFilters),
      buildHourDistributionQuery(baseFilters),
      buildStatusBreakdownQuery(baseFilters),
    ];
    for (const spec of specs) {
      expect(spec.sql).toMatch(/^SELECT/);
      expect(spec.params.start_date).toEqual({ value: '2026-12-17', value_type: 'date' });
      expect(() => assertReadOnlySql(spec.sql)).not.toThrow();
    }
    expect(specs[0].sql).toContain('COUNT(*) AS total_count');
    expect(specs[1].sql).toContain('GROUP BY o.nextdate');
    expect(specs[1].sql).toContain('LIMIT 366');
    expect(specs[2].sql).toContain('EXTRACT(HOUR FROM o.nexttime)');
    expect(specs[2].sql).toContain('o.nexttime IS NOT NULL');
    expect(specs[3].sql).toContain('LEFT JOIN oapp_status s');

    // Every aggregate the dashboard shows as "load" must agree on what is live.
    for (const spec of specs) {
      expect(spec.sql).toContain('(o.oapp_status_id < 4 OR o.oapp_status_id IS NULL)');
    }
  });

  it('option queries are range-scoped with bound dates', () => {
    const doctor = buildDoctorOptionsQuery('2026-12-17', '2026-12-31');
    expect(doctor.sql).toContain('LEFT JOIN doctor d ON d.code = x.code');
    expect(doctor.sql).toContain('SELECT DISTINCT o.doctor');
    expect(doctor.params.start_date?.value_type).toBe('date');
    expect(doctor.sql).toContain('LIMIT 500');

    const clinic = buildClinicOptionsQuery('2026-12-17', '2026-12-31');
    expect(clinic.sql).toContain('LEFT JOIN clinic c ON c.clinic = o.clinic');
    expect(clinic.sql).toContain('DISTINCT');

    const dept = buildDepartmentOptionsQuery('2026-12-17', '2026-12-31');
    expect(dept.sql).toContain('LEFT JOIN kskdepartment k ON k.depcode = o.depcode');

    const status = buildStatusOptionsQuery();
    expect(status.sql).toContain('FROM oapp_status');
    expect(status.params).toEqual({});
  });

  it('option queries follow the same live-appointment rule as the data queries', () => {
    const liveSpecs = [
      buildDoctorOptionsQuery('2026-12-17', '2026-12-31'),
      buildClinicOptionsQuery('2026-12-17', '2026-12-31'),
      buildDepartmentOptionsQuery('2026-12-17', '2026-12-31'),
    ];
    for (const spec of liveSpecs) {
      expect(spec.sql).toContain('(o.oapp_status_id < 4 OR o.oapp_status_id IS NULL)');
      expect(() => assertReadOnlySql(spec.sql)).not.toThrow();
    }

    const allSpecs = [
      buildDoctorOptionsQuery('2026-12-17', '2026-12-31', true),
      buildClinicOptionsQuery('2026-12-17', '2026-12-31', true),
      buildDepartmentOptionsQuery('2026-12-17', '2026-12-31', true),
    ];
    for (const spec of allSpecs) {
      expect(spec.sql).not.toContain('oapp_status_id < 4');
      expect(spec.params.start_date).toEqual({ value: '2026-12-17', value_type: 'date' });
    }

    // The status directory is reference data and is never filtered.
    expect(buildStatusOptionsQuery().sql).not.toContain('oapp_status_id < 4');
  });

  it('doctor options keep orphan doctor codes, like clinics and departments', () => {
    // oapp.doctor can hold a code with no doctor master row; the dropdown must
    // still offer it (displayed as the code) or those rows cannot be filtered.
    const doctor = buildDoctorOptionsQuery('2026-12-17', '2026-12-31');
    expect(doctor.sql).toContain('SELECT DISTINCT o.doctor AS code');
    expect(doctor.sql).toContain('LEFT JOIN doctor d ON d.code = x.code');
    expect(doctor.sql).not.toMatch(/\bIN\s*\(/);
    expect(doctor.sql).toContain('LIMIT 500');
  });

  it('doctor options never apply DISTINCT to the protected doctor name', () => {
    // The server rejects SELECT DISTINCT ... d.name with SENSITIVE_BLOCKED
    // (DISTINCT:doctor.name). Dedupe on oapp.doctor in a subquery, then join
    // the doctor master row so the name is projected once per code.
    const doctor = buildDoctorOptionsQuery('2026-12-17', '2026-12-31');
    expect(doctor.sql).not.toMatch(/SELECT\s+DISTINCT[\s\S]*\bd\.name\b/i);
    expect(doctor.sql).not.toMatch(/ORDER BY[^\n]*\bd\.name\b/i);
    expect(doctor.sql).toContain('SELECT DISTINCT o.doctor AS code');
    expect(doctor.sql).toContain('LEFT JOIN doctor d ON d.code = x.code');
  });
});

// ---------------------------------------------------------------------------
// Transformers
// ---------------------------------------------------------------------------

describe('mapRows and transformers', () => {
  it('maps rows using field_name case-insensitively', () => {
    const rows = mapRows(makeResponse([{ HN: '001', NextDate: '2026-12-17' }], ['HN', 'NextDate']));
    expect(rows[0]).toEqual({ hn: '001', nextdate: '2026-12-17' });
    expect(mapRows(null)).toEqual([]);
    expect(mapRows({ result: {}, MessageCode: 200, Message: 'OK', RequestTime: '' })).toEqual([]);
  });

  it('toAppointmentRow handles masked doctor and null time', () => {
    const row = toAppointmentRow({
      oapp_id: '123',
      hn: '0012345',
      pname: 'นาย',
      fname: '[MASKED]',
      lname: '[MASKED]',
      nextdate: '2026-12-17T00:00:00',
      nexttime: null,
      clinic: '010',
      clinic_name: 'รังสีวิทยา',
      depcode: '037',
      department_name: '037 ห้องตรวจสุขใจ',
      doctor: '0075',
      doctor_name: '[MASKED]',
      oapp_status_id: 1,
      oapp_status_name: 'รอให้ถึงวันนัด',
    });
    expect(row).toEqual({
      oappId: 123,
      hn: '0012345',
      patientName: 'นาย [MASKED] [MASKED]',
      nextdate: '2026-12-17',
      nexttime: null,
      clinicCode: '010',
      clinicName: 'รังสีวิทยา',
      depcode: '037',
      departmentName: '037 ห้องตรวจสุขใจ',
      doctorCode: '0075',
      doctorName: '0075',
      statusId: 1,
      statusName: 'รอให้ถึงวันนัด',
    });
  });

  it('toAppointmentRow falls back to codes for orphan names and em dash for empty patient', () => {
    const row = toAppointmentRow({
      oapp_id: 1,
      hn: '',
      nextdate: '2026-12-17',
      nexttime: '08:30:00',
      clinic: '999',
      clinic_name: null,
      depcode: '998',
      department_name: null,
      doctor: '777',
      doctor_name: '',
      oapp_status_id: '2',
    });
    expect(row.patientName).toBe('—');
    expect(row.clinicName).toBe('999');
    expect(row.departmentName).toBe('998');
    expect(row.doctorName).toBe('777');
    expect(row.nexttime).toBe('08:30');
    expect(row.statusName).toBe('มารับบริการแล้ว');
  });

  it('maps daily, hour, and status counts with numeric coercion', () => {
    expect(toDailyCount({ appt_date: '2026-12-17', appointment_count: '819' })).toEqual({ date: '2026-12-17', count: 819 });
    expect(toHourCount({ hour_slot: '8', appointment_count: 12 })).toEqual({ hour: 8, count: 12 });
    expect(toStatusCount({ status_id: '3', status_name: 'ไม่มาตามนัด', appointment_count: 5 })).toEqual({ statusId: 3, statusName: 'ไม่มาตามนัด', count: 5 });
    expect(toStatusCount({ status_id: 99, status_name: '', appointment_count: 1 }).statusName).toBe('สถานะ 99');
  });

  it('labels appointments whose status is NULL as unspecified, not "status 0"', async () => {
    // HOSxP: NULL status is a live appointment; it reaches the client as null.
    expect(
      toStatusCount({ status_id: null, status_name: null, appointment_count: 3 }),
    ).toEqual({ statusId: 0, statusName: 'ไม่ระบุสถานะ', count: 3 });
    expect(
      toAppointmentRow({ oapp_id: 7, hn: '001', nextdate: '2026-12-17', oapp_status_id: null })
        .statusName,
    ).toBe('ไม่ระบุสถานะ');
  });

  it('maps option rows with display fallbacks', () => {
    expect(mapDoctorOption({ code: '0075', name: '[MASKED]' })).toEqual({ code: '0075', name: '0075' });
    expect(mapDoctorOption({ code: '0075', name: 'Dr. A' })).toEqual({ code: '0075', name: 'Dr. A' });
    expect(mapClinicOption({ code: '010', name: 'รังสีวิทยา' })).toEqual({ code: '010', name: 'รังสีวิทยา' });
    expect(mapClinicOption({ code: '010', name: '' })).toEqual({ code: '010', name: '010' });
    expect(mapDepartmentOption({ code: '037', name: '037 ห้องตรวจ' })).toEqual({ code: '037', name: '037 ห้องตรวจ' });
    expect(mapStatusOption({ code: 1, name: 'รอให้ถึงวันนัด' })).toEqual({ code: '1', name: 'รอให้ถึงวันนัด' });
  });
});

// ---------------------------------------------------------------------------
// Execution wrappers
// ---------------------------------------------------------------------------

describe('execution wrappers', () => {
  it('fetchAppointments passes sql, config, params, token and maps rows', async () => {
    mockedExecute.mockResolvedValueOnce(
      makeResponse([
        {
          oapp_id: 1,
          hn: '001',
          pname: 'นาย',
          fname: 'สมชาย',
          lname: 'ใจดี',
          nextdate: '2026-12-17',
          nexttime: '08:00:00',
          clinic: '010',
          clinic_name: 'รังสีวิทยา',
          depcode: null,
          department_name: null,
          doctor: '0075',
          doctor_name: 'Dr. A',
          oapp_status_id: 1,
          oapp_status_name: 'รอให้ถึงวันนัด',
        },
      ]),
    );
    const rows = await fetchAppointments(config, 'mkt', { ...baseFilters, doctorCode: '0075' }, { page: 1, pageSize: 50 });
    expect(mockedExecute).toHaveBeenCalledTimes(1);
    const [sql, cfg, params, token] = mockedExecute.mock.calls[0];
    expect(sql).toContain('SELECT o.oapp_id');
    expect(cfg).toBe(config);
    expect(params?.doctor_code).toEqual({ value: '0075', value_type: 'string' });
    expect(token).toBe('mkt');
    expect(rows).toHaveLength(1);
    expect(rows[0].patientName).toBe('นาย สมชาย ใจดี');
  });

  it('fetchTotalCount extracts total_count', async () => {
    mockedExecute.mockResolvedValueOnce(makeResponse([{ total_count: 1174 }]));
    await expect(fetchTotalCount(config, undefined, baseFilters)).resolves.toBe(1174);
  });

  it('fetchDailyCounts, fetchHourDistribution, fetchStatusBreakdown transform responses', async () => {
    mockedExecute.mockResolvedValueOnce(makeResponse([{ appt_date: '2026-12-17', appointment_count: 819 }]));
    await expect(fetchDailyCounts(config, undefined, baseFilters)).resolves.toEqual([{ date: '2026-12-17', count: 819 }]);

    mockedExecute.mockResolvedValueOnce(makeResponse([{ hour_slot: 8, appointment_count: 263 }]));
    await expect(fetchHourDistribution(config, undefined, baseFilters)).resolves.toEqual([{ hour: 8, count: 263 }]);

    mockedExecute.mockResolvedValueOnce(makeResponse([{ status_id: 2, status_name: 'มารับบริการแล้ว', appointment_count: 523 }]));
    await expect(fetchStatusBreakdown(config, undefined, baseFilters)).resolves.toEqual([{ statusId: 2, statusName: 'มารับบริการแล้ว', count: 523 }]);
  });

  it('fetchFilterOptions runs four parallel read-only queries', async () => {
    mockedExecute.mockResolvedValueOnce(makeResponse([{ code: '0075', name: '[MASKED]' }]));
    mockedExecute.mockResolvedValueOnce(makeResponse([{ code: '010', name: 'รังสีวิทยา' }]));
    mockedExecute.mockResolvedValueOnce(makeResponse([{ code: '037', name: '037 ห้องตรวจสุขใจ' }]));
    mockedExecute.mockResolvedValueOnce(makeResponse([{ code: 1, name: 'รอให้ถึงวันนัด' }]));
    const result = await fetchFilterOptions(config, 'mkt', '2026-12-17', '2026-12-18');
    expect(mockedExecute).toHaveBeenCalledTimes(4);
    expect(result.doctors).toEqual([{ code: '0075', name: '0075' }]);
    expect(result.clinics).toEqual([{ code: '010', name: 'รังสีวิทยา' }]);
    expect(result.departments).toEqual([{ code: '037', name: '037 ห้องตรวจสุขใจ' }]);
    expect(result.statuses).toEqual([{ code: '1', name: 'รอให้ถึงวันนัด' }]);
  });

  it('fetchFilterOptions sorts doctor options by display name in memory', async () => {
    mockedExecute.mockResolvedValueOnce(
      makeResponse([
        { code: 'B', name: '[MASKED]' },
        { code: 'A', name: 'Dr. ก' },
      ]),
    );
    mockedExecute.mockResolvedValueOnce(makeResponse([]));
    mockedExecute.mockResolvedValueOnce(makeResponse([]));
    mockedExecute.mockResolvedValueOnce(makeResponse([]));
    const result = await fetchFilterOptions(config, 'mkt', '2026-12-17', '2026-12-18');
    expect(result.doctors.map((d) => d.code)).toEqual(['B', 'A']);
  });

  it('fetchAllAppointmentsForExport pages and stops with truncated flag at maxRows', async () => {
    // maxRows=3, page size 100 → first page returns 4 rows, export takes 3 and marks truncated
    mockedExecute.mockResolvedValueOnce(
      makeResponse(
        [1, 2, 3, 4].map((id) => ({
          oapp_id: id,
          hn: `00${id}`,
          nextdate: '2026-12-17',
          nexttime: '08:00:00',
          oapp_status_id: 1,
        })),
      ),
    );
    const result = await fetchAllAppointmentsForExport(config, undefined, baseFilters, 3);
    expect(result.rows).toHaveLength(3);
    expect(result.truncated).toBe(true);
    expect(mockedExecute).toHaveBeenCalledTimes(1);
  });

  it('fetchAllAppointmentsForExport stops when a short page is returned', async () => {
    mockedExecute.mockResolvedValueOnce(
      makeResponse([
        { oapp_id: 1, hn: '001', nextdate: '2026-12-17', nexttime: '08:00:00', oapp_status_id: 1 },
      ]),
    );
    const result = await fetchAllAppointmentsForExport(config, undefined, baseFilters, 100);
    expect(result.rows).toHaveLength(1);
    expect(result.truncated).toBe(false);
  });
});

describe('clinic calendar queries', () => {
  it('builds the clinic directory query', () => {
    const spec = buildClinicDirectoryQuery();
    expect(spec.sql).toContain('SELECT clinic AS code, name');
    expect(spec.sql).toContain('FROM clinic');
    expect(spec.params).toEqual({});
    expect(() => assertReadOnlySql(spec.sql)).not.toThrow();
  });

  it('builds clinic daily counts with live rule and optional doctor', () => {
    const all = buildClinicDailyCountsQuery('2026-12-01', '2026-12-31', '065');
    expect(all.sql).toContain('o.clinic = :clinic_code');
    expect(all.sql).toContain('(o.oapp_status_id < 4 OR o.oapp_status_id IS NULL)');
    expect(all.sql).toContain('GROUP BY o.nextdate');
    expect(all.params.clinic_code).toEqual({ value: '065', value_type: 'string' });
    expect(all.params.doctor_code).toBeUndefined();

    const oneDoctor = buildClinicDailyCountsQuery('2026-12-01', '2026-12-31', '065', '0075');
    expect(oneDoctor.sql).toContain('o.doctor = :doctor_code');
    expect(oneDoctor.params.doctor_code).toEqual({ value: '0075', value_type: 'string' });
    expect(() => assertReadOnlySql(oneDoctor.sql)).not.toThrow();
  });

  it('builds clinic daily limit query summing duplicate rows', () => {
    const spec = buildClinicDailyLimitsQuery('2026-12-01', '2026-12-31', '065');
    expect(spec.sql).toContain('SUM(l.oapp_limit) AS appointment_limit');
    expect(spec.sql).toContain('FROM oapp_limit l');
    expect(spec.sql).toContain('l.oapp_clinic = :clinic_code');
    expect(spec.sql).toContain('GROUP BY l.oapp_date');
    expect(() => assertReadOnlySql(spec.sql)).not.toThrow();
  });

  it('rejects invalid ranges for clinic calendar queries', () => {
    expect(() => buildClinicDailyCountsQuery('2026-12-31', '2026-12-01', '065')).toThrow();
    expect(() => buildClinicDailyLimitsQuery('2026-12-31', '2026-12-01', '065')).toThrow();
  });

  it('fetchClinicDirectory and fetchClinicDailyLoad map rows', async () => {
    mockedExecute.mockResolvedValueOnce(
      makeResponse([{ code: '065', name: 'ศัลยกรรมทั่วไป' }]),
    );
    const clinics = await fetchClinicDirectory(config, 'mkt');
    expect(clinics).toEqual([{ code: '065', name: 'ศัลยกรรมทั่วไป' }]);

    mockedExecute.mockResolvedValueOnce(
      makeResponse([{ appt_date: '2026-12-17', appointment_count: 55 }]),
    );
    mockedExecute.mockResolvedValueOnce(
      makeResponse([{ appt_date: '2026-12-17', appointment_limit: 54 }]),
    );
    const load = await fetchClinicDailyLoad(config, 'mkt', '2026-12-01', '2026-12-31', '065');
    expect(load.counts).toEqual([{ date: '2026-12-17', count: 55 }]);
    expect(load.limits).toEqual([{ date: '2026-12-17', limit: 54 }]);
  });
});

describe('doctor calendar queries', () => {
  it('builds doctor daily counts with live rule and optional clinic/depcode', () => {
    const base = buildDoctorDailyCountsQuery('2026-12-01', '2026-12-31', '0075');
    expect(base.sql).toContain('o.doctor = :doctor_code');
    expect(base.sql).toContain('(o.oapp_status_id < 4 OR o.oapp_status_id IS NULL)');
    expect(base.sql).toContain('GROUP BY o.nextdate');
    expect(base.params.doctor_code).toEqual({ value: '0075', value_type: 'string' });
    expect(base.params.clinic_code).toBeUndefined();
    expect(base.params.depcode).toBeUndefined();

    const narrowed = buildDoctorDailyCountsQuery(
      '2026-12-01',
      '2026-12-31',
      '0075',
      '065',
      '069',
    );
    expect(narrowed.sql).toContain('o.clinic = :clinic_code');
    expect(narrowed.sql).toContain('o.depcode = :depcode');
    expect(narrowed.params.clinic_code).toEqual({ value: '065', value_type: 'string' });
    expect(narrowed.params.depcode).toEqual({ value: '069', value_type: 'string' });
    expect(() => assertReadOnlySql(narrowed.sql)).not.toThrow();
  });

  it('builds doctor depcode options without projecting protected doctor name', () => {
    const spec = buildDoctorDepartmentOptionsQuery('2026-12-01', '2026-12-31', '0075');
    expect(spec.sql).toContain('SELECT DISTINCT o.depcode AS code');
    expect(spec.sql).toContain('LEFT JOIN kskdepartment k ON k.depcode = x.code');
    expect(spec.sql).toContain('o.doctor = :doctor_code');
    expect(spec.sql).not.toMatch(/d\.name/);
    expect(() => assertReadOnlySql(spec.sql)).not.toThrow();
  });

  it('rejects invalid ranges and maps row responses', async () => {
    expect(() =>
      buildDoctorDailyCountsQuery('2026-12-31', '2026-12-01', '0075'),
    ).toThrow();
    expect(() =>
      buildDoctorDepartmentOptionsQuery('2026-12-31', '2026-12-01', '0075'),
    ).toThrow();

    mockedExecute.mockResolvedValueOnce(
      makeResponse([{ appt_date: '2026-12-18', appointment_count: 4 }]),
    );
    expect(
      await fetchDoctorDailyCounts(config, 'mkt', '2026-12-01', '2026-12-31', '0075'),
    ).toEqual([{ date: '2026-12-18', count: 4 }]);

    mockedExecute.mockResolvedValueOnce(
      makeResponse([{ code: '069', name: '069 จุดซักประวัติ' }]),
    );
    expect(
      await fetchDoctorDepartmentOptions(config, 'mkt', '2026-12-01', '2026-12-31', '0075'),
    ).toEqual([{ code: '069', name: '069 จุดซักประวัติ' }]);
  });
});

describe('SQL clause joining', () => {
  // A WHERE clause assembled from parts must join every part with AND/OR. A
  // missing connector is a syntax error the database rejects at runtime, and
  // neither the read-only guard (it checks keywords) nor substring assertions
  // (they check presence) can see it. This scans for two expressions sitting
  // next to each other with no operator between them, e.g. `<> '' (o.x < 4)`.
  const KEYWORDS = new Set([
    'AND', 'OR', 'NOT', 'IN', 'IS', 'NULL', 'LIKE', 'BETWEEN', 'FROM', 'WHERE',
    'GROUP', 'BY', 'ORDER', 'LIMIT', 'OFFSET', 'AS', 'ON', 'JOIN', 'LEFT',
    'SELECT', 'DISTINCT', 'ASC', 'DESC', 'HOUR',
  ]);
  const TOKEN = /'(?:[^']|'')*'|\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_]*|\S/g;

  /** Indexes where an expression is immediately followed by another expression. */
  function findUnjoinedExpressions(sql: string): string[] {
    const tokens = (sql.match(TOKEN) ?? []).filter((t) => t !== ';');
    const problems: string[] = [];
    for (let i = 1; i < tokens.length; i += 1) {
      const prev = tokens[i - 1];
      const curr = tokens[i];
      const isAtom = (t: string): boolean =>
        /^'|^\d|^[A-Za-z_]/.test(t) && !KEYWORDS.has(t.toUpperCase());
      const endsExpression = prev === ')' || isAtom(prev);
      const startsExpression = curr === '(' || isAtom(curr);
      // `name(` is a function call such as LOWER( or COUNT(, not two expressions.
      const isCall = curr === '(' && /^[A-Za-z_]/.test(prev) && !KEYWORDS.has(prev.toUpperCase());
      // `FROM oapp o` / `JOIN clinic c` is a table with its alias.
      const before = tokens[i - 2];
      const isTableAlias =
        isAtom(prev) && isAtom(curr) && (before === 'FROM' || before === 'JOIN');
      if (endsExpression && startsExpression && !isCall && !isTableAlias) {
        problems.push(`${prev} ${curr}`);
      }
    }
    return problems;
  }

  function boundSql(spec: { sql: string; params: Record<string, { value: unknown }> | undefined }): string {
    // Stand-ins shaped like what the BMS server substitutes for each type.
    const literals: Record<string, string> = {
      "'%'; DROP TABLE oapp; --%'": "'%search%'",
    };
    return spec.sql.replace(/:([a-z_]+)/g, (_match, name: string) => {
      const value = spec.params?.[name]?.value;
      const text = String(value);
      if (literals[text]) return literals[text];
      return typeof value === 'number' ? text : `'${text}'`;
    });
  }

  const everySpec = (): { sql: string; params: Record<string, { value: unknown }> }[] => {
    const specs: { sql: string; params: Record<string, { value: unknown }> }[] = [];
    for (const includeCancelled of [false, true]) {
      for (const statusId of [null, 2, 4]) {
        const filters: AppointmentFilters = {
          ...baseFilters,
          includeCancelled,
          statusId,
          doctorCode: '0075',
          depcode: '010',
          clinicCode: '016',
          search: 'HN123',
          drillDownDate: '2026-12-18',
          drillDownHour: 8,
        };
        specs.push(
          buildAppointmentListQuery(filters, { page: 2, pageSize: 25 }),
          buildCountQuery(filters),
          buildDailyCountQuery(filters),
          buildHourDistributionQuery(filters),
          buildStatusBreakdownQuery(filters),
        );
      }
      specs.push(
        buildDoctorOptionsQuery('2026-12-17', '2026-12-31', includeCancelled),
        buildClinicOptionsQuery('2026-12-17', '2026-12-31', includeCancelled),
        buildDepartmentOptionsQuery('2026-12-17', '2026-12-31', includeCancelled),
      );
    }
    specs.push(buildStatusOptionsQuery() as { sql: string; params: Record<string, { value: unknown }> });
    return specs;
  };

  it('detects the missing-connector pattern it exists to prevent', () => {
    expect(findUnjoinedExpressions("WHERE o.a <> '' (o.b < 4 OR o.b IS NULL)")).toEqual(["'' ("]);
    expect(findUnjoinedExpressions('WHERE (o.a < 4) (o.b IS NULL)')).toEqual([') (']);
    expect(findUnjoinedExpressions('WHERE o.a = 1 AND o.b = 2')).toEqual([]);
    expect(findUnjoinedExpressions("WHERE LOWER(o.hn) LIKE LOWER('%x%') AND EXTRACT(HOUR FROM o.t) = 8")).toEqual([]);
  });

  it('joins every clause of every query with AND/OR (no unconnected expressions)', () => {
    const specs = everySpec();
    // 2 include-cancelled modes x (3 status choices x 5 data queries + 3 option
    // queries), plus the status directory.
    expect(specs.length).toBe(37);
    for (const spec of specs) {
      expect(findUnjoinedExpressions(boundSql(spec)), spec.sql).toEqual([]);
    }
  });

  it('places the live rule behind an explicit AND in each options query', () => {
    const live = [buildDoctorOptionsQuery('2026-12-17', '2026-12-31'), buildClinicOptionsQuery('2026-12-17', '2026-12-31'), buildDepartmentOptionsQuery('2026-12-17', '2026-12-31')];
    for (const spec of live) {
      // The doctor options query wraps its dedupe subquery; clinics and
      // departments close their WHERE directly before ORDER BY.
      expect(spec.sql).toMatch(/<> ''\s+AND \(o\.oapp_status_id < 4 OR o\.oapp_status_id IS NULL\)\s+(?:\) AS x\nLEFT JOIN doctor d ON d\.code = x\.code\nORDER BY x\.code ASC|ORDER BY)/);
    }
    const all = [buildDoctorOptionsQuery('2026-12-17', '2026-12-31', true), buildClinicOptionsQuery('2026-12-17', '2026-12-31', true), buildDepartmentOptionsQuery('2026-12-17', '2026-12-31', true)];
    for (const spec of all) {
      expect(spec.sql).toMatch(/<> ''\s+(?:\) AS x\nLEFT JOIN doctor d ON d\.code = x\.code\nORDER BY x\.code ASC|ORDER BY)/);
    }
  });
});

describe('fetchAllAppointmentsForExport at a cap that is a multiple of the page size', () => {
  function appointmentRow(id: number): Record<string, unknown> {
    return {
      oapp_id: id,
      hn: String(id).padStart(6, '0'),
      nextdate: '2026-12-17',
      nexttime: '08:00:00',
      oapp_status_id: 1,
    };
  }

  /** Simulate the server's LIMIT/OFFSET window over a result set of `total` rows. */
  function mockPagedSource(total: number): void {
    mockedExecute.mockImplementation(async (_sql: string, _cfg: unknown, params) => {
      const bound = (params ?? {}) as Record<string, { value: number }>;
      const offset = Number(bound.offset.value);
      const limit = Number(bound.limit.value);
      const length = Math.max(0, Math.min(limit, total - offset));
      const rows = Array.from({ length }, (_, index) => appointmentRow(offset + index + 1));
      return makeResponse(rows);
    });
  }

  function boundParams(callIndex: number): Record<string, { value: number; value_type: string }> {
    const params = mockedExecute.mock.calls[callIndex]?.[2];
    if (!params) throw new Error(`call ${callIndex} has no params`);
    return params as Record<string, { value: number; value_type: string }>;
  }

  it('reports truncated=false when the result set exactly fills the cap', async () => {
    mockPagedSource(200);
    const result = await fetchAllAppointmentsForExport(config, undefined, baseFilters, 200);
    expect(result.rows).toHaveLength(200);
    expect(result.rows[199]?.oappId).toBe(200);
    expect(result.truncated).toBe(false);
    // Two full pages, then a single-row probe positioned exactly at the cap.
    expect(mockedExecute).toHaveBeenCalledTimes(3);
    expect(boundParams(2).limit).toEqual({ value: 1, value_type: 'integer' });
    expect(boundParams(2).offset).toEqual({ value: 200, value_type: 'integer' });
  });

  it('reports truncated=true when a row exists beyond the cap', async () => {
    mockPagedSource(201);
    const result = await fetchAllAppointmentsForExport(config, undefined, baseFilters, 200);
    expect(result.rows).toHaveLength(200);
    expect(result.truncated).toBe(true);
  });

  it('is correct at the production cap (10,000 rows in 100-row pages)', async () => {
    mockPagedSource(10_000);
    const exact = await fetchAllAppointmentsForExport(config, undefined, baseFilters);
    expect(exact.rows).toHaveLength(10_000);
    expect(exact.rows[0]?.oappId).toBe(1);
    expect(exact.rows[9_999]?.oappId).toBe(10_000);
    expect(exact.truncated).toBe(false);
    expect(boundParams(100).offset).toEqual({ value: 10_000, value_type: 'integer' });

    mockedExecute.mockClear();
    mockPagedSource(10_001);
    const over = await fetchAllAppointmentsForExport(config, undefined, baseFilters);
    expect(over.rows).toHaveLength(10_000);
    expect(over.truncated).toBe(true);
  });
});

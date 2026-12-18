// =============================================================================
// Appointment Commander - Read-only HOSxP appointment service
//
// Business logic for building parameterized SELECT queries against HOSxP
// appointment tables, executing them through the BMS read-only SQL API, and
// transforming raw rows into typed view models.
//
// HOSxP conventions:
// - oapp is the appointment table; nextdate is the appointment date and
//   nexttime is the (nullable) appointment time.
// - oapp.doctor -> doctor.code, oapp.clinic -> clinic.clinic,
//   oapp.depcode -> kskdepartment.depcode (จุดซัก/จุดบริการ),
//   oapp.oapp_status_id -> oapp_status.oapp_status_id, oapp.hn -> patient.hn.
// - Privacy: patient names and doctor names are pre-masked by the BMS API.
//   Search must never predicate on patient.fname/lname or doctor.name
//   (the server rejects such queries with SENSITIVE_BLOCKED).
// =============================================================================

import type { ConnectionConfig, SqlApiResponse, SqlParams } from '@/types';
import { executeSqlViaApi } from '@/services/bmsSession';
import {
  FIRST_CANCELLED_STATUS_ID,
  formatClinicDisplay,
  formatDepartmentDisplay,
  formatDoctorDisplay,
  formatPatientName,
  normalizeTime,
  statusBadgeMeta,
  validateDateRange,
} from '@/utils/appointmentUtils';

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------

export interface AppointmentFilters {
  startDate: string;
  endDate: string;
  doctorCode: string;
  depcode: string;
  clinicCode: string;
  statusId: number | null;
  search: string;
  /** Include cancel-type statuses (oapp_status_id >= 4). Defaults to false. */
  includeCancelled?: boolean;
  drillDownDate?: string | null;
  drillDownHour?: number | null;
}

/** The filter fields a user may change from the filter bar (no drill-down). */
export type AppointmentFilterPatch = Partial<
  Pick<
    AppointmentFilters,
    | 'startDate'
    | 'endDate'
    | 'doctorCode'
    | 'depcode'
    | 'clinicCode'
    | 'statusId'
    | 'includeCancelled'
    | 'search'
  >
>;

export interface AppointmentRow {
  oappId: number;
  hn: string;
  patientName: string;
  nextdate: string;
  nexttime: string | null;
  clinicCode: string;
  clinicName: string;
  depcode: string;
  departmentName: string;
  doctorCode: string;
  doctorName: string;
  statusId: number;
  statusName: string;
}

export interface DailyCount {
  date: string;
  count: number;
}

export interface DailyLimit {
  date: string;
  limit: number | null;
}

export interface ClinicDailyLoad {
  counts: DailyCount[];
  limits: DailyLimit[];
}

export interface HourCount {
  hour: number;
  count: number;
}

export interface TimeSlotCount {
  slot: string;
  label: string;
  count: number;
}

export interface StatusCount {
  statusId: number;
  statusName: string;
  count: number;
}

export interface AppointmentSummary {
  total: number;
  daysInRange: number;
  avgPerDay: number;
  peakDay: DailyCount | null;
  quietDay: DailyCount | null;
  hasData: boolean;
}

export interface AppointmentOption {
  code: string;
  name: string;
}

export type DoctorOption = AppointmentOption;
export type ClinicOption = AppointmentOption;
export type DepartmentOption = AppointmentOption;
export type StatusOption = AppointmentOption;

export type AppointmentSortKey =
  | 'nextdate'
  | 'nexttime'
  | 'hn'
  | 'clinicName'
  | 'doctorName'
  | 'statusName';

export type SortDirection = 'asc' | 'desc';

export interface AppointmentSort {
  key: AppointmentSortKey;
  direction: SortDirection;
}

export interface AppointmentPageOptions {
  page: number;
  pageSize: number;
  sort?: AppointmentSort | null;
}

export interface AppointmentListPage {
  rows: AppointmentRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface AppointmentOptions {
  doctors: DoctorOption[];
  clinics: ClinicOption[];
  departments: DepartmentOption[];
  statuses: StatusOption[];
}

export interface ExportResult {
  rows: AppointmentRow[];
  truncated: boolean;
}

export interface AppointmentQuerySpec {
  sql: string;
  params: SqlParams;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;
export const MAX_DATE_SPAN_DAYS = 366;
export const MAX_EXPORT_ROWS = 10_000;
export const EXPORT_PAGE_SIZE = 100;
export const OPTION_LIMIT = 500;

/**
 * HOSxP: `OAPP_ACTIVE_SQL` — HOSxP counts booked appointments against day
 * limits, and scopes its appointment list's default "all" view, with exactly
 * this predicate (statuses below FIRST_CANCELLED_STATUS_ID, or NULL). The
 * dashboard applies the same rule everywhere so cancelled appointments do not
 * inflate the daily load the user is trying to plan around.
 */
export const LIVE_APPOINTMENT_SQL = `(o.oapp_status_id < ${FIRST_CANCELLED_STATUS_ID} OR o.oapp_status_id IS NULL)`;

/** The live-appointment predicate, unless cancel-type rows are requested. */
function liveConditions(includeCancelled: boolean | undefined): string[] {
  return includeCancelled ? [] : [LIVE_APPOINTMENT_SQL];
}

const FORBIDDEN_SQL_PATTERN =
  /\b(INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|TRUNCATE|GRANT|REVOKE|MERGE|COPY|CALL|EXEC)\b/i;

// ---------------------------------------------------------------------------
// Read-only guard
// ---------------------------------------------------------------------------

/** Strip single-quoted strings and comments before token inspection. */
function stripLiteralsAndComments(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/'(?:[^']|'')*'/g, "''");
}

/**
 * Throw when `sql` is not a single read-only statement.
 *
 * Allows SELECT, WITH ... SELECT, SHOW, DESCRIBE, EXPLAIN only. Rejects DML/
 * DDL keywords and multi-statement payloads.
 */
export function assertReadOnlySql(sql: string): void {
  if (typeof sql !== 'string' || sql.trim().length === 0) {
    throw new Error('SQL statement is empty');
  }
  const stripped = stripLiteralsAndComments(sql);
  const trimmed = stripped.trim().replace(/;$/, '').trim();
  if (trimmed.includes(';')) {
    throw new Error('Multiple SQL statements are not allowed');
  }
  const firstVerb = /^([A-Za-z]+)/.exec(trimmed)?.[1]?.toUpperCase() ?? '';
  const allowedFirstVerbs = new Set(['SELECT', 'WITH', 'SHOW', 'DESCRIBE', 'EXPLAIN']);
  if (!allowedFirstVerbs.has(firstVerb)) {
    throw new Error(`Only read-only SQL statements are allowed (got ${firstVerb || 'unknown'})`);
  }
  const forbidden = FORBIDDEN_SQL_PATTERN.exec(trimmed);
  if (forbidden) {
    throw new Error(`Write SQL keyword "${forbidden[1].toUpperCase()}" is not allowed`);
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function assertValidFilters(filters: AppointmentFilters): void {
  const validation = validateDateRange(
    filters.startDate,
    filters.endDate,
    MAX_DATE_SPAN_DAYS,
  );
  if (!validation.valid) {
    throw new Error(validation.error ?? 'ช่วงวันที่ไม่ถูกต้อง');
  }
}

/** True when a concrete, numeric status filter is selected. */
function hasStatusFilter(filters: AppointmentFilters): boolean {
  const { statusId } = filters;
  return (
    statusId !== null && statusId !== undefined && Number.isFinite(statusId)
  );
}

function normalizePageSize(pageSize: number): number {
  if (!Number.isFinite(pageSize) || pageSize <= 0) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.floor(pageSize), MAX_PAGE_SIZE);
}

function normalizePage(page: number): number {
  if (!Number.isFinite(page) || page < 1) return 1;
  return Math.floor(page);
}

/** Safe numeric coercion from API values (numbers, numeric strings, null). */
function safeNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (value === null || value === undefined || value === '') return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function safeString(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

function normalizeIsoDate(value: unknown): string {
  return safeString(value).trim().slice(0, 10);
}

/** Case-insensitive field lookup on a raw row. */
function getField(raw: Record<string, unknown>, names: string[]): unknown {
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(raw, name)) return raw[name];
  }
  const lowerMap = new Map<string, unknown>();
  for (const [key, value] of Object.entries(raw)) {
    lowerMap.set(key.toLowerCase(), value);
  }
  for (const name of names) {
    const lowered = name.toLowerCase();
    if (lowerMap.has(lowered)) return lowerMap.get(lowered);
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Query builders
// ---------------------------------------------------------------------------

export interface FilterClauseOptions {
  includeDrillDown?: boolean;
}

/** Build the shared WHERE clause and bound params for appointment filters. */
export function buildAppointmentFilterClause(
  filters: AppointmentFilters,
  options: FilterClauseOptions = {},
): AppointmentQuerySpec {
  assertValidFilters(filters);

  const conditions: string[] = [
    'o.nextdate BETWEEN :start_date AND :end_date',
  ];
  const params: SqlParams = {
    start_date: { value: filters.startDate, value_type: 'date' },
    end_date: { value: filters.endDate, value_type: 'date' },
  };

  if (filters.doctorCode) {
    conditions.push('o.doctor = :doctor_code');
    params.doctor_code = { value: filters.doctorCode, value_type: 'string' };
  }
  if (filters.depcode) {
    conditions.push('o.depcode = :depcode');
    params.depcode = { value: filters.depcode, value_type: 'string' };
  }
  if (filters.clinicCode) {
    conditions.push('o.clinic = :clinic_code');
    params.clinic_code = { value: filters.clinicCode, value_type: 'string' };
  }
  if (hasStatusFilter(filters)) {
    // A specific status wins, so cancel-type statuses can still be inspected.
    conditions.push('o.oapp_status_id = :status_id');
    params.status_id = { value: filters.statusId as number, value_type: 'integer' };
  } else if (!filters.includeCancelled) {
    // HOSxP: OAPP_ACTIVE_SQL — cancelled rows (status >= 4) are not live load.
    conditions.push(LIVE_APPOINTMENT_SQL);
  }

  const search = (filters.search ?? '').trim();
  if (search) {
    // Privacy: only allowed non-sensitive columns may be searched.
    conditions.push(
      "(LOWER(o.hn) LIKE LOWER(:search) OR LOWER(COALESCE(o.doctor, '')) LIKE LOWER(:search) OR LOWER(COALESCE(o.clinic, '')) LIKE LOWER(:search) OR LOWER(COALESCE(c.name, '')) LIKE LOWER(:search) OR LOWER(COALESCE(o.depcode, '')) LIKE LOWER(:search))",
    );
    params.search = { value: `%${search}%`, value_type: 'string' };
  }

  if (options.includeDrillDown) {
    if (filters.drillDownDate) {
      conditions.push('o.nextdate = :drill_date');
      params.drill_date = { value: filters.drillDownDate, value_type: 'date' };
    }
    if (
      filters.drillDownHour !== null &&
      filters.drillDownHour !== undefined &&
      Number.isFinite(filters.drillDownHour)
    ) {
      conditions.push('EXTRACT(HOUR FROM o.nexttime) = :drill_hour');
      params.drill_hour = {
        value: Math.floor(filters.drillDownHour),
        value_type: 'integer',
      };
    }
  }

  return { sql: conditions.join(' AND '), params };
}

const LIST_SELECT = `SELECT o.oapp_id, o.hn, p.pname, p.fname, p.lname, o.nextdate, o.nexttime, o.clinic, c.name AS clinic_name, o.depcode, k.department AS department_name, o.doctor, d.name AS doctor_name, o.oapp_status_id, s.oapp_status_name
FROM oapp o
LEFT JOIN patient p ON p.hn = o.hn
LEFT JOIN clinic c ON c.clinic = o.clinic
LEFT JOIN kskdepartment k ON k.depcode = o.depcode
LEFT JOIN doctor d ON d.code = o.doctor
LEFT JOIN oapp_status s ON s.oapp_status_id = o.oapp_status_id`;

const COUNT_FROM = `FROM oapp o
LEFT JOIN clinic c ON c.clinic = o.clinic`;

/** Build the paginated appointment list query. */
export function buildAppointmentListQuery(
  filters: AppointmentFilters,
  pageOptions: AppointmentPageOptions,
): AppointmentQuerySpec {
  const page = normalizePage(pageOptions.page);
  const pageSize = normalizePageSize(pageOptions.pageSize);
  const offset = (page - 1) * pageSize;
  const filter = buildAppointmentFilterClause(filters, { includeDrillDown: true });
  const params: SqlParams = {
    ...filter.params,
    limit: { value: pageSize, value_type: 'integer' },
    offset: { value: offset, value_type: 'integer' },
  };
  const sql = `${LIST_SELECT}
WHERE ${filter.sql}
ORDER BY o.nextdate ASC, o.nexttime ASC, o.oapp_id ASC
LIMIT :limit OFFSET :offset`;
  return { sql, params };
}

/** Build the total-count query for the filtered set (includes drill-down). */
export function buildCountQuery(filters: AppointmentFilters): AppointmentQuerySpec {
  const filter = buildAppointmentFilterClause(filters, { includeDrillDown: true });
  const sql = `SELECT COUNT(*) AS total_count
${COUNT_FROM}
WHERE ${filter.sql}`;
  return { sql, params: filter.params };
}

/** Build the daily appointment count query (whole filtered period). */
export function buildDailyCountQuery(filters: AppointmentFilters): AppointmentQuerySpec {
  const filter = buildAppointmentFilterClause(filters);
  const sql = `SELECT o.nextdate AS appt_date, COUNT(*) AS appointment_count
${COUNT_FROM}
WHERE ${filter.sql}
GROUP BY o.nextdate
ORDER BY o.nextdate ASC
LIMIT ${MAX_DATE_SPAN_DAYS}`;
  return { sql, params: filter.params };
}

/** Build the hourly distribution query, excluding NULL appointment times. */
export function buildHourDistributionQuery(filters: AppointmentFilters): AppointmentQuerySpec {
  const filter = buildAppointmentFilterClause(filters);
  const sql = `SELECT EXTRACT(HOUR FROM o.nexttime) AS hour_slot, COUNT(*) AS appointment_count
${COUNT_FROM}
WHERE ${filter.sql} AND o.nexttime IS NOT NULL
GROUP BY EXTRACT(HOUR FROM o.nexttime)
ORDER BY EXTRACT(HOUR FROM o.nexttime) ASC
LIMIT 24`;
  return { sql, params: filter.params };
}

/** Build the status breakdown query. */
export function buildStatusBreakdownQuery(filters: AppointmentFilters): AppointmentQuerySpec {
  const filter = buildAppointmentFilterClause(filters);
  const sql = `SELECT o.oapp_status_id AS status_id, s.oapp_status_name AS status_name, COUNT(*) AS appointment_count
FROM oapp o
LEFT JOIN clinic c ON c.clinic = o.clinic
LEFT JOIN oapp_status s ON s.oapp_status_id = o.oapp_status_id
WHERE ${filter.sql}
GROUP BY o.oapp_status_id, s.oapp_status_name
ORDER BY o.oapp_status_id ASC
LIMIT 100`;
  return { sql, params: filter.params };
}

/** Bound date-range params shared by the range-scoped option queries. */
function rangeParams(startDate: string, endDate: string): SqlParams {
  return {
    start_date: { value: startDate, value_type: 'date' },
    end_date: { value: endDate, value_type: 'date' },
  };
}

/**
 * WHERE clause for a range-scoped options query.
 *
 * Every condition is an array element joined with `AND`, so an optional rule
 * can never be emitted without its connector (a hand-written `AND` next to an
 * optional clause once produced `<> '' (o.oapp_status_id < 4 ...)`, which the
 * database rejects).
 */
function optionRangeWhere(
  column: 'doctor' | 'clinic' | 'depcode',
  includeCancelled: boolean,
): string {
  const conditions = [
    'o.nextdate BETWEEN :start_date AND :end_date',
    `o.${column} IS NOT NULL`,
    `o.${column} <> ''`,
    ...liveConditions(includeCancelled),
  ];
  return `WHERE ${conditions.join('\n  AND ')}`;
}

/**
 * Build the range-scoped doctor options query.
 *
 * Driven from `oapp` with a LEFT JOIN (like clinics and departments) so a
 * `oapp.doctor` code with no `doctor` master row is still offered and shown
 * as its code; an `IN (doctor.code)` subquery would silently drop it.
 */
export function buildDoctorOptionsQuery(
  startDate: string,
  endDate: string,
  includeCancelled = false,
): AppointmentQuerySpec {
  const conditions = [
    'o.nextdate BETWEEN :start_date AND :end_date',
    "o.doctor IS NOT NULL",
    "o.doctor <> ''",
    ...liveConditions(includeCancelled),
  ];
  const sql = `SELECT x.code AS code, d.name AS name
FROM (
  SELECT DISTINCT o.doctor AS code
  FROM oapp o
  WHERE ${conditions.join('\n  AND ')}
) AS x
LEFT JOIN doctor d ON d.code = x.code
ORDER BY x.code ASC
LIMIT ${OPTION_LIMIT}`;
  return { sql, params: rangeParams(startDate, endDate) };
}

/** Build the range-scoped clinic options query. */
export function buildClinicOptionsQuery(
  startDate: string,
  endDate: string,
  includeCancelled = false,
): AppointmentQuerySpec {
  const sql = `SELECT DISTINCT o.clinic AS code, c.name AS name
FROM oapp o
LEFT JOIN clinic c ON c.clinic = o.clinic
${optionRangeWhere('clinic', includeCancelled)}
ORDER BY c.name ASC, o.clinic ASC
LIMIT ${OPTION_LIMIT}`;
  return { sql, params: rangeParams(startDate, endDate) };
}

/** Build the range-scoped จุดซัก/จุดบริการ (department) options query. */
export function buildDepartmentOptionsQuery(
  startDate: string,
  endDate: string,
  includeCancelled = false,
): AppointmentQuerySpec {
  const sql = `SELECT DISTINCT o.depcode AS code, k.department AS name
FROM oapp o
LEFT JOIN kskdepartment k ON k.depcode = o.depcode
${optionRangeWhere('depcode', includeCancelled)}
ORDER BY k.department ASC, o.depcode ASC
LIMIT ${OPTION_LIMIT}`;
  return { sql, params: rangeParams(startDate, endDate) };
}

/** Build the appointment status lookup query. */
export function buildStatusOptionsQuery(): AppointmentQuerySpec {
  return {
    sql: `SELECT oapp_status_id AS code, oapp_status_name AS name
FROM oapp_status
ORDER BY oapp_status_id ASC
LIMIT 50`,
    params: {},
  };
}

// ---------------------------------------------------------------------------
// Clinic calendar query builders
// ---------------------------------------------------------------------------

/** Build the clinic directory query (all clinics with display names). */
export function buildClinicDirectoryQuery(): AppointmentQuerySpec {
  return {
    sql: `SELECT clinic AS code, name
FROM clinic
ORDER BY name ASC, clinic ASC
LIMIT ${OPTION_LIMIT}`,
    params: {},
  };
}

/**
 * Build the daily booked-appointment count for a clinic (optionally one doctor).
 * Live-appointment rule applies, like every other count in the dashboard.
 */
export function buildClinicDailyCountsQuery(
  startDate: string,
  endDate: string,
  clinicCode: string,
  doctorCode = '',
): AppointmentQuerySpec {
  const validation = validateDateRange(startDate, endDate, MAX_DATE_SPAN_DAYS);
  if (!validation.valid) {
    throw new Error(validation.error ?? 'ช่วงวันที่ไม่ถูกต้อง');
  }
  const conditions = [
    'o.nextdate BETWEEN :start_date AND :end_date',
    'o.clinic = :clinic_code',
    LIVE_APPOINTMENT_SQL,
  ];
  const params: SqlParams = {
    start_date: { value: startDate, value_type: 'date' },
    end_date: { value: endDate, value_type: 'date' },
    clinic_code: { value: clinicCode, value_type: 'string' },
  };
  if (doctorCode) {
    conditions.push('o.doctor = :doctor_code');
    params.doctor_code = { value: doctorCode, value_type: 'string' };
  }
  const sql = `SELECT o.nextdate AS appt_date, COUNT(*) AS appointment_count
FROM oapp o
WHERE ${conditions.join('\n  AND ')}
GROUP BY o.nextdate
ORDER BY o.nextdate ASC
LIMIT ${MAX_DATE_SPAN_DAYS}`;
  return { sql, params };
}

/**
 * Build daily booked counts for one doctor over a date range, optionally
 * narrowed to a clinic or จุดซัก/จุดบริการ (depcode).
 */
export function buildDoctorDailyCountsQuery(
  startDate: string,
  endDate: string,
  doctorCode: string,
  clinicCode = '',
  depcode = '',
): AppointmentQuerySpec {
  const validation = validateDateRange(startDate, endDate, MAX_DATE_SPAN_DAYS);
  if (!validation.valid) {
    throw new Error(validation.error ?? 'ช่วงวันที่ไม่ถูกต้อง');
  }
  const conditions = [
    'o.nextdate BETWEEN :start_date AND :end_date',
    'o.doctor = :doctor_code',
    LIVE_APPOINTMENT_SQL,
  ];
  const params: SqlParams = {
    start_date: { value: startDate, value_type: 'date' },
    end_date: { value: endDate, value_type: 'date' },
    doctor_code: { value: doctorCode, value_type: 'string' },
  };
  if (clinicCode) {
    conditions.push('o.clinic = :clinic_code');
    params.clinic_code = { value: clinicCode, value_type: 'string' };
  }
  if (depcode) {
    conditions.push('o.depcode = :depcode');
    params.depcode = { value: depcode, value_type: 'string' };
  }
  const sql = `SELECT o.nextdate AS appt_date, COUNT(*) AS appointment_count
FROM oapp o
WHERE ${conditions.join('\n  AND ')}
GROUP BY o.nextdate
ORDER BY o.nextdate ASC
LIMIT ${MAX_DATE_SPAN_DAYS}`;
  return { sql, params };
}

/**
 * Build the จุดซัก/จุดบริการ (depcode) options query for one doctor in a range.
 * Dedupes on `oapp.depcode` only (the doctor name is never projected here).
 */
export function buildDoctorDepartmentOptionsQuery(
  startDate: string,
  endDate: string,
  doctorCode: string,
): AppointmentQuerySpec {
  const validation = validateDateRange(startDate, endDate, MAX_DATE_SPAN_DAYS);
  if (!validation.valid) {
    throw new Error(validation.error ?? 'ช่วงวันที่ไม่ถูกต้อง');
  }
  const sql = `SELECT x.code AS code, k.department AS name
FROM (
  SELECT DISTINCT o.depcode AS code
  FROM oapp o
  WHERE o.nextdate BETWEEN :start_date AND :end_date
  AND o.doctor = :doctor_code
  AND o.depcode IS NOT NULL
  AND o.depcode <> ''
  AND ${LIVE_APPOINTMENT_SQL}
) AS x
LEFT JOIN kskdepartment k ON k.depcode = x.code
ORDER BY x.code ASC
LIMIT ${OPTION_LIMIT}`;
  return {
    sql,
    params: {
      start_date: { value: startDate, value_type: 'date' },
      end_date: { value: endDate, value_type: 'date' },
      doctor_code: { value: doctorCode, value_type: 'string' },
    },
  };
}

/**
 * Build the per-day appointment limit for a clinic from HOSxP `oapp_limit`.
 * Limits are defined per clinic and date, not per doctor; duplicate rows for
 * the same day are summed.
 */
export function buildClinicDailyLimitsQuery(
  startDate: string,
  endDate: string,
  clinicCode: string,
): AppointmentQuerySpec {
  const validation = validateDateRange(startDate, endDate, MAX_DATE_SPAN_DAYS);
  if (!validation.valid) {
    throw new Error(validation.error ?? 'ช่วงวันที่ไม่ถูกต้อง');
  }
  const sql = `SELECT l.oapp_date AS appt_date, SUM(l.oapp_limit) AS appointment_limit
FROM oapp_limit l
WHERE l.oapp_date BETWEEN :start_date AND :end_date
  AND l.oapp_clinic = :clinic_code
GROUP BY l.oapp_date
ORDER BY l.oapp_date ASC
LIMIT ${MAX_DATE_SPAN_DAYS}`;
  return {
    sql,
    params: {
      start_date: { value: startDate, value_type: 'date' },
      end_date: { value: endDate, value_type: 'date' },
      clinic_code: { value: clinicCode, value_type: 'string' },
    },
  };
}

// ---------------------------------------------------------------------------
// Row transformers
// ---------------------------------------------------------------------------

/** Map a raw BMS response into lower-cased-key row objects. */
export function mapRows(response: SqlApiResponse | null | undefined): Record<string, unknown>[] {
  if (!response || !Array.isArray(response.data)) return [];
  const fieldNames = Array.isArray(response.field_name) ? response.field_name : null;
  return response.data.map((row) => {
    if (row === null || typeof row !== 'object') return {};
    const source = row as Record<string, unknown>;
    const mapped: Record<string, unknown> = {};
    if (fieldNames && fieldNames.length > 0) {
      fieldNames.forEach((name) => {
        const key = String(name).toLowerCase();
        mapped[key] = source[String(name)] ?? source[key];
      });
    }
    for (const [key, value] of Object.entries(source)) {
      const lowered = key.toLowerCase();
      if (!(lowered in mapped)) mapped[lowered] = value;
    }
    return mapped;
  });
}

export function toAppointmentRow(raw: Record<string, unknown>): AppointmentRow {
  const statusId = safeNumber(getField(raw, ['oapp_status_id', 'status_id']));
  const statusNameRaw = safeString(getField(raw, ['oapp_status_name', 'status_name']));
  const statusName = statusNameRaw.trim() || statusBadgeMeta(statusId).label;
  const doctorCode = safeString(getField(raw, ['doctor', 'doctor_code'])).trim();
  const doctorNameRaw = safeString(getField(raw, ['doctor_name']));
  const clinicCode = safeString(getField(raw, ['clinic', 'clinic_code'])).trim();
  const clinicNameRaw = safeString(getField(raw, ['clinic_name']));
  const depcode = safeString(getField(raw, ['depcode'])).trim();
  const departmentNameRaw = safeString(
    getField(raw, ['department_name', 'department']),
  );

  return {
    oappId: safeNumber(getField(raw, ['oapp_id'])),
    hn: safeString(getField(raw, ['hn'])).trim(),
    patientName: formatPatientName(
      safeString(getField(raw, ['pname'])),
      safeString(getField(raw, ['fname'])),
      safeString(getField(raw, ['lname'])),
    ),
    nextdate: normalizeIsoDate(getField(raw, ['nextdate'])),
    nexttime: normalizeTime(safeString(getField(raw, ['nexttime']))),
    clinicCode,
    clinicName: formatClinicDisplay(clinicNameRaw, clinicCode),
    depcode,
    departmentName: formatDepartmentDisplay(departmentNameRaw, depcode),
    doctorCode,
    doctorName: formatDoctorDisplay(doctorNameRaw, doctorCode),
    statusId,
    statusName,
  };
}

export function toDailyCount(raw: Record<string, unknown>): DailyCount {
  return {
    date: normalizeIsoDate(getField(raw, ['appt_date', 'nextdate', 'date'])),
    count: safeNumber(getField(raw, ['appointment_count', 'count'])),
  };
}

export function toDailyLimit(raw: Record<string, unknown>): DailyLimit {
  const rawLimit = getField(raw, ['appointment_limit', 'limit', 'oapp_limit']);
  const hasLimit = rawLimit !== null && rawLimit !== undefined && rawLimit !== '';
  const parsed = hasLimit ? safeNumber(rawLimit) : null;
  return {
    date: normalizeIsoDate(getField(raw, ['appt_date', 'oapp_date', 'nextdate', 'date'])),
    limit: parsed,
  };
}

export function toHourCount(raw: Record<string, unknown>): HourCount {
  return {
    hour: safeNumber(getField(raw, ['hour_slot', 'hour'])),
    count: safeNumber(getField(raw, ['appointment_count', 'count'])),
  };
}

export function toStatusCount(raw: Record<string, unknown>): StatusCount {
  const statusId = safeNumber(getField(raw, ['status_id', 'oapp_status_id']));
  const statusNameRaw = safeString(getField(raw, ['status_name', 'oapp_status_name']));
  return {
    statusId,
    statusName: statusNameRaw.trim() || statusBadgeMeta(statusId).label,
    count: safeNumber(getField(raw, ['appointment_count', 'count'])),
  };
}

export function mapDoctorOption(raw: Record<string, unknown>): DoctorOption {
  const code = safeString(getField(raw, ['code', 'doctor', 'doctor_code'])).trim();
  const name = safeString(getField(raw, ['name', 'doctor_name', 'doctor']));
  return { code, name: formatDoctorDisplay(name, code) };
}

export function mapClinicOption(raw: Record<string, unknown>): ClinicOption {
  const code = safeString(getField(raw, ['code', 'clinic', 'clinic_code'])).trim();
  const name = safeString(getField(raw, ['name', 'clinic_name']));
  return { code, name: formatClinicDisplay(name, code) };
}

export function mapDepartmentOption(raw: Record<string, unknown>): DepartmentOption {
  const code = safeString(getField(raw, ['code', 'depcode'])).trim();
  const name = safeString(getField(raw, ['name', 'department']));
  return { code, name: formatDepartmentDisplay(name, code) };
}

export function mapStatusOption(raw: Record<string, unknown>): StatusOption {
  const code = safeString(getField(raw, ['code', 'oapp_status_id', 'status_id'])).trim();
  const nameRaw = safeString(getField(raw, ['name', 'oapp_status_name', 'status_name']));
  const numericCode = Number(code);
  return {
    code,
    name: nameRaw.trim() || statusBadgeMeta(Number.isFinite(numericCode) ? numericCode : -1).label,
  };
}

// ---------------------------------------------------------------------------
// Execution wrappers
// ---------------------------------------------------------------------------

async function runReadOnlyQuery(
  spec: AppointmentQuerySpec,
  config: ConnectionConfig,
  marketplaceToken?: string,
): Promise<Record<string, unknown>[]> {
  assertReadOnlySql(spec.sql);
  const response = await executeSqlViaApi(spec.sql, config, spec.params, marketplaceToken);
  return mapRows(response);
}

export async function fetchAppointments(
  config: ConnectionConfig,
  marketplaceToken: string | undefined,
  filters: AppointmentFilters,
  pageOptions: AppointmentPageOptions,
): Promise<AppointmentRow[]> {
  const spec = buildAppointmentListQuery(filters, pageOptions);
  const rows = await runReadOnlyQuery(spec, config, marketplaceToken);
  return rows.map(toAppointmentRow);
}

export async function fetchTotalCount(
  config: ConnectionConfig,
  marketplaceToken: string | undefined,
  filters: AppointmentFilters,
): Promise<number> {
  const spec = buildCountQuery(filters);
  const rows = await runReadOnlyQuery(spec, config, marketplaceToken);
  return safeNumber(rows[0]?.total_count ?? rows[0]?.count);
}

export async function fetchDailyCounts(
  config: ConnectionConfig,
  marketplaceToken: string | undefined,
  filters: AppointmentFilters,
): Promise<DailyCount[]> {
  const spec = buildDailyCountQuery(filters);
  const rows = await runReadOnlyQuery(spec, config, marketplaceToken);
  return rows.map(toDailyCount).filter((item) => item.date.length > 0);
}

export async function fetchHourDistribution(
  config: ConnectionConfig,
  marketplaceToken: string | undefined,
  filters: AppointmentFilters,
): Promise<HourCount[]> {
  const spec = buildHourDistributionQuery(filters);
  const rows = await runReadOnlyQuery(spec, config, marketplaceToken);
  return rows.map(toHourCount);
}

export async function fetchStatusBreakdown(
  config: ConnectionConfig,
  marketplaceToken: string | undefined,
  filters: AppointmentFilters,
): Promise<StatusCount[]> {
  const spec = buildStatusBreakdownQuery(filters);
  const rows = await runReadOnlyQuery(spec, config, marketplaceToken);
  return rows.map(toStatusCount);
}

/** Sort option rows by display name, then code, matching the previous SQL order. */
function compareOptionsByName(a: AppointmentOption, b: AppointmentOption): number {
  return a.name.localeCompare(b.name) || a.code.localeCompare(b.code);
}

/** Fetch only the range-scoped doctor options (display-name sorted). */
export async function fetchDoctorOptions(
  config: ConnectionConfig,
  marketplaceToken: string | undefined,
  startDate: string,
  endDate: string,
  includeCancelled = false,
): Promise<DoctorOption[]> {
  const rows = await runReadOnlyQuery(
    buildDoctorOptionsQuery(startDate, endDate, includeCancelled),
    config,
    marketplaceToken,
  );
  return rows.map(mapDoctorOption).sort(compareOptionsByName);
}

/** Fetch a doctor's daily booked counts for a range (optionally clinic/depcode). */
export async function fetchDoctorDailyCounts(
  config: ConnectionConfig,
  marketplaceToken: string | undefined,
  startDate: string,
  endDate: string,
  doctorCode: string,
  clinicCode = '',
  depcode = '',
): Promise<DailyCount[]> {
  const rows = await runReadOnlyQuery(
    buildDoctorDailyCountsQuery(startDate, endDate, doctorCode, clinicCode, depcode),
    config,
    marketplaceToken,
  );
  return rows.map(toDailyCount).filter((item) => item.date.length > 0);
}

/** Fetch the depcode options for one doctor in a range. */
export async function fetchDoctorDepartmentOptions(
  config: ConnectionConfig,
  marketplaceToken: string | undefined,
  startDate: string,
  endDate: string,
  doctorCode: string,
): Promise<DepartmentOption[]> {
  const rows = await runReadOnlyQuery(
    buildDoctorDepartmentOptionsQuery(startDate, endDate, doctorCode),
    config,
    marketplaceToken,
  );
  return rows.map(mapDepartmentOption);
}

/** Fetch the clinic directory (code + display name). */
export async function fetchClinicDirectory(
  config: ConnectionConfig,
  marketplaceToken: string | undefined,
): Promise<ClinicOption[]> {
  const rows = await runReadOnlyQuery(
    buildClinicDirectoryQuery(),
    config,
    marketplaceToken,
  );
  return rows.map(mapClinicOption);
}

/** Fetch daily booked counts and the clinic's daily limits in parallel. */
export async function fetchClinicDailyLoad(
  config: ConnectionConfig,
  marketplaceToken: string | undefined,
  startDate: string,
  endDate: string,
  clinicCode: string,
  doctorCode = '',
): Promise<ClinicDailyLoad> {
  const [countRows, limitRows] = await Promise.all([
    runReadOnlyQuery(
      buildClinicDailyCountsQuery(startDate, endDate, clinicCode, doctorCode),
      config,
      marketplaceToken,
    ),
    runReadOnlyQuery(
      buildClinicDailyLimitsQuery(startDate, endDate, clinicCode),
      config,
      marketplaceToken,
    ),
  ]);
  return {
    counts: countRows.map(toDailyCount).filter((item) => item.date.length > 0),
    limits: limitRows
      .map(toDailyLimit)
      .filter((item) => item.date.length > 0),
  };
}

export async function fetchFilterOptions(
  config: ConnectionConfig,
  marketplaceToken: string | undefined,
  startDate: string,
  endDate: string,
  includeCancelled = false,
): Promise<AppointmentOptions> {
  const [doctorRows, clinicRows, departmentRows, statusRows] = await Promise.all([
    runReadOnlyQuery(
      buildDoctorOptionsQuery(startDate, endDate, includeCancelled),
      config,
      marketplaceToken,
    ),
    runReadOnlyQuery(
      buildClinicOptionsQuery(startDate, endDate, includeCancelled),
      config,
      marketplaceToken,
    ),
    runReadOnlyQuery(
      buildDepartmentOptionsQuery(startDate, endDate, includeCancelled),
      config,
      marketplaceToken,
    ),
    runReadOnlyQuery(buildStatusOptionsQuery(), config, marketplaceToken),
  ]);
  return {
    // Sorting the doctor option list in SQL by d.name is rejected by the
    // server (SENSITIVE_BLOCKED), so the query orders by o.doctor and the
    // list is sorted by display name here.
    doctors: doctorRows.map(mapDoctorOption).sort(compareOptionsByName),
    clinics: clinicRows.map(mapClinicOption),
    departments: departmentRows.map(mapDepartmentOption),
    statuses: statusRows.map(mapStatusOption),
  };
}

/**
 * Fetch every filtered appointment for export using bounded read-only paging.
 *
 * `maxRows` is a hard cap and `truncated` is true only when at least one more
 * row exists beyond it. When the cap is an exact multiple of the page size
 * (the production case: 10,000 in pages of 100) the last page fills the cap
 * without revealing whether more rows follow, so one single-row probe is
 * issued at offset `cap` to find out. Paging is stable because the list query
 * is ordered by the unique `o.oapp_id` last.
 */
export async function fetchAllAppointmentsForExport(
  config: ConnectionConfig,
  marketplaceToken: string | undefined,
  filters: AppointmentFilters,
  maxRows: number = MAX_EXPORT_ROWS,
): Promise<ExportResult> {
  const cap = normalizeMaxRows(maxRows);
  const rows: AppointmentRow[] = [];
  const pageSize = Math.min(EXPORT_PAGE_SIZE, MAX_PAGE_SIZE);
  let page = 1;
  let truncated = false;

  while (rows.length < cap) {
    const pageRows = await fetchAppointments(config, marketplaceToken, filters, {
      page,
      pageSize,
    });
    if (pageRows.length === 0) break;

    for (const row of pageRows) {
      if (rows.length >= cap) {
        // An extra row was actually seen beyond the cap.
        truncated = true;
        break;
      }
      rows.push(row);
    }
    if (truncated) break;
    if (pageRows.length < pageSize) break;
    page += 1;
  }

  if (!truncated && rows.length >= cap) {
    // With pageSize 1, page N is the single row at offset N - 1: ask for the
    // row immediately past the cap.
    const probe = await fetchAppointments(config, marketplaceToken, filters, {
      page: cap + 1,
      pageSize: 1,
    });
    truncated = probe.length > 0;
  }

  return { rows, truncated };
}

function normalizeMaxRows(maxRows: number): number {
  if (!Number.isFinite(maxRows) || maxRows < 0) return MAX_EXPORT_ROWS;
  return Math.floor(maxRows);
}

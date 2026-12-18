// =============================================================================
// Appointment Commander - Pure presentation & aggregation helpers
// =============================================================================

import type {
  AppointmentRow,
  AppointmentSort,
  AppointmentSummary,
  DailyCount,
  HourCount,
  StatusCount,
  TimeSlotCount,
} from '@/services/appointmentService';

export const BE_YEAR_OFFSET = 543;
export const MAX_DATE_RANGE_DAYS = 366;

const THAI_SHORT_MONTHS = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
] as const;

const THAI_FULL_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
] as const;

const THAI_SHORT_WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'] as const;
const THAI_FULL_WEEKDAYS = [
  'วันอาทิตย์', 'วันจันทร์', 'วันอังคาร', 'วันพุธ',
  'วันพฤหัสบดี', 'วันศุกร์', 'วันเสาร์',
] as const;

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

/** Parse a `YYYY-MM-DD` (or ISO datetime prefix) string into numeric parts. */
export function parseIsoDateParts(iso: string | null | undefined): DateParts | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso).trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isFinite(year) || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  return { year, month, day };
}

function weekdayIndex(parts: DateParts): number {
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
}

/** Format an ISO date into Thai Buddhist Era date (e.g. `17 ธ.ค. 2569`). */
export function formatThaiDate(
  iso: string | null | undefined,
  style: 'short' | 'long' = 'short',
): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return '—';
  const months = style === 'long' ? THAI_FULL_MONTHS : THAI_SHORT_MONTHS;
  return `${parts.day} ${months[parts.month - 1]} ${parts.year + BE_YEAR_OFFSET}`;
}

/** Format an ISO date + optional time into a Thai date-time string. */
export function formatThaiDateTime(
  iso: string | null | undefined,
  time: string | null | undefined,
): string {
  return `${formatThaiDate(iso, 'short')} ${formatTime(time)}`;
}

/** Short weekday + Thai short date, used for chart axes (e.g. `พฤ. 17 ธ.ค.`). */
export function formatThaiDayLabel(iso: string | null | undefined): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return '—';
  const weekday = THAI_SHORT_WEEKDAYS[weekdayIndex(parts)];
  const months = THAI_SHORT_MONTHS;
  return `${weekday} ${parts.day} ${months[parts.month - 1]}`;
}

/** Full Thai weekday + long date, used for tooltips and cards. */
export function formatThaiDayFull(iso: string | null | undefined): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return '—';
  const weekday = THAI_FULL_WEEKDAYS[weekdayIndex(parts)];
  const months = THAI_FULL_MONTHS;
  return `${weekday}ที่ ${parts.day} ${months[parts.month - 1]} ${parts.year + BE_YEAR_OFFSET}`;
}

/** Add thousands separators using ASCII digits (deterministic across locales). */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);
}

/** Format a part-of-total ratio as a one-decimal percentage string. */
export function formatPercent(part: number, total: number): string {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) {
    return '0.0%';
  }
  return `${((part / total) * 100).toFixed(1)}%`;
}

/** Normalize `HH:mm:ss` / `HH:mm` / timestamp time into `HH:mm`, or null. */
export function normalizeTime(time: string | null | undefined): string | null {
  if (time === null || time === undefined) return null;
  const raw = String(time).trim();
  if (!raw) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(raw);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Display a time value or an em dash when missing. */
export function formatTime(time: string | null | undefined): string {
  return normalizeTime(time) ?? '—';
}

/** Local 24-hour clock time (`HH:mm น.`) for an epoch-ms timestamp. */
export function formatClockTime(timestamp: number): string {
  if (!Number.isFinite(timestamp)) return '—';
  const date = new Date(timestamp);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes} น.`;
}

/** True when a name is blank or masked by the BMS privacy layer. */
export function isMaskedName(name: string | null | undefined): boolean {
  if (name === null || name === undefined) return true;
  const trimmed = String(name).trim();
  if (!trimmed) return true;
  return /\[?masked\]?/i.test(trimmed);
}

/** Doctor display name with masked/empty fallback to the doctor code. */
export function formatDoctorDisplay(
  name: string | null | undefined,
  code: string | null | undefined,
): string {
  if (!isMaskedName(name)) return String(name).trim();
  const trimmedCode = (code ?? '').trim();
  return trimmedCode || '—';
}

/** Patient name from pname/fname/lname with trimmed join and fallback. */
export function formatPatientName(
  pname: string | null | undefined,
  fname: string | null | undefined,
  lname: string | null | undefined,
): string {
  const joined = [pname, fname, lname]
    .map((part) => (part ?? '').trim())
    .filter((part) => part.length > 0)
    .join(' ');
  return joined || '—';
}

/** Clinic display name with fallback to clinic code. */
export function formatClinicDisplay(
  name: string | null | undefined,
  code: string | null | undefined,
): string {
  return formatDoctorDisplay(name, code);
}

/** Department (จุดซัก/จุดบริการ) display name with fallback to code. */
export function formatDepartmentDisplay(
  name: string | null | undefined,
  code: string | null | undefined,
): string {
  return formatDoctorDisplay(name, code);
}

export type StatusTone = 'success' | 'danger' | 'warning' | 'neutral';

/**
 * HOSxP appointment status convention (HOSxPAppointmentRulesUnit.pas):
 * 1 = รอให้ถึงวันนัด (waiting), 2 = มารับบริการแล้ว (came),
 * 3 = ไม่มาตามนัด (missed). Statuses at or above this value are cancel
 * types, which HOSxP excludes from live appointment counts.
 */
export const FIRST_CANCELLED_STATUS_ID = 4;

/** True for HOSxP cancel-type appointment statuses (`oapp_status_id >= 4`). */
export function isCancelledStatus(statusId: number): boolean {
  return Number.isFinite(statusId) && statusId >= FIRST_CANCELLED_STATUS_ID;
}

export interface StatusBadgeMeta {
  label: string;
  tone: StatusTone;
  className: string;
}

const STATUS_TONE_CLASSES: Record<StatusTone, string> = {
  success: 'border-emerald-200 bg-emerald-100 text-emerald-800',
  danger: 'border-red-200 bg-red-100 text-red-800',
  warning: 'border-amber-200 bg-amber-100 text-amber-800',
  neutral: 'border-slate-200 bg-slate-100 text-slate-700',
};

const DEFAULT_STATUS_NAMES: Record<number, string> = {
  1: 'รอให้ถึงวันนัด',
  2: 'มารับบริการแล้ว',
  3: 'ไม่มาตามนัด',
  4: 'ยกเลิก',
};

const STATUS_TONES: Record<number, StatusTone> = {
  1: 'warning',
  2: 'success',
  3: 'danger',
  4: 'neutral',
};

/** Label for rows whose `oapp_status_id` is NULL or 0 (no status recorded). */
export const UNSPECIFIED_STATUS_LABEL = 'ไม่ระบุสถานะ';

/**
 * Map an appointment status to label, tone, and Tailwind badge classes.
 *
 * A NULL/0 status reaches the UI as `0`. HOSxP counts it as a live
 * appointment (OAPP_ACTIVE_SQL), so it is labelled "unspecified" and given the
 * same waiting tone rather than a bogus "status 0" or the cancelled tone.
 */
export function statusBadgeMeta(
  statusId: number,
  statusName?: string | null,
): StatusBadgeMeta {
  const isUnspecified = !Number.isFinite(statusId) || statusId <= 0;
  const tone: StatusTone = isUnspecified
    ? 'warning'
    : (STATUS_TONES[statusId] ?? 'neutral');
  const rawName = (statusName ?? '').trim();
  const label =
    rawName ||
    DEFAULT_STATUS_NAMES[statusId] ||
    (isUnspecified ? UNSPECIFIED_STATUS_LABEL : `สถานะ ${statusId}`);
  return { label, tone, className: STATUS_TONE_CLASSES[tone] };
}

export interface DateRangeValidation {
  valid: boolean;
  error: string | null;
}

/** Validate the selected date range (missing, malformed, inverted, too long). */
export function validateDateRange(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  maxDays: number = MAX_DATE_RANGE_DAYS,
): DateRangeValidation {
  if (!startDate || !endDate) {
    return { valid: false, error: 'กรุณาเลือกวันที่เริ่มต้นและวันที่สิ้นสุด' };
  }
  const start = parseIsoDateParts(startDate);
  const end = parseIsoDateParts(endDate);
  if (!start || !end) {
    return { valid: false, error: 'รูปแบบวันที่ไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)' };
  }
  const startUtc = Date.UTC(start.year, start.month - 1, start.day);
  const endUtc = Date.UTC(end.year, end.month - 1, end.day);
  if (startUtc > endUtc) {
    return {
      valid: false,
      error: 'วันที่เริ่มต้นต้องอยู่ก่อนหรือเท่ากับวันที่สิ้นสุด',
    };
  }
  const inclusiveDays = Math.floor((endUtc - startUtc) / 86_400_000) + 1;
  if (inclusiveDays > maxDays) {
    return {
      valid: false,
      error: `ช่วงวันที่ต้องไม่เกิน ${maxDays} วัน กรุณาลดช่วงวันที่ที่เลือก`,
    };
  }
  return { valid: true, error: null };
}

/** Build a local `YYYY-MM-DD` string without timezone drift. */
export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Default range: today through today + 30 days (inclusive). */
export function defaultDateRange(now: Date = new Date()): {
  startDate: string;
  endDate: string;
} {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30);
  return { startDate: toIsoDate(start), endDate: toIsoDate(end) };
}

export const TIME_SLOT_DEFINITIONS = [
  { slot: 'morning', label: 'เช้า (08:00–11:59)', from: 8, to: 11 },
  { slot: 'midday', label: 'กลางวัน (12:00–15:59)', from: 12, to: 15 },
  { slot: 'afternoon', label: 'บ่าย (16:00–19:59)', from: 16, to: 19 },
] as const;

/** The time slot label for an hour of day (0-23). */
export function hourToSlot(hour: number): { slot: string; label: string } {
  for (const def of TIME_SLOT_DEFINITIONS) {
    if (hour >= def.from && hour <= def.to) {
      return { slot: def.slot, label: def.label };
    }
  }
  return { slot: 'other', label: 'อื่น ๆ (นอกเวลา)' };
}

/** Group hourly counts into the derived ช่วงเวลา buckets; preserves totals. */
export function deriveTimeSlots(hourCounts: HourCount[]): TimeSlotCount[] {
  const totals = new Map<string, { label: string; count: number }>();
  for (const def of TIME_SLOT_DEFINITIONS) {
    totals.set(def.slot, { label: def.label, count: 0 });
  }
  totals.set('other', { label: 'อื่น ๆ (นอกเวลา)', count: 0 });

  for (const item of hourCounts) {
    const bucket = hourToSlot(item.hour);
    const entry = totals.get(bucket.slot);
    if (entry) entry.count += item.count;
  }

  return [
    { slot: 'morning', ...totals.get('morning')! },
    { slot: 'midday', ...totals.get('midday')! },
    { slot: 'afternoon', ...totals.get('afternoon')! },
    { slot: 'other', ...totals.get('other')! },
  ].map((entry) => ({ slot: entry.slot, label: entry.label, count: entry.count }));
}

/** Produce a continuous day series for the range (zero-filled, capped 366). */
export function fillMissingDays(
  startDate: string,
  endDate: string,
  dailyCounts: DailyCount[],
): DailyCount[] {
  const start = parseIsoDateParts(startDate);
  const end = parseIsoDateParts(endDate);
  if (!start || !end) return [];
  const startUtc = Date.UTC(start.year, start.month - 1, start.day);
  const endUtc = Date.UTC(end.year, end.month - 1, end.day);
  if (startUtc > endUtc) return [];

  const countByDate = new Map<string, number>();
  for (const item of dailyCounts) {
    if (item.date) countByDate.set(item.date, item.count);
  }

  const result: DailyCount[] = [];
  for (let cursor = startUtc; cursor <= endUtc && result.length < MAX_DATE_RANGE_DAYS; cursor += 86_400_000) {
    const iso = new Date(cursor).toISOString().slice(0, 10);
    result.push({ date: iso, count: countByDate.get(iso) ?? 0 });
  }
  return result;
}

/** Average of a daily series, rounded to one decimal place. */
export function calculateAverage(dailyCounts: DailyCount[]): number {
  if (dailyCounts.length === 0) return 0;
  const sum = dailyCounts.reduce((acc, item) => acc + item.count, 0);
  return Math.round((sum / dailyCounts.length) * 10) / 10;
}

/** Derive KPI summary values from total and daily counts. */
export function computeSummary(
  startDate: string,
  endDate: string,
  total: number,
  dailyCounts: DailyCount[],
): AppointmentSummary {
  const filled = fillMissingDays(startDate, endDate, dailyCounts);
  const daysInRange = filled.length;
  const safeTotal = Number.isFinite(total) ? total : 0;
  const avgPerDay = daysInRange > 0 ? Math.round((safeTotal / daysInRange) * 10) / 10 : 0;

  const withAppointments = filled.filter((item) => item.count > 0);
  let peakDay: DailyCount | null = null;
  let quietDay: DailyCount | null = null;
  for (const item of withAppointments) {
    if (peakDay === null || item.count > peakDay.count) peakDay = item;
    if (quietDay === null || item.count < quietDay.count) quietDay = item;
  }

  return {
    total: safeTotal,
    daysInRange,
    avgPerDay,
    peakDay: peakDay ? { ...peakDay } : null,
    quietDay: quietDay ? { ...quietDay } : null,
    hasData: safeTotal > 0 || withAppointments.length > 0,
  };
}

function compareStrings(a: string, b: string): number {
  return a.localeCompare(b, 'th');
}

/** Return a new sorted array; NULL times always sort last. */
export function sortAppointmentRows(
  rows: AppointmentRow[],
  sort: AppointmentSort | null,
): AppointmentRow[] {
  const copy = [...rows];
  if (!sort) {
    return copy.sort((a, b) => {
      const dateCmp = compareStrings(a.nextdate, b.nextdate);
      if (dateCmp !== 0) return dateCmp;
      const timeCmp = compareTime(a.nexttime, b.nexttime, 'asc');
      if (timeCmp !== 0) return timeCmp;
      return a.oappId - b.oappId;
    });
  }

  const { key, direction } = sort;
  const factor = direction === 'desc' ? -1 : 1;

  copy.sort((a, b) => {
    let cmp = 0;
    if (key === 'nexttime') {
      cmp = compareTime(a.nexttime, b.nexttime, direction);
    } else if (key === 'nextdate') {
      cmp = compareStrings(a.nextdate, b.nextdate) * factor;
    } else if (key === 'hn') {
      cmp = compareStrings(a.hn, b.hn) * factor;
    } else if (key === 'clinicName') {
      cmp = compareStrings(a.clinicName, b.clinicName) * factor;
    } else if (key === 'doctorName') {
      cmp = compareStrings(a.doctorName, b.doctorName) * factor;
    } else if (key === 'statusName') {
      cmp = compareStrings(a.statusName, b.statusName) * factor;
    }
    if (cmp !== 0) return cmp;
    return a.oappId - b.oappId;
  });

  return copy;
}

function compareTime(
  a: string | null,
  b: string | null,
  direction: 'asc' | 'desc',
): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const cmp = a.localeCompare(b);
  return direction === 'desc' ? -cmp : cmp;
}

/** Build a sanitized export file name containing the date range. */
export function buildExportFileName(
  startDate: string,
  endDate: string,
): string {
  const sanitize = (value: string): string =>
    (value || '').replace(/[^0-9A-Za-z_-]/g, '');
  const safeStart = sanitize(startDate);
  const safeEnd = sanitize(endDate);
  if (safeStart && safeEnd) {
    return `appointments_${safeStart}_${safeEnd}.xls`;
  }
  return 'appointments.xls';
}

/** Translate raw API/SQL errors into actionable Thai messages. */
export function mapErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (/SENSITIVE_BLOCKED/i.test(message)) {
    return 'ไม่สามารถค้นหาด้วยชื่อผู้ป่วยหรือชื่อแพทย์ได้ ระบบความปลอดภัยไม่อนุญาต กรุณาค้นหาด้วย HN หรือรหัสแพทย์/คลินิกแทน';
  }
  if (/429|ร้องขอบ่อยเกินไป|rate limit/i.test(message)) {
    return 'มีการเรียกข้อมูลบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง';
  }
  if (/timed out|timeout/i.test(message)) {
    return 'การโหลดข้อมูลใช้เวลานานเกินไป กรุณาลองใหม่อีกครั้ง หรือลดช่วงวันที่ที่เลือก';
  }
  if (/unauthorized|session expired|เซสชันหมดอายุ/i.test(message)) {
    return 'เซสชันหมดอายุ กรุณาเชื่อมต่อเซสชันใหม่อีกครั้ง';
  }
  if (/Failed to fetch|Unable to connect|network|NetworkError/i.test(message)) {
    return 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบการเชื่อมต่อแล้วลองใหม่อีกครั้ง';
  }
  return `ไม่สามารถโหลดข้อมูลนัดหมายได้ กรุณาลองใหม่อีกครั้ง${message ? ` (${message})` : ''}`;
}

/** Compute the total of a status breakdown list (for consistency checks). */
export function sumStatusCounts(statusCounts: StatusCount[]): number {
  return statusCounts.reduce((acc, item) => acc + item.count, 0);
}

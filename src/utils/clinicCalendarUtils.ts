// =============================================================================
// Clinic Calendar - Pure helpers for a clinic's monthly appointment load
// =============================================================================

import type { DailyCount, DailyLimit } from '@/services/appointmentService';
import { parseIsoDateParts, toIsoDate } from '@/utils/appointmentUtils';

export type LoadStatus = 'over' | 'full' | 'under' | 'no-limit' | 'none';

export interface CalendarDay {
  /** `YYYY-MM-DD` */
  date: string;
  day: number;
  /** False for padding days before/after the month. */
  inMonth: boolean;
  booked: number;
  /** Daily limit from HOSxP `oapp_limit`, or null when no limit is defined. */
  limit: number | null;
  /** `limit - booked` when a limit exists: positive = remaining, negative = over. */
  remaining: number | null;
  status: LoadStatus;
}

export interface ClinicLoadAnalysis {
  totalBooked: number;
  totalLimit: number;
  daysWithData: number;
  daysOver: number;
  daysFull: number;
  daysUnder: number;
  daysNoLimit: number;
  busiestDay: { date: string; booked: number; limit: number | null } | null;
  peakLimitDay: { date: string; booked: number; limit: number } | null;
}

const FIRST_MONTH_DAY = 1;

/** First and last ISO date of the month containing `isoDate`. */
export function monthRange(isoDate: string): { startDate: string; endDate: string } {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) {
    const today = new Date();
    return monthRange(toIsoDate(today));
  }
  const start = new Date(Date.UTC(parts.year, parts.month - 1, 1));
  const end = new Date(Date.UTC(parts.year, parts.month, 0));
  return { startDate: toIsoDate(start), endDate: toIsoDate(end) };
}

/** Shift a month (`YYYY-MM` or ISO date) by `deltaMonths`. */
export function shiftMonth(isoDate: string, deltaMonths: number): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return isoDate;
  const date = new Date(Date.UTC(parts.year, parts.month - 1 + deltaMonths, FIRST_MONTH_DAY));
  return toIsoDate(date);
}

/** Thai month-year label (Buddhist Era), e.g. `ธันวาคม 2569`. */
export function formatThaiMonthYear(isoDate: string): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return '—';
  const months = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
  ];
  return `${months[parts.month - 1]} ${parts.year + 543}`;
}

/** Classify a day's load against its limit. */
export function classifyLoad(booked: number, limit: number | null): LoadStatus {
  if (limit === null) return booked > 0 ? 'no-limit' : 'none';
  if (booked === 0 && limit === 0) return 'none';
  if (booked > limit) return 'over';
  if (booked === limit) return 'full';
  return 'under';
}

/** Build a Monday-first calendar grid (6 weeks = 42 cells) for a month. */
export function buildCalendarMonth(
  monthIso: string,
  counts: DailyCount[],
  limits: DailyLimit[],
): CalendarDay[] {
  const { startDate, endDate } = monthRange(monthIso);
  const startParts = parseIsoDateParts(startDate);
  const endParts = parseIsoDateParts(endDate);
  if (!startParts || !endParts) return [];

  const countMap = new Map(counts.map((item) => [item.date, item.count]));
  const limitMap = new Map(limits.map((item) => [item.date, item.limit]));

  // Monday-first offset: getUTCDay() has Sunday = 0.
  const firstDay = new Date(Date.UTC(startParts.year, startParts.month - 1, 1));
  const mondayOffset = (firstDay.getUTCDay() + 6) % 7;
  const gridStart = new Date(
    Date.UTC(startParts.year, startParts.month - 1, 1 - mondayOffset),
  );

  const daysInMonth = endParts.day;
  const cells: CalendarDay[] = [];
  for (let index = 0; index < 42; index += 1) {
    const date = new Date(gridStart);
    date.setUTCDate(gridStart.getUTCDate() + index);
    const iso = toIsoDate(date);
    const inMonth = index >= mondayOffset && index < mondayOffset + daysInMonth;
    const booked = countMap.get(iso) ?? 0;
    const rawLimit = limitMap.get(iso);
    const limit = rawLimit === undefined ? null : rawLimit;
    cells.push({
      date: iso,
      day: date.getUTCDate(),
      inMonth,
      booked,
      limit,
      remaining: limit === null ? null : limit - booked,
      status: inMonth ? classifyLoad(booked, limit) : 'none',
    });
  }
  return cells;
}

/** Summarize a month's load for planning (busiest day, over-limit days, etc.). */
export function analyzeMonthLoad(days: CalendarDay[]): ClinicLoadAnalysis {
  const inMonth = days.filter((day) => day.inMonth);
  const withLoad = inMonth.filter((day) => day.booked > 0 || (day.limit ?? 0) > 0);

  let busiestDay: ClinicLoadAnalysis['busiestDay'] = null;
  let peakLimitDay: ClinicLoadAnalysis['peakLimitDay'] = null;
  let totalBooked = 0;
  let totalLimit = 0;
  let daysOver = 0;
  let daysFull = 0;
  let daysUnder = 0;
  let daysNoLimit = 0;

  for (const day of inMonth) {
    totalBooked += day.booked;
    if (day.limit !== null) {
      totalLimit += day.limit;
      if (day.status === 'over') daysOver += 1;
      else if (day.status === 'full') daysFull += 1;
      else if (day.status === 'under') daysUnder += 1;
    } else if (day.booked > 0) {
      daysNoLimit += 1;
    }
    if (
      day.booked > 0 &&
      (!busiestDay || day.booked > busiestDay.booked)
    ) {
      busiestDay = { date: day.date, booked: day.booked, limit: day.limit };
    }
    if (
      day.limit !== null &&
      day.booked > 0 &&
      (!peakLimitDay || day.limit > peakLimitDay.limit)
    ) {
      peakLimitDay = { date: day.date, booked: day.booked, limit: day.limit };
    }
  }

  return {
    totalBooked,
    totalLimit,
    daysWithData: withLoad.length,
    daysOver,
    daysFull,
    daysUnder,
    daysNoLimit,
    busiestDay,
    peakLimitDay,
  };
}

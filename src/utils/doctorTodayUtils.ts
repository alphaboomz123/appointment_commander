// =============================================================================
// Doctor Today View - Pure grouping helpers for a doctor's daily schedule
// =============================================================================

import type { AppointmentOption, AppointmentRow } from '@/services/appointmentService';
import { formatClinicDisplay, formatDepartmentDisplay, normalizeTime } from '@/utils/appointmentUtils';

export interface DoctorDayAnalysis {
  total: number;
  timedTotal: number;
  untimedTotal: number;
  peakWindow: { label: string; count: number } | null;
  peakHour: number | null;
  avgPerWindow: number;
  duplicateHnCount: number;
  clinicMix: Array<{ label: string; count: number }>;
  departmentMix: Array<{ label: string; count: number }>;
  advice: string[];
}

export interface HourSlotGroup {
  /** Hour of day (0-23), or null for appointments with no recorded time. */
  hour: number | null;
  /** Thai time-window label, e.g. `09:00 – 10:00 น.`. */
  label: string;
  rows: AppointmentRow[];
}

/** Format an hour of day as a one-hour window label (`09:00 – 10:00 น.`). */
export function formatHourWindow(hour: number): string {
  const start = String(hour).padStart(2, '0');
  const end = String(hour + 1).padStart(2, '0');
  return `${start}:00 – ${end}:00 น.`;
}

/** Hour of an appointment's `nexttime` (`HH:mm`), or null when missing. */
/** One-hour time windows (08:00–09:00 … 17:00–18:00) for a 24-hour chart. */
export function buildHourWindows(
  groups: HourSlotGroup[],
): Array<{ hour: number; label: string; count: number }> {
  const byHour = new Map<number, number>();
  for (const group of groups) {
    if (group.hour === null) continue;
    byHour.set(group.hour, group.rows.length);
  }
  const hours = [...byHour.keys()].sort((a, b) => a - b);
  if (hours.length === 0) return [];
  const start = Math.min(8, hours[0]);
  const end = Math.max(17, hours[hours.length - 1]);
  const windows: Array<{ hour: number; label: string; count: number }> = [];
  for (let hour = start; hour <= end; hour += 1) {
    windows.push({
      hour,
      label: formatHourWindow(hour),
      count: byHour.get(hour) ?? 0,
    });
  }
  return windows;
}

export function appointmentHour(row: AppointmentRow): number | null {
  const normalized = normalizeTime(row.nexttime);
  if (!normalized) return null;
  const hour = Number(normalized.slice(0, 2));
  return Number.isFinite(hour) && hour >= 0 && hour <= 23 ? hour : null;
}

function compareRows(a: AppointmentRow, b: AppointmentRow): number {
  const timeA = normalizeTime(a.nexttime) ?? '99:99';
  const timeB = normalizeTime(b.nexttime) ?? '99:99';
  if (timeA !== timeB) return timeA < timeB ? -1 : 1;
  return a.oappId - b.oappId;
}

/**
 * Group a doctor's appointments into one-hour windows, sorted by hour then
 * time. Appointments with no recorded time are collected in a trailing group
 * with `hour: null`.
 */
export function groupAppointmentsByHourSlot(rows: AppointmentRow[]): HourSlotGroup[] {
  const timed = new Map<number, AppointmentRow[]>();
  const untimed: AppointmentRow[] = [];

  for (const row of rows) {
    const hour = appointmentHour(row);
    if (hour === null) {
      untimed.push(row);
      continue;
    }
    const bucket = timed.get(hour);
    if (bucket) bucket.push(row);
    else timed.set(hour, [row]);
  }

  const groups: HourSlotGroup[] = [...timed.entries()]
    .sort(([a], [b]) => a - b)
    .map(([hour, groupRows]) => ({
      hour,
      label: formatHourWindow(hour),
      rows: [...groupRows].sort(compareRows),
    }));

  if (untimed.length > 0) {
    groups.push({
      hour: null,
      label: 'ไม่ระบุเวลานัด',
      rows: [...untimed].sort((a, b) => a.oappId - b.oappId),
    });
  }

  return groups;
}

/** Distinct clinics present in the rows, sorted by display name then code. */
export function collectClinicOptions(rows: AppointmentRow[]): AppointmentOption[] {
  const byCode = new Map<string, AppointmentOption>();
  for (const row of rows) {
    const code = row.clinicCode.trim();
    if (!code || byCode.has(code)) continue;
    byCode.set(code, {
      code,
      name: formatClinicDisplay(row.clinicName, code),
    });
  }
  return [...byCode.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.code.localeCompare(b.code),
  );
}

/** Distinct จุดบริการ (depcode) present in the rows, sorted by display name. */
export function collectDepartmentOptions(rows: AppointmentRow[]): AppointmentOption[] {
  const byCode = new Map<string, AppointmentOption>();
  for (const row of rows) {
    const code = row.depcode.trim();
    if (!code || byCode.has(code)) continue;
    byCode.set(code, {
      code,
      name: formatDepartmentDisplay(row.departmentName, code),
    });
  }
  return [...byCode.values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.code.localeCompare(b.code),
  );
}

/**
 * Build planning notes for one doctor's day: where the load concentrates and
 * how appointments are split across clinics and departments.
 */
export function analyzeDoctorDay(rows: AppointmentRow[]): DoctorDayAnalysis {
  const groups = groupAppointmentsByHourSlot(rows);
  const timedGroups = groups.filter((group) => group.hour !== null);
  const timedTotal = timedGroups.reduce((sum, group) => sum + group.rows.length, 0);
  const untimedTotal = groups.find((group) => group.hour === null)?.rows.length ?? 0;

  const peakGroup = [...timedGroups].sort((a, b) => b.rows.length - a.rows.length)[0];
  const peakWindow = peakGroup
    ? { label: peakGroup.label, count: peakGroup.rows.length }
    : null;
  const avgPerWindow =
    timedGroups.length > 0 ? Number((timedTotal / timedGroups.length).toFixed(1)) : 0;

  const clinicMix = collectClinicOptions(rows)
    .map((option) => ({
      label: option.name,
      count: rows.filter((row) => row.clinicCode.trim() === option.code).length,
    }))
    .sort((a, b) => b.count - a.count);
  const departmentMix = collectDepartmentOptions(rows)
    .map((option) => ({
      label: option.name,
      count: rows.filter((row) => row.depcode.trim() === option.code).length,
    }))
    .sort((a, b) => b.count - a.count);

  const duplicateHnCount = findDuplicateHns(rows).length;
  const advice: string[] = [];
  if (rows.length === 0) {
    advice.push('ไม่มีนัดของแพทย์ในวันที่เลือก');
  } else {
    if (peakWindow && peakWindow.count > avgPerWindow) {
      advice.push(
        `ช่วง ${peakWindow.label} มีนัด ${peakWindow.count} ราย สูงกว่าเฉลี่ย ${avgPerWindow} ราย/ช่วง ควรแบ่งเวลาเพิ่ม`,
      );
    }
    if (timedGroups.length > 0) {
      advice.push(`มีนัดใน ${timedGroups.length} ช่วงเวลา รวม ${timedTotal} ราย`);
    }
    if (untimedTotal > 0) {
      advice.push(`มี ${untimedTotal} รายที่ยังไม่ระบุเวลา ควรกำหนดเวลาเพื่อลดการแออัด`);
    }
    if (clinicMix.length > 1) {
      const top = clinicMix[0];
      advice.push(
        `นัดกระจาย ${clinicMix.length} คลินิก โดยมากสุด ${top.label} ${top.count} ราย`,
      );
    }
    if (duplicateHnCount > 0) {
      advice.push(
        `พบ HN ซ้ำ ${duplicateHnCount} รายในตารางนี้ ควรตรวจสอบก่อนยืนยันนัดใหม่`,
      );
    }
  }

  return {
    total: rows.length,
    timedTotal,
    untimedTotal,
    peakWindow,
    peakHour: peakGroup?.hour ?? null,
    avgPerWindow,
    duplicateHnCount,
    clinicMix,
    departmentMix,
    advice,
  };
}

/** Patient HNs appearing more than once in the given rows (possible duplicates). */
export function findDuplicateHns(rows: AppointmentRow[]): string[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const hn = row.hn.trim();
    if (!hn) continue;
    counts.set(hn, (counts.get(hn) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, count]) => count > 1)
    .map(([hn]) => hn)
    .sort();
}

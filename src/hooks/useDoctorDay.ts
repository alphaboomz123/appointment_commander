// =============================================================================
// Doctor Today View - Data orchestration hook
// =============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ConnectionConfig } from '@/types';
import {
  fetchAllAppointmentsForExport,
  fetchDoctorOptions,
  type AppointmentFilters,
  type AppointmentRow,
  type DoctorOption,
} from '@/services/appointmentService';
import {
  mapErrorMessage,
  toIsoDate,
  validateDateRange,
} from '@/utils/appointmentUtils';
import {
  collectClinicOptions,
  collectDepartmentOptions,
  findDuplicateHns,
  groupAppointmentsByHourSlot,
} from '@/utils/doctorTodayUtils';
import {
  buildCalendarMonth,
  monthRange,
  shiftMonth,
} from '@/utils/clinicCalendarUtils';
import type { CalendarDay } from '@/utils/clinicCalendarUtils';
import type { DailyCount } from '@/services/appointmentService';
import { fetchDoctorDailyCounts } from '@/services/appointmentService';

export const DOCTOR_DAY_MAX_ROWS = 2000;

export interface UseDoctorDayParams {
  config: ConnectionConfig | null;
  marketplaceToken?: string;
  enabled: boolean;
  /** Defaults to the signed-in doctor from the session, when available. */
  initialDoctorCode?: string;
  /**
   * Doctor options already loaded for the dashboard's filter date range.
   * Reused while the selected day falls inside that range so opening the page
   * does not issue a duplicate doctor-options query.
   */
  sharedDoctors?: DoctorOption[];
  sharedRange?: { startDate: string; endDate: string };
}

export interface UseDoctorDayResult {
  doctorCode: string;
  selectedDate: string;
  selectedClinic: string;
  selectedDepcode: string;
  doctors: DoctorOption[];
  loadingDoctors: boolean;
  doctorsError: string | null;
  rows: AppointmentRow[];
  clinicOptions: DoctorOption[];
  departmentOptions: DoctorOption[];
  groups: ReturnType<typeof groupAppointmentsByHourSlot>;
  duplicateHns: string[];
  days: CalendarDay[];
  calendarStatus?: string;
  loading: boolean;
  error: string | null;
  truncated: boolean;
  validationError: string | null;
  setDoctorCode: (code: string) => void;
  setSelectedDate: (date: string) => void;
  previousMonth: () => void;
  nextMonth: () => void;
  setSelectedClinic: (code: string) => void;
  setSelectedDepcode: (code: string) => void;
  retry: () => void;
}

export function useDoctorDay(params: UseDoctorDayParams): UseDoctorDayResult {
  const {
    config,
    marketplaceToken,
    enabled,
    initialDoctorCode = '',
    sharedDoctors,
    sharedRange,
  } = params;

  // `null` means the user has not picked a doctor yet; the session's doctor
  // (once known) is used as the default without an effect-driven override.
  const [manualDoctorCode, setManualDoctorCode] = useState<string | null>(null);
  const doctorCode = manualDoctorCode ?? initialDoctorCode;
  const [selectedDate, setSelectedDateState] = useState(() => toIsoDate(new Date()));
  const [selectedClinic, setSelectedClinicState] = useState('');
  const [selectedDepcode, setSelectedDepcodeState] = useState('');

  const [fetchedDoctors, setDoctors] = useState<DoctorOption[]>([]);
  const [loadingDoctorsState, setLoadingDoctors] = useState(false);
  const [doctorsError, setDoctorsError] = useState<string | null>(null);

  const [fetchedRows, setRows] = useState<AppointmentRow[]>([]);
  const [loadingState, setLoading] = useState(false);
  const [errorState, setError] = useState<string | null>(null);
  const [truncatedState, setTruncated] = useState(false);

  const [monthCounts, setMonthCounts] = useState<DailyCount[]>([]);
  const [calendarStatus, setCalendarStatus] = useState<string>();

  const [reloadTick, setReloadTick] = useState(0);

  const doctorsSeqRef = useRef(0);
  const rowsSeqRef = useRef(0);
  const countsSeqRef = useRef(0);

  const month = useMemo(() => monthRange(selectedDate), [selectedDate]);

  const validation = useMemo(
    () => validateDateRange(selectedDate, selectedDate),
    [selectedDate],
  );
  const validationError = validation.valid ? null : validation.error;

  // Doctor list for the selected month (range-scoped options query). Reuse the
  // dashboard's already-loaded options when the month is inside its range.
  const sharedCoversMonth =
    Boolean(sharedRange) &&
    month.startDate >= (sharedRange?.startDate ?? '') &&
    month.endDate <= (sharedRange?.endDate ?? '') &&
    sharedDoctors !== undefined;

  useEffect(() => {
    if (!enabled || validationError || sharedCoversMonth || !config) return;
    const seq = ++doctorsSeqRef.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch lifecycle flags
    setLoadingDoctors(true);
    setDoctorsError(null);
    fetchDoctorOptions(config, marketplaceToken, month.startDate, month.endDate, false)
      .then((result) => {
        if (seq !== doctorsSeqRef.current) return;
        setDoctors(result);
      })
      .catch((err: unknown) => {
        if (seq !== doctorsSeqRef.current) return;
        setDoctorsError(mapErrorMessage(err));
      })
      .finally(() => {
        if (seq !== doctorsSeqRef.current) return;
        setLoadingDoctors(false);
      });
  }, [
    enabled,
    config,
    marketplaceToken,
    month.startDate,
    month.endDate,
    validationError,
    reloadTick,
    sharedCoversMonth,
    sharedDoctors,
  ]);

  const active = enabled && Boolean(config) && !validationError && doctorCode !== '';

  // Per-day counts for the selected doctor across the visible month
  // (optionally narrowed by the chosen clinic / จุดซัก).
  useEffect(() => {
    if (!active || !config) return;
    const seq = ++countsSeqRef.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- don't export stale counts during a filter change
    setCalendarStatus('กำลังโหลดปฏิทิน…');
    fetchDoctorDailyCounts(
      config,
      marketplaceToken,
      month.startDate,
      month.endDate,
      doctorCode,
      selectedClinic,
      selectedDepcode,
    )
      .then((result) => {
        if (seq !== countsSeqRef.current) return;
        setMonthCounts(result);
        setCalendarStatus(undefined);
      })
      .catch(() => {
        if (seq !== countsSeqRef.current) return;
        setMonthCounts([]);
        setCalendarStatus('โหลดปฏิทินไม่สำเร็จ กดโหลดใหม่เพื่อลองอีกครั้ง');
      });
  }, [
    active,
    config,
    marketplaceToken,
    month.startDate,
    month.endDate,
    doctorCode,
    selectedClinic,
    selectedDepcode,
    reloadTick,
  ]);

  // All appointments for the selected doctor on the selected date.
  useEffect(() => {
    if (!active || !config) return;
    const seq = ++rowsSeqRef.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch lifecycle flags
    setLoading(true);
    setError(null);
    setTruncated(false);

    const filters: AppointmentFilters = {
      startDate: selectedDate,
      endDate: selectedDate,
      doctorCode,
      depcode: '',
      clinicCode: '',
      statusId: null,
      includeCancelled: false,
      search: '',
    };

    fetchAllAppointmentsForExport(
      config,
      marketplaceToken,
      filters,
      DOCTOR_DAY_MAX_ROWS,
    )
      .then((result) => {
        if (seq !== rowsSeqRef.current) return;
        setRows(result.rows);
        setTruncated(result.truncated);
      })
      .catch((err: unknown) => {
        if (seq !== rowsSeqRef.current) return;
        setRows([]);
        setError(mapErrorMessage(err));
      })
      .finally(() => {
        if (seq !== rowsSeqRef.current) return;
        setLoading(false);
      });
  }, [
    enabled,
    config,
    marketplaceToken,
    doctorCode,
    selectedDate,
    validationError,
    reloadTick,
    active,
  ]);

  const setDoctorCode = useCallback((code: string) => {
    setManualDoctorCode(code);
    setSelectedClinicState('');
    setSelectedDepcodeState('');
    setMonthCounts([]);
  }, []);

  const setSelectedDate = useCallback((date: string) => {
    if (!date) return;
    setSelectedDateState(date);
  }, []);

  const previousMonth = useCallback(() => {
    setSelectedDateState((current) => shiftMonth(current, -1));
  }, []);

  const nextMonth = useCallback(() => {
    setSelectedDateState((current) => shiftMonth(current, 1));
  }, []);

  const setSelectedClinic = useCallback((code: string) => {
    setSelectedClinicState(code);
  }, []);

  const setSelectedDepcode = useCallback((code: string) => {
    setSelectedDepcodeState(code);
  }, []);

  const retry = useCallback(() => {
    setReloadTick((tick) => tick + 1);
  }, []);

  const doctors = sharedCoversMonth ? (sharedDoctors ?? []) : fetchedDoctors;
  const loadingDoctors = sharedCoversMonth ? false : loadingDoctorsState;
  const rows = useMemo(() => (active ? fetchedRows : []), [active, fetchedRows]);
  const loading = active && loadingState;
  const error = active ? errorState : null;
  const truncated = active ? truncatedState : false;
  // Keep `rows` stable for the grouping memos below when inactive.

  const clinicOptions = useMemo(() => collectClinicOptions(rows), [rows]);
  const departmentOptions = useMemo(() => collectDepartmentOptions(rows), [rows]);
  const groups = useMemo(() => groupAppointmentsByHourSlot(rows), [rows]);
  const duplicateHns = useMemo(() => findDuplicateHns(rows), [rows]);
  const visibleCounts = useMemo(() => (active ? monthCounts : []), [active, monthCounts]);
  const days = useMemo(
    () => buildCalendarMonth(selectedDate, visibleCounts, []),
    [selectedDate, visibleCounts],
  );

  return {
    doctorCode,
    selectedDate,
    selectedClinic,
    selectedDepcode,
    doctors,
    loadingDoctors,
    doctorsError,
    rows,
    clinicOptions,
    departmentOptions,
    groups,
    duplicateHns,
    days,
    calendarStatus,
    loading,
    error,
    truncated,
    validationError,
    setDoctorCode,
    setSelectedDate,
    previousMonth,
    nextMonth,
    setSelectedClinic,
    setSelectedDepcode,
    retry,
  };
}

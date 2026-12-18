// =============================================================================
// Clinic Calendar - Data orchestration for monthly clinic appointment load
// =============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ConnectionConfig } from '@/types';
import {
  fetchClinicDailyLoad,
  fetchClinicDirectory,
  fetchDoctorOptions,
  type ClinicOption,
  type DailyCount,
  type DailyLimit,
  type DoctorOption,
} from '@/services/appointmentService';
import {
  mapErrorMessage,
  toIsoDate,
} from '@/utils/appointmentUtils';
import {
  analyzeMonthLoad,
  buildCalendarMonth,
  monthRange,
  shiftMonth,
} from '@/utils/clinicCalendarUtils';
import type { CalendarDay, ClinicLoadAnalysis } from '@/utils/clinicCalendarUtils';

export interface UseClinicCalendarParams {
  config: ConnectionConfig | null;
  marketplaceToken?: string;
  enabled: boolean;
  sharedDoctors?: DoctorOption[];
  sharedRange?: { startDate: string; endDate: string };
}

export interface UseClinicCalendarResult {
  clinics: ClinicOption[];
  loadingClinics: boolean;
  clinicsError: string | null;
  selectedClinic: string;
  selectedDoctor: string;
  selectedDate: string;
  doctors: DoctorOption[];
  loadingDoctors: boolean;
  days: CalendarDay[];
  counts: DailyCount[];
  limits: DailyLimit[];
  analysis: ClinicLoadAnalysis;
  loading: boolean;
  error: string | null;
  setSelectedClinic: (code: string) => void;
  setSelectedDoctor: (code: string) => void;
  goToMonth: (isoDate: string) => void;
  previousMonth: () => void;
  nextMonth: () => void;
  retry: () => void;
}

export function useClinicCalendar(
  params: UseClinicCalendarParams,
): UseClinicCalendarResult {
  const {
    config,
    marketplaceToken,
    enabled,
    sharedDoctors,
    sharedRange,
  } = params;

  const [clinics, setClinics] = useState<ClinicOption[]>([]);
  const [loadingClinics, setLoadingClinics] = useState(false);
  const [clinicsError, setClinicsError] = useState<string | null>(null);

  const [selectedClinic, setSelectedClinicState] = useState('');
  const [selectedDoctor, setSelectedDoctorState] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => toIsoDate(new Date()));

  const [fetchedDoctors, setFetchedDoctors] = useState<DoctorOption[]>([]);
  const [loadingDoctors, setLoadingDoctors] = useState(false);

  const [counts, setCounts] = useState<DailyCount[]>([]);
  const [limits, setLimits] = useState<DailyLimit[]>([]);
  const [loadingState, setLoading] = useState(false);
  const [errorState, setError] = useState<string | null>(null);

  const [reloadTick, setReloadTick] = useState(0);

  const clinicsSeqRef = useRef(0);
  const doctorsSeqRef = useRef(0);
  const loadSeqRef = useRef(0);

  const month = useMemo(() => monthRange(selectedDate), [selectedDate]);

  const sharedCoversMonth =
    Boolean(sharedRange) &&
    month.startDate >= (sharedRange?.startDate ?? '') &&
    month.endDate <= (sharedRange?.endDate ?? '') &&
    sharedDoctors !== undefined;

  // Clinic directory: loaded once per connection/retry.
  useEffect(() => {
    if (!enabled || !config) return;
    const seq = ++clinicsSeqRef.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch lifecycle flags
    setLoadingClinics(true);
    setClinicsError(null);
    fetchClinicDirectory(config, marketplaceToken)
      .then((result) => {
        if (seq !== clinicsSeqRef.current) return;
        setClinics(result);
      })
      .catch((err: unknown) => {
        if (seq !== clinicsSeqRef.current) return;
        setClinicsError(mapErrorMessage(err));
      })
      .finally(() => {
        if (seq !== clinicsSeqRef.current) return;
        setLoadingClinics(false);
      });
  }, [enabled, config, marketplaceToken, reloadTick]);

  // Doctor options for the optional per-doctor view of the clinic calendar.
  useEffect(() => {
    if (!enabled || sharedCoversMonth || !config) return;
    const seq = ++doctorsSeqRef.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch lifecycle flag
    setLoadingDoctors(true);
    fetchDoctorOptions(
      config,
      marketplaceToken,
      month.startDate,
      month.endDate,
      false,
    )
      .then((result) => {
        if (seq !== doctorsSeqRef.current) return;
        setFetchedDoctors(result);
      })
      .catch(() => {
        // Doctor narrowing is optional; the clinic view still works without it.
        if (seq !== doctorsSeqRef.current) return;
        setFetchedDoctors([]);
      })
      .finally(() => {
        if (seq !== doctorsSeqRef.current) return;
        setLoadingDoctors(false);
      });
  }, [enabled, config, marketplaceToken, month.startDate, month.endDate, sharedCoversMonth, reloadTick]);

  const active = enabled && Boolean(config) && selectedClinic !== '';

  // Monthly load for selected clinic (optionally narrowed to one doctor).
  useEffect(() => {
    if (!active || !config) return;
    const seq = ++loadSeqRef.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch lifecycle flags
    setLoading(true);
    setError(null);
    fetchClinicDailyLoad(
      config,
      marketplaceToken,
      month.startDate,
      month.endDate,
      selectedClinic,
      selectedDoctor,
    )
      .then((result) => {
        if (seq !== loadSeqRef.current) return;
        setCounts(result.counts);
        setLimits(result.limits);
      })
      .catch((err: unknown) => {
        if (seq !== loadSeqRef.current) return;
        setCounts([]);
        setLimits([]);
        setError(mapErrorMessage(err));
      })
      .finally(() => {
        if (seq !== loadSeqRef.current) return;
        setLoading(false);
      });
  }, [
    active,
    config,
    marketplaceToken,
    month.startDate,
    month.endDate,
    selectedClinic,
    selectedDoctor,
    reloadTick,
  ]);

  const setSelectedClinic = useCallback((code: string) => {
    setSelectedClinicState(code);
    setSelectedDoctorState('');
  }, []);

  const setSelectedDoctor = useCallback((code: string) => {
    setSelectedDoctorState(code);
  }, []);

  const goToMonth = useCallback((isoDate: string) => {
    setSelectedDate((current) => {
      if (!isoDate) return current;
      return isoDate.length >= 10 ? isoDate : `${isoDate}-01`;
    });
  }, []);

  const previousMonth = useCallback(() => {
    setSelectedDate((current) => shiftMonth(current, -1));
  }, []);

  const nextMonth = useCallback(() => {
    setSelectedDate((current) => shiftMonth(current, 1));
  }, []);

  const retry = useCallback(() => {
    setReloadTick((tick) => tick + 1);
  }, []);

  const doctors = sharedCoversMonth ? (sharedDoctors ?? []) : fetchedDoctors;
  const visibleCounts = useMemo(() => (active ? counts : []), [active, counts]);
  const visibleLimits = useMemo(() => (active ? limits : []), [active, limits]);

  const days = useMemo(
    () => buildCalendarMonth(selectedDate, visibleCounts, visibleLimits),
    [selectedDate, visibleCounts, visibleLimits],
  );
  const analysis = useMemo(() => analyzeMonthLoad(days), [days]);

  return {
    clinics,
    loadingClinics,
    clinicsError,
    selectedClinic,
    selectedDoctor,
    selectedDate,
    doctors,
    loadingDoctors,
    days,
    counts: visibleCounts,
    limits: visibleLimits,
    analysis,
    loading: active && loadingState,
    error: active ? errorState : null,
    setSelectedClinic,
    setSelectedDoctor,
    goToMonth,
    previousMonth,
    nextMonth,
    retry,
  };
}

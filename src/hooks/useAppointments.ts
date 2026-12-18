// =============================================================================
// Appointment Commander - Data orchestration hook
// =============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ConnectionConfig } from '@/types';
import {
  DEFAULT_PAGE_SIZE,
  EXPORT_PAGE_SIZE,
  MAX_EXPORT_ROWS,
  fetchAllAppointmentsForExport,
  fetchAppointments,
  fetchDailyCounts,
  fetchFilterOptions,
  fetchHourDistribution,
  fetchStatusBreakdown,
  fetchTotalCount,
  type AppointmentFilters,
  type AppointmentFilterPatch,
  type AppointmentOptions,
  type AppointmentRow,
  type AppointmentSort,
  type AppointmentSortKey,
  type AppointmentSummary,
  type DailyCount,
  type HourCount,
  type StatusCount,
  type TimeSlotCount,
} from '@/services/appointmentService';
import {
  buildExportFileName,
  computeSummary,
  defaultDateRange,
  deriveTimeSlots,
  fillMissingDays,
  mapErrorMessage,
  sortAppointmentRows,
  validateDateRange,
} from '@/utils/appointmentUtils';
import {
  buildAppointmentWorkbook,
  downloadSpreadsheetXml,
} from '@/utils/excelExport';

export interface UseAppointmentsParams {
  config: ConnectionConfig | null;
  marketplaceToken?: string;
  enabled: boolean;
  /** Injectable for tests; defaults to the real download helper. */
  download?: (xml: string, fileName: string) => void;
}

export interface ExportOutcome {
  truncated: boolean;
  rowCount: number;
}

export interface UseAppointmentsResult {
  filters: AppointmentFilters;
  validationError: string | null;
  options: AppointmentOptions;
  loadingOptions: boolean;
  loading: boolean;
  loadingList: boolean;
  refreshing: boolean;
  error: string | null;
  summaryError: string | null;
  optionsError: string | null;
  /** Epoch ms of the most recent successful table load; null until one succeeds. */
  lastLoadedAt: number | null;
  rows: AppointmentRow[];
  sortedRows: AppointmentRow[];
  /** Row count of the current drill-down scope; drives paging and export. */
  total: number;
  /** Row count of the whole filtered period, ignoring any drill-down. */
  periodTotal: number;
  page: number;
  pageSize: number;
  totalPages: number;
  sort: AppointmentSort | null;
  dailyCounts: DailyCount[];
  filledDailyCounts: DailyCount[];
  hourCounts: HourCount[];
  statusCounts: StatusCount[];
  timeSlots: TimeSlotCount[];
  summary: AppointmentSummary;
  exporting: boolean;
  exportError: string | null;
  lastExport: ExportOutcome | null;
  setFilter: (patch: AppointmentFilterPatch) => void;
  clearFilters: () => void;
  setPage: (page: number) => void;
  setPageSize: (pageSize: number) => void;
  toggleSort: (key: AppointmentSortKey) => void;
  setDrillDown: (drill: { date?: string | null; hour?: number | null }) => void;
  clearDrillDown: () => void;
  retry: () => void;
  exportToExcel: () => Promise<ExportOutcome | null>;
}

const EMPTY_OPTIONS: AppointmentOptions = {
  doctors: [],
  clinics: [],
  departments: [],
  statuses: [],
};

const EMPTY_SUMMARY: AppointmentSummary = {
  total: 0,
  daysInRange: 0,
  avgPerDay: 0,
  peakDay: null,
  quietDay: null,
  hasData: false,
};

export const SEARCH_DEBOUNCE_MS = 300;

function buildInitialFilters(): AppointmentFilters {
  const range = defaultDateRange();
  return {
    startDate: range.startDate,
    endDate: range.endDate,
    doctorCode: '',
    depcode: '',
    clinicCode: '',
    statusId: null,
    // HOSxP: cancelled appointments (status >= 4) are not live load.
    includeCancelled: false,
    search: '',
    drillDownDate: null,
    drillDownHour: null,
  };
}

export function useAppointments(params: UseAppointmentsParams): UseAppointmentsResult {
  const { config, marketplaceToken, enabled, download = downloadSpreadsheetXml } = params;

  const [filters, setFilters] = useState<AppointmentFilters>(buildInitialFilters);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [options, setOptions] = useState<AppointmentOptions>(EMPTY_OPTIONS);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [optionsError, setOptionsError] = useState<string | null>(null);

  const [rows, setRows] = useState<AppointmentRow[]>([]);
  const [total, setTotal] = useState(0);
  const [dailyCounts, setDailyCounts] = useState<DailyCount[]>([]);
  const [hourCounts, setHourCounts] = useState<HourCount[]>([]);
  const [statusCounts, setStatusCounts] = useState<StatusCount[]>([]);

  const [page, setPageState] = useState(1);
  const [pageSize, setPageSizeState] = useState(DEFAULT_PAGE_SIZE);
  const [sort, setSort] = useState<AppointmentSort | null>(null);

  const [loading, setLoading] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [lastLoadedAt, setLastLoadedAt] = useState<number | null>(null);

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [lastExport, setLastExport] = useState<ExportOutcome | null>(null);

  const [reloadTick, setReloadTick] = useState(0);

  const dataSeqRef = useRef(0);
  const optionsSeqRef = useRef(0);
  const hasLoadedRef = useRef(false);

  const validation = useMemo(
    () => validateDateRange(filters.startDate, filters.endDate),
    [filters.startDate, filters.endDate],
  );
  const validationError = validation.valid ? null : validation.error;

  // Debounce the free-text search input.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch((current) => {
        const next = filters.search.trim();
        return current === next ? current : next;
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [filters.search]);

  // Load filter options whenever the date range (or connection) changes.
  useEffect(() => {
    if (!enabled || !config || validationError) {
      return;
    }
    const seq = ++optionsSeqRef.current;
    setLoadingOptions(true);
    setOptionsError(null);
    fetchFilterOptions(
      config,
      marketplaceToken,
      filters.startDate,
      filters.endDate,
      filters.includeCancelled === true,
    )
      .then((result) => {
        if (seq !== optionsSeqRef.current) return;
        setOptions(result);
      })
      .catch((err: unknown) => {
        if (seq !== optionsSeqRef.current) return;
        setOptionsError(mapErrorMessage(err));
      })
      .finally(() => {
        if (seq !== optionsSeqRef.current) return;
        setLoadingOptions(false);
      });
  }, [
    enabled,
    config,
    marketplaceToken,
    filters.startDate,
    filters.endDate,
    filters.includeCancelled,
    validationError,
    reloadTick,
  ]);

  // Fetch the table page, total count, and summary aggregates in parallel.
  useEffect(() => {
    if (!enabled || !config || validationError) {
      return;
    }
    const seq = ++dataSeqRef.current;
    const isRefreshing = hasLoadedRef.current;
    setLoading(true);
    setLoadingList(true);
    setRefreshing(isRefreshing);
    setError(null);
    setSummaryError(null);

    const queryFilters: AppointmentFilters = {
      startDate: filters.startDate,
      endDate: filters.endDate,
      doctorCode: filters.doctorCode,
      depcode: filters.depcode,
      clinicCode: filters.clinicCode,
      statusId: filters.statusId,
      includeCancelled: filters.includeCancelled === true,
      search: debouncedSearch,
      drillDownDate: filters.drillDownDate,
      drillDownHour: filters.drillDownHour,
    };
    const pageOptions = { page, pageSize };

    void Promise.allSettled([
      fetchAppointments(config, marketplaceToken, queryFilters, pageOptions),
      fetchTotalCount(config, marketplaceToken, queryFilters),
      fetchDailyCounts(config, marketplaceToken, queryFilters),
      fetchHourDistribution(config, marketplaceToken, queryFilters),
      fetchStatusBreakdown(config, marketplaceToken, queryFilters),
    ]).then((results) => {
      if (seq !== dataSeqRef.current) return;
      const [listResult, countResult, dailyResult, hourResult, statusResult] = results;
      const summaryErrors: string[] = [];

      if (listResult.status === 'fulfilled') {
        setRows(listResult.value);
        setLastLoadedAt(Date.now());
      } else {
        setRows([]);
        setError(mapErrorMessage(listResult.reason));
      }

      if (countResult.status === 'fulfilled') {
        setTotal(countResult.value);
      } else {
        summaryErrors.push(mapErrorMessage(countResult.reason));
        if (listResult.status === 'fulfilled') {
          // Approximate with the loaded page length so paging stays usable.
          setTotal(listResult.value.length);
        } else {
          // Never keep the previous query's count: it would enable export,
          // drive paging and feed the KPI card with a number that belongs to
          // a different filter.
          setTotal(0);
        }
      }

      if (dailyResult.status === 'fulfilled') {
        setDailyCounts(dailyResult.value);
      } else {
        setDailyCounts([]);
        summaryErrors.push(mapErrorMessage(dailyResult.reason));
      }
      if (hourResult.status === 'fulfilled') {
        setHourCounts(hourResult.value);
      } else {
        setHourCounts([]);
        summaryErrors.push(mapErrorMessage(hourResult.reason));
      }
      if (statusResult.status === 'fulfilled') {
        setStatusCounts(statusResult.value);
      } else {
        setStatusCounts([]);
        summaryErrors.push(mapErrorMessage(statusResult.reason));
      }
      setSummaryError(summaryErrors.length > 0 ? summaryErrors[0] : null);

      hasLoadedRef.current = true;
      setLoading(false);
      setLoadingList(false);
      setRefreshing(false);
    });
  }, [
    enabled,
    config,
    marketplaceToken,
    filters.startDate,
    filters.endDate,
    filters.doctorCode,
    filters.depcode,
    filters.clinicCode,
    filters.statusId,
    filters.includeCancelled,
    filters.drillDownDate,
    filters.drillDownHour,
    debouncedSearch,
    page,
    pageSize,
    validationError,
    reloadTick,
  ]);

  const setFilter = useCallback<UseAppointmentsResult['setFilter']>((patch) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setPageState(1);
  }, []);

  const clearFilters = useCallback(() => {
    const range = defaultDateRange();
    setFilters({
      startDate: range.startDate,
      endDate: range.endDate,
      doctorCode: '',
      depcode: '',
      clinicCode: '',
      statusId: null,
      includeCancelled: false,
      search: '',
      drillDownDate: null,
      drillDownHour: null,
    });
    setDebouncedSearch('');
    setPageState(1);
    setSort(null);
  }, []);

  const setPage = useCallback((nextPage: number) => {
    setPageState(nextPage < 1 ? 1 : Math.floor(nextPage));
  }, []);

  const setPageSize = useCallback((nextSize: number) => {
    setPageSizeState(nextSize);
    setPageState(1);
  }, []);

  const toggleSort = useCallback((key: AppointmentSortKey) => {
    setSort((prev) => {
      if (!prev || prev.key !== key) return { key, direction: 'asc' };
      if (prev.direction === 'asc') return { key, direction: 'desc' };
      return null;
    });
  }, []);

  const setDrillDown = useCallback<UseAppointmentsResult['setDrillDown']>((drill) => {
    setFilters((prev) => ({
      ...prev,
      drillDownDate:
        drill.date === undefined ? prev.drillDownDate : drill.date,
      drillDownHour:
        drill.hour === undefined ? prev.drillDownHour : drill.hour,
    }));
    setPageState(1);
  }, []);

  const clearDrillDown = useCallback(() => {
    setFilters((prev) => ({ ...prev, drillDownDate: null, drillDownHour: null }));
    setPageState(1);
  }, []);

  const retry = useCallback(() => {
    setReloadTick((tick) => tick + 1);
  }, []);

  const sortedRows = useMemo(() => sortAppointmentRows(rows, sort), [rows, sort]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const filledDailyCounts = useMemo(
    () => fillMissingDays(filters.startDate, filters.endDate, dailyCounts),
    [filters.startDate, filters.endDate, dailyCounts],
  );

  const timeSlots = useMemo(() => deriveTimeSlots(hourCounts), [hourCounts]);

  // The count query carries the drill-down (it has to: paging and export are
  // scoped to it), while the daily, hourly and status aggregates deliberately
  // describe the whole filtered period so the charts keep showing the range.
  // The period views must therefore be based on the period total: dividing a
  // drilled day's count by the range's day count produced an "average per day"
  // that belonged to no real query, and a status breakdown whose shares were
  // computed against a total from a different scope.
  const periodTotal = useMemo(
    () => dailyCounts.reduce((acc, item) => acc + item.count, 0),
    [dailyCounts],
  );

  const summary = useMemo(
    () =>
      validationError
        ? EMPTY_SUMMARY
        : computeSummary(
            filters.startDate,
            filters.endDate,
            periodTotal,
            dailyCounts,
          ),
    [validationError, filters.startDate, filters.endDate, periodTotal, dailyCounts],
  );

  const exportToExcel = useCallback(async (): Promise<ExportOutcome | null> => {
    if (!config) {
      setExportError('ยังไม่ได้เชื่อมต่อเซสชัน กรุณาเชื่อมต่อก่อนส่งออกข้อมูล');
      return null;
    }
    if (validationError) {
      setExportError(validationError);
      return null;
    }
    setExporting(true);
    setExportError(null);
    try {
      const filtersForExport: AppointmentFilters = {
        ...filters,
        search: debouncedSearch,
      };
      const { rows: exportRows, truncated } = await fetchAllAppointmentsForExport(
        config,
        marketplaceToken,
        filtersForExport,
        MAX_EXPORT_ROWS,
      );
      if (exportRows.length === 0) {
        setExportError('ไม่มีข้อมูลนัดหมายให้ส่งออก กรุณาปรับตัวกรองหรือช่วงวันที่');
        return null;
      }
      const xml = buildAppointmentWorkbook(
        exportRows,
        fillMissingDays(filters.startDate, filters.endDate, dailyCounts),
        hourCounts,
      );
      download(xml, buildExportFileName(filters.startDate, filters.endDate));
      const outcome: ExportOutcome = { truncated, rowCount: exportRows.length };
      setLastExport(outcome);
      return outcome;
    } catch (err: unknown) {
      setExportError(mapErrorMessage(err));
      return null;
    } finally {
      setExporting(false);
    }
  }, [
    config,
    marketplaceToken,
    filters,
    debouncedSearch,
    validationError,
    dailyCounts,
    hourCounts,
    download,
  ]);

  return {
    filters,
    validationError,
    options,
    loadingOptions,
    loading,
    loadingList,
    refreshing,
    error,
    summaryError,
    optionsError,
    lastLoadedAt,
    rows,
    sortedRows,
    total,
    periodTotal,
    page,
    pageSize,
    totalPages,
    sort,
    dailyCounts,
    filledDailyCounts,
    hourCounts,
    statusCounts,
    timeSlots,
    summary,
    exporting,
    exportError,
    lastExport,
    setFilter,
    clearFilters,
    setPage,
    setPageSize,
    toggleSort,
    setDrillDown,
    clearDrillDown,
    retry,
    exportToExcel,
  };
}

export { EXPORT_PAGE_SIZE };

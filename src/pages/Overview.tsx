// =============================================================================
// Appointment Commander - Read-only Appointment Dashboard
// =============================================================================

import { useEffect, useRef } from 'react';
import { record } from '@/utils/activity';
import { ThemeSwitch } from '@/components/layout/ThemeSwitch';
import { ActivityLog, Guide } from '@/components/appointments/SupportViews';
import { BookOpen, History, ArrowRight, Stethoscope, Hospital, ChartColumn, Eye, ListFilter, ArrowUp, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useBmsSessionContext } from '@/contexts/BmsSessionContext';
import { useAppointments } from '@/hooks/useAppointments';
import { useDoctorDay } from '@/hooks/useDoctorDay';
import { useClinicCalendar } from '@/hooks/useClinicCalendar';
import { DoctorTodayView } from '@/components/appointments/DoctorTodayView';
import { ClinicCalendarView } from '@/components/appointments/ClinicCalendarView';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { formatClockTime, formatThaiDate, formatNumber } from '@/utils/appointmentUtils';
import { AppointmentFilters } from '@/components/appointments/AppointmentFilters';
import { AppointmentKpiCards } from '@/components/appointments/AppointmentKpiCards';
import { DailyAppointmentsChart } from '@/components/appointments/DailyAppointmentsChart';
import { TimeSlotChart } from '@/components/appointments/TimeSlotChart';
import { StatusBreakdown } from '@/components/appointments/StatusBreakdown';
import { AppointmentTable } from '@/components/appointments/AppointmentTable';
import { ExportExcelButton } from '@/components/appointments/ExportExcelButton';
import { AppointmentErrorState } from '@/components/appointments/AppointmentErrorState';

function goToSection(id: string) {
  const section = document.getElementById(id);
  section?.focus({ preventScroll: true });
  section?.scrollIntoView?.({ block: 'start' });
}

export default function Overview() {
  const { session, connectionConfig, marketplaceToken } = useBmsSessionContext();
  const enabled = Boolean(session && connectionConfig);
  const started = useRef(false);
  useEffect(() => {
    if (enabled && !started.current) {
      started.current = true;
      record('doctor');
    }
  }, [enabled]);

  const {
    filters,
    validationError,
    options,
    loadingOptions,
    loading,
    loadingList,
    error,
    summaryError,
    optionsError,
    lastLoadedAt,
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
  } = useAppointments({
    config: connectionConfig,
    marketplaceToken,
    enabled: Boolean(session && connectionConfig),
  });

  const doctorDay = useDoctorDay({
    config: connectionConfig,
    marketplaceToken,
    enabled,
    initialDoctorCode: session?.userInfo.doctorCode ?? '',
    sharedDoctors: options.doctors,
    sharedRange: { startDate: filters.startDate, endDate: filters.endDate },
  });

  const clinicCalendar = useClinicCalendar({
    config: connectionConfig,
    marketplaceToken,
    enabled,
    sharedDoctors: options.doctors,
    sharedRange: { startDate: filters.startDate, endDate: filters.endDate },
  });

  // Report when the data was actually loaded. A failed load never advances it,
  // so the page can never present stale or missing data as current.
  const listLoadFailed = error !== null;
  const freshnessLabel =
    lastLoadedAt === null
      ? loading
        ? 'กำลังโหลดข้อมูล...'
        : 'ยังไม่ได้โหลดข้อมูล'
      : `ข้อมูลอัปเดตล่าสุด ${formatClockTime(lastLoadedAt)}`;

  const handleDayClick = (date: string) => {
    record('drill');
    if (filters.drillDownDate === date && filters.drillDownHour == null) {
      setDrillDown({ date: null });
    } else {
      setDrillDown({ date });
    }
  };

  const handleHourClick = (hour: number | null) => {
    record('drill');
    setDrillDown({ hour });
  };

  const peakHour = hourCounts.reduce<(typeof hourCounts)[number] | undefined>(
    (peak, item) => !peak || item.count > peak.count ? item : peak, undefined,
  );
  function openPeak(date: string | null, hour: number | null) {
    record('drill');
    setDrillDown({date, hour});
    goToSection('appointments-list');
  }

  const summaryLoading = loading && !summary.hasData && sortedRows.length === 0;

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-5">
      <section className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="sm:order-first text-2xl font-bold tracking-tight sm:text-3xl">
          <span aria-hidden="true">ติดตามนัดหมาย</span><span className="sr-only">Appointment Commander</span>
        </h1>
        <ThemeSwitch />
        <span className="flex w-full items-center gap-1.5 text-xs text-muted-foreground sm:order-first sm:ml-auto sm:w-auto sm:text-sm">
          <Eye className="size-4" aria-hidden="true" />
          แดชบอร์ดดูข้อมูลอย่างเดียว ไม่สามารถแก้ไขนัดได้
        </span>
      </section>

      <Tabs defaultValue="doctor" className="space-y-4" onValueChange={value => {
        if (value === 'doctor' || value === 'clinic' || value === 'overview' || value === 'guide' || value === 'log') record(value);
      }}>
        <TabsList role="tablist" aria-label="มุมมองนัดหมาย" className="grid h-auto w-full grid-cols-5 gap-0.5 border bg-card shadow-sm sm:gap-1 [&_button]:flex-col [&_button]:gap-1 [&_button]:px-0 [&_button]:text-xs sm:[&_button]:flex-row sm:[&_button]:gap-2 sm:[&_button]:text-sm">
          <TabsTrigger value="doctor"><Stethoscope size={17} />รายแพทย์</TabsTrigger>
          <TabsTrigger value="clinic"><Hospital size={17} />รายคลินิก</TabsTrigger>
          <TabsTrigger value="overview"><ChartColumn size={17} />ภาพรวม</TabsTrigger>
          <TabsTrigger value="guide" aria-label="คู่มือการใช้งาน"><BookOpen size={17} /><span className="sm:hidden">คู่มือ</span><span className="hidden sm:inline">คู่มือการใช้งาน</span></TabsTrigger>
          <TabsTrigger value="log" aria-label="Log การใช้งาน"><History size={17} /><span className="sm:hidden">Log</span><span className="hidden sm:inline">Log การใช้งาน</span></TabsTrigger>
        </TabsList>
        <TabsContent value="guide"><Guide /></TabsContent>
        <TabsContent value="log"><ActivityLog /></TabsContent>

        <TabsContent value="doctor" className="space-y-4">
          <DoctorTodayView
            rows={doctorDay.rows}
            days={doctorDay.days}
            calendarStatus={doctorDay.calendarStatus}
            options={{ doctors: doctorDay.doctors, clinics: [], departments: [], statuses: [] }}
            loadingOptions={doctorDay.loadingDoctors}
            loading={doctorDay.loading}
            loadFailed={doctorDay.error !== null}
            truncated={doctorDay.truncated}
            error={doctorDay.error}
            onRetry={doctorDay.retry}
            doctorCode={doctorDay.doctorCode}
            selectedDate={doctorDay.selectedDate}
            selectedClinic={doctorDay.selectedClinic}
            selectedDepcode={doctorDay.selectedDepcode}
            onDoctorChange={doctorDay.setDoctorCode}
            onDateChange={date => {record('doctorDay'); doctorDay.setSelectedDate(date);}}
            onPreviousMonth={doctorDay.previousMonth}
            onNextMonth={doctorDay.nextMonth}
            onClinicChange={doctorDay.setSelectedClinic}
            onDepcodeChange={doctorDay.setSelectedDepcode}
            selfDoctorCode={session?.userInfo.doctorCode ?? ''}
            selfDoctorName={session?.userInfo.name ?? ''}
          />
        </TabsContent>

        <TabsContent value="clinic" className="space-y-4">
          <ClinicCalendarView
            clinics={clinicCalendar.clinics}
            loadingClinics={clinicCalendar.loadingClinics}
            clinicsError={clinicCalendar.clinicsError}
            selectedClinic={clinicCalendar.selectedClinic}
            selectedDoctor={clinicCalendar.selectedDoctor}
            selectedDate={clinicCalendar.selectedDate}
            doctors={clinicCalendar.doctors}
            loadingDoctors={clinicCalendar.loadingDoctors}
            days={clinicCalendar.days}
            analysis={clinicCalendar.analysis}
            loading={clinicCalendar.loading}
            error={clinicCalendar.error}
            onSelectClinic={clinicCalendar.setSelectedClinic}
            onSelectDoctor={clinicCalendar.setSelectedDoctor}
            onPreviousMonth={clinicCalendar.previousMonth}
            onNextMonth={clinicCalendar.nextMonth}
            onRetry={clinicCalendar.retry}
          />
        </TabsContent>

        <TabsContent value="overview" className="space-y-4">
        <div id="overview-controls" tabIndex={-1} className="flex scroll-mt-32 flex-wrap items-center gap-2">
          <span className="mr-auto text-sm text-muted-foreground" aria-live="polite">{freshnessLabel}</span>
          <Button variant="outline" disabled={loading || loadingList || !!validationError} onClick={() => {record('refresh'); retry();}}>
            <RefreshCw className={loading ? 'animate-spin' : ''} /> โหลดใหม่
          </Button>
          <Button onClick={() => goToSection('appointments-list')}>
            <ListFilter /> ไปที่รายการนัด
          </Button>
        </div>
        <AppointmentFilters
          filters={filters}
          options={options}
          loadingOptions={loadingOptions}
          optionsError={optionsError}
          validationError={validationError}
          onChange={patch => {
            if (!('search' in patch)) record('filter');
            setFilter(patch);
          }}
          onClear={clearFilters}
        />

        {error && (
          <AppointmentErrorState message={error} onRetry={retry} />
        )}

        {/* KPI cards */}
        <AppointmentKpiCards
          summary={summary}
          loading={summaryLoading}
          loadFailed={summaryError !== null}
        />
        {summaryError && !error && (
          <AppointmentErrorState
            message={`โหลดสรุปภาพรวมไม่สำเร็จ: ${summaryError}`}
            onRetry={retry}
          />
        )}

        {!loading && !summaryError && !validationError && summary.hasData && (
          <section className="grid gap-3 md:grid-cols-2" aria-label="ทางลัดดูช่วงนัดหนาแน่น">
            {summary.peakDay && <button type="button" onClick={() => openPeak(summary.peakDay!.date,null)}
              className="flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4 text-left hover:bg-primary/10">
              <span>
                <span className="block text-sm text-muted-foreground">เปิดรายการของวันที่นัดมากที่สุด</span>
                <strong>{formatThaiDate(summary.peakDay.date,'short')} · {formatNumber(summary.peakDay.count)} นัด</strong>
              </span>
              <ArrowRight className="shrink-0 text-primary" size={19} />
            </button>}
            {peakHour && peakHour.count > 0 && <button type="button" onClick={() => openPeak(null,peakHour.hour)}
              className="flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4 text-left hover:bg-primary/10">
              <span>
                <span className="block text-sm text-muted-foreground">เปิดช่วงที่นัดมากที่สุด รวมทุกวันที่เลือก</span>
                <strong>{String(peakHour.hour).padStart(2,'0')}:00–{String(peakHour.hour).padStart(2,'0')}:59 น. · {formatNumber(peakHour.count)} นัด</strong>
              </span>
              <ArrowRight className="shrink-0 text-primary" size={19} />
            </button>}
          </section>
        )}

        {/* Charts */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <div className="xl:col-span-2">
            <DailyAppointmentsChart
              data={filledDailyCounts}
              loading={loading && dailyCounts.length === 0}
              selectedDate={filters.drillDownDate ?? null}
              onDayClick={handleDayClick}
            />
          </div>
          <div>
            {/* The breakdown describes the whole filtered period, so its shares
                are of the period total — `total` follows the drill-down and
                would make every share exceed 100%. */}
            <StatusBreakdown statusCounts={statusCounts} total={periodTotal} loading={loading && statusCounts.length === 0} />
          </div>
        </div>

        <TimeSlotChart
          hourCounts={hourCounts}
          timeSlots={timeSlots}
          loading={loading && hourCounts.length === 0 && timeSlots.every((slot) => slot.count === 0)}
          selectedHour={filters.drillDownHour ?? null}
          onHourClick={handleHourClick}
        />

        {/* Table with export */}
        <section id="appointments-list" tabIndex={-1} className="scroll-mt-32 rounded-2xl">
        <AppointmentTable
          rows={sortedRows}
          total={total}
          page={page}
          pageSize={pageSize}
          totalPages={totalPages}
          sort={sort}
          loading={loadingList}
          error={null}
          loadFailed={listLoadFailed}
          drillDownDate={filters.drillDownDate ?? null}
          drillDownHour={filters.drillDownHour ?? null}
          onSortChange={toggleSort}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          onClearDrillDown={clearDrillDown}
          onRetry={retry}
          toolbar={
            <ExportExcelButton
              disabled={validationError !== null}
              exporting={exporting}
              exportError={exportError}
              total={total}
              truncated={lastExport?.truncated ?? false}
              loadFailed={listLoadFailed}
              onExport={exportToExcel}
            />
          }
        />
        </section>
        <Button variant="outline" onClick={() => goToSection('overview-controls')}>
          <ArrowUp /> กลับไปที่ตัวกรอง
        </Button>
        </TabsContent>
      </Tabs>
    </div>
  );
}

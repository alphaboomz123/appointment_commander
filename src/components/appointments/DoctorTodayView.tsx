import { DaySchedule } from './DaySchedule';
import type { Step } from '@/utils/daySchedule';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Filter, Stethoscope, UserRound } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type {
  AppointmentOptions,
  AppointmentRow,
} from '@/services/appointmentService';
import {
  toIsoDate,
  formatNumber,
  formatThaiDate,
} from '@/utils/appointmentUtils';
import { formatThaiMonthYear, monthRange } from '@/utils/clinicCalendarUtils';
import type { CalendarDay } from '@/utils/clinicCalendarUtils';
import {
  analyzeDoctorDay,
  collectClinicOptions,
  collectDepartmentOptions,
} from '@/utils/doctorTodayUtils';

interface DoctorTodayViewProps {
  rows: AppointmentRow[];
  /** Rows for the selected day only (already filtered by date). */
  days?: CalendarDay[];
  calendarStatus?: string;
  options: AppointmentOptions;
  loadingOptions?: boolean;
  loading?: boolean;
  loadFailed?: boolean;
  truncated?: boolean;
  error?: string | null;
  onRetry?: () => void;
  doctorCode: string;
  selectedDate: string;
  selectedClinic: string;
  selectedDepcode: string;
  onDoctorChange: (doctorCode: string) => void;
  onDateChange: (date: string) => void;
  onPreviousMonth?: () => void;
  onNextMonth?: () => void;
  onClinicChange: (clinicCode: string) => void;
  onDepcodeChange: (depcode: string) => void;
  /** Doctor code of the signed-in user, when the session belongs to a doctor. */
  selfDoctorCode?: string;
  /** Display name of the signed-in user. */
  selfDoctorName?: string;
}

const WEEKDAYS = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'] as const;

function DoctorCalendar({
  days,
  selectedDate,
  doctorCode,
  onSelectDate,
  onPreviousMonth,
  onNextMonth,
}: {
  days: CalendarDay[];
  selectedDate: string;
  doctorCode: string;
  onSelectDate: (date: string) => void;
  onPreviousMonth?: () => void;
  onNextMonth?: () => void;
}) {
  const range = monthRange(selectedDate);
  return (
    <div className="rounded-lg border p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-foreground">
          ปฏิทินนัดของแพทย์ — {formatThaiMonthYear(range.startDate)}
        </p>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            onClick={() => onSelectDate(toIsoDate(new Date()))}
            disabled={selectedDate === toIsoDate(new Date())}
            className="w-auto px-3"
          >
            วันนี้
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onPreviousMonth}
            disabled={!onPreviousMonth}
            aria-label="เดือนก่อนหน้า"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onNextMonth}
            disabled={!onNextMonth}
            aria-label="เดือนถัดไป"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted-foreground">
        {WEEKDAYS.map((label) => (
          <div key={label} className="py-1">
            {label}
          </div>
        ))}
      </div>
      <div role="grid" aria-label="ปฏิทินนัดรายวันของแพทย์" className="mt-1 grid grid-cols-7 gap-1">
        {days.map((day) => {
          const isSelected = day.date === selectedDate;
          const hasBooked = day.inMonth && day.booked > 0;
          return (
            <button
              key={day.date}
              type="button"
              role="gridcell"
              disabled={!day.inMonth || doctorCode === ''}
              onClick={() => onSelectDate(day.date)}
              aria-label={
                day.inMonth
                  ? `${formatThaiDate(day.date, 'short')} นัด ${day.booked} ราย`
                  : undefined
              }
              aria-pressed={isSelected}
              className={`flex min-w-0 min-h-14 lg:min-h-[76px] flex-col items-center justify-between rounded-lg border p-1 sm:items-start sm:p-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-default ${
                isSelected
                  ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                  : hasBooked
                    ? 'border-primary/30 bg-primary/5 hover:bg-primary/10'
                    : 'border-slate-200 bg-card hover:bg-slate-50'
              } ${!day.inMonth ? 'border-transparent bg-transparent text-muted-foreground/50' : ''}`}
            >
              <span className="text-xs lg:text-base font-semibold">{day.day}</span>
              {hasBooked && (
                <span className={`text-xs lg:text-sm font-semibold tabular-nums ${isSelected ? 'text-primary-foreground' : 'text-primary'}`}>
                  {formatNumber(day.booked)}<span className="hidden sm:inline"> ราย</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        เลือกวันที่เพื่อดูรายชื่อนัด ตัวเลขใต้วันที่คือจำนวนนัด (ราย)
      </p>
    </div>
  );
}

const SELECT_CLASS =
  'h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';

function Field({
  id,
  label,
  icon: Icon,
  children,
}: {
  id: string;
  label: string;
  icon: typeof Filter;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="flex items-center gap-1.5 text-sm font-medium text-foreground">
        <Icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
        {label}
      </label>
      {children}
    </div>
  );
}

export function DoctorTodayView({
  rows,
  days = [],
  calendarStatus,
  options,
  loadingOptions = false,
  loading = false,
  loadFailed = false,
  truncated = false,
  error = null,
  onRetry,
  doctorCode,
  selectedDate,
  selectedClinic,
  selectedDepcode,
  onDoctorChange,
  onDateChange,
  onPreviousMonth,
  onNextMonth,
  onClinicChange,
  onDepcodeChange,
  selfDoctorCode = '',
  selfDoctorName = '',
}: DoctorTodayViewProps) {
  // Clinic and จุดบริการ lists come from the loaded rows, so a doctor only sees
  // the places where they actually have appointments that day.
  const clinicOptions = useMemo(
    () => collectClinicOptions(rows),
    [rows],
  );
  const departmentOptions = useMemo(
    () => collectDepartmentOptions(rows),
    [rows],
  );

  // When the active clinic disappears (date/doctor change), reset it so the
  // page never shows a filter that matches nothing without explaining why.
  // Reset a filter only after the day's rows loaded and the chosen value is
  // absent from them; while loading (empty list) keep it so the DB-side
  // filtered query can still return rows.
  useEffect(() => {
    if (
      rows.length > 0 &&
      selectedClinic &&
      !clinicOptions.some((option) => option.code === selectedClinic)
    ) {
      onClinicChange('');
    }
  }, [rows.length, clinicOptions, selectedClinic, onClinicChange]);

  useEffect(() => {
    if (
      rows.length > 0 &&
      selectedDepcode &&
      !departmentOptions.some((option) => option.code === selectedDepcode)
    ) {
      onDepcodeChange('');
    }
  }, [rows.length, departmentOptions, selectedDepcode, onDepcodeChange]);

  const visibleRows = useMemo(
    () =>
      rows.filter(
        (row) =>
          (!selectedClinic || row.clinicCode.trim() === selectedClinic) &&
          (!selectedDepcode || row.depcode.trim() === selectedDepcode),
      ),
    [rows, selectedClinic, selectedDepcode],
  );

  const [step,setStep] = useState<Step>(60);
  const dayAnalysis = useMemo(() => analyzeDoctorDay(visibleRows), [visibleRows]);
  const total = visibleRows.length;

  const doctorOptions = options.doctors;
  const doctorSelected = doctorCode !== '' && !doctorOptions.some((o) => o.code === doctorCode);
  // A signed-in doctor starts on their own schedule; label it clearly so they
  // do not have to search for their name in the dropdown.
  const isSelfDoctor = selfDoctorCode !== '' && doctorCode === selfDoctorCode;
  const selfLabel =
    (selfDoctorName || '').trim() || selfDoctorCode || doctorCode;
  const ownOptionMissing =
    selfDoctorCode !== '' && !doctorOptions.some((o) => o.code === selfDoctorCode);
  const selectedDoctorLabel =
    isSelfDoctor
      ? selfLabel
      : doctorOptions.find((o) => o.code === doctorCode)?.name ?? doctorCode;

  // Searchable doctor picker: doctors can type part of a name or code instead
  // of scrolling a long list. Names may be masked from the API, so the code is
  // matched too.
  const [doctorSearch, setDoctorSearch] = useState('');
  const [doctorOpen, setDoctorOpen] = useState(false);
  const doctorPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!doctorOpen) return;
    const handlePointer = (event: MouseEvent) => {
      if (!doctorPickerRef.current) return;
      if (!doctorPickerRef.current.contains(event.target as Node)) {
        setDoctorOpen(false);
        setDoctorSearch('');
      }
    };
    document.addEventListener('mousedown', handlePointer);
    return () => document.removeEventListener('mousedown', handlePointer);
  }, [doctorOpen]);

  const doctorPickerEntries = useMemo(() => {
    const entries: Array<{ code: string; label: string }> = [];
    if (doctorSelected) {
      entries.push({ code: doctorCode, label: `${doctorCode} (ไม่มีนัดในวันที่เลือก)` });
    }
    if (ownOptionMissing) {
      entries.push({ code: selfDoctorCode, label: `${selfLabel} (คุณ) — ไม่มีนัดในเดือนนี้` });
    }
    for (const option of doctorOptions) {
      entries.push({
        code: option.code,
        label: option.code === selfDoctorCode ? `${selfLabel} (คุณ)` : option.name,
      });
    }
    const term = doctorSearch.trim().toLowerCase();
    if (!term) return entries;
    return entries.filter(
      (entry) =>
        entry.label.toLowerCase().includes(term) ||
        entry.code.toLowerCase().includes(term),
    );
  }, [
    doctorSelected,
    doctorCode,
    ownOptionMissing,
    selfDoctorCode,
    selfLabel,
    doctorOptions,
    doctorSearch,
  ]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col gap-1">
          <CardTitle className="flex items-center gap-2 text-base">
            <Stethoscope className="h-4 w-4 text-primary" aria-hidden="true" />
            ตารางนัดของแพทย์ — รายวัน
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            เลือกวันที่และช่วงเวลา 30 หรือ 60 นาที แล้วกดชื่อผู้ป่วยเพื่อตรวจสอบ Visit และเวลารอ
          </p>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {isSelfDoctor && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary">
                {selfLabel.charAt(0).toUpperCase()}
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">{selfLabel}</p>
                <p className="text-xs text-muted-foreground">
                  แสดงตารางนัดของคุณเป็นค่าเริ่มต้น (รหัสแพทย์ {selfDoctorCode})
                </p>
              </div>
            </div>
            <Badge variant="secondary">ตารางของฉัน</Badge>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field id="doctor-today-doctor" label="แพทย์ผู้ตรวจ" icon={UserRound}>
            <div ref={doctorPickerRef} className="relative">
              <input
                id="doctor-today-doctor"
                type="text"
                role="combobox"
                aria-expanded={doctorOpen}
                aria-controls="doctor-today-doctor-list"
                aria-autocomplete="list"
                value={doctorOpen ? doctorSearch : selectedDoctorLabel || ''}
                placeholder={loadingOptions ? 'กำลังโหลดรายชื่อแพทย์...' : 'พิมพ์ชื่อหรือรหัสแพทย์'}
                onChange={(event) => {
                  setDoctorSearch(event.target.value);
                  if (!doctorOpen) setDoctorOpen(true);
                }}
                onClick={() => setDoctorOpen(true)}
                onFocus={() => setDoctorOpen(true)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    setDoctorOpen(false);
                    setDoctorSearch('');
                  }
                }}
                disabled={loadingOptions}
                className={SELECT_CLASS}
              />
              {doctorOpen && (
                <ul
                  id="doctor-today-doctor-list"
                  role="listbox"
                  aria-label="รายชื่อแพทย์"
                  className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border bg-background p-1 text-sm shadow-lg"
                >
                  {doctorPickerEntries.length === 0 ? (
                    <li className="px-2 py-1.5 text-xs text-muted-foreground">
                      ไม่พบแพทย์ที่ค้นหา
                    </li>
                  ) : (
                    doctorPickerEntries.map((entry) => (
                      <li key={entry.code} role="presentation">
                        <button
                          type="button"
                          role="option"
                          aria-selected={entry.code === doctorCode}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            onDoctorChange(entry.code);
                            setDoctorOpen(false);
                            setDoctorSearch('');
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-muted ${
                            entry.code === doctorCode ? 'bg-primary/10 font-medium' : ''
                          }`}
                        >
                          <span className="truncate">{entry.label}</span>
                          <span className="shrink-0 font-mono text-xs text-muted-foreground">
                            {entry.code}
                          </span>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              )}
            </div>
          </Field>

          <Field id="doctor-today-date" label="วันที่" icon={CalendarDays}>
            <input
              id="doctor-today-date"
              type="date"
              value={selectedDate}
              onChange={(event) => onDateChange(event.target.value)}
              className={SELECT_CLASS}
            />
          </Field>

          <Field id="doctor-today-clinic" label="คลินิกที่ให้บริการ" icon={Filter}>
            <select
              id="doctor-today-clinic"
              value={selectedClinic}
              onChange={(event) => onClinicChange(event.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">ทุกคลินิก</option>
              {clinicOptions.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.name}
                </option>
              ))}
            </select>
          </Field>

          <Field id="doctor-today-depcode" label="จุดซัก/จุดบริการ" icon={Filter}>
            <select
              id="doctor-today-depcode"
              value={selectedDepcode}
              onChange={(event) => onDepcodeChange(event.target.value)}
              className={SELECT_CLASS}
            >
              <option value="">ทุกจุดซัก/จุดบริการ</option>
              {departmentOptions.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.name}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        ) : loadFailed ? (
          <div
            role="alert"
            className="flex flex-col items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-6 text-center text-sm text-red-800"
          >
            <p>{error ?? 'โหลดตารางนัดของแพทย์ไม่สำเร็จ กรุณากดลองใหม่อีกครั้ง'}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="rounded-md border border-red-300 bg-card px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-100"
              >
                ลองใหม่อีกครั้ง
              </button>
            )}
          </div>
        ) : doctorCode === '' ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed py-10 text-center">
            <UserRound className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground">เลือกแพทย์เพื่อดูตารางนัดรายวัน</p>
            <p className="text-xs text-muted-foreground">
              เลือกดูนัดรายชั่วโมงหรือทุก 30 นาที แล้วกดชื่อผู้ป่วยเพื่อดูไทม์ไลน์
            </p>
          </div>
        ) : (
          <>
            <DaySchedule
              key={JSON.stringify([doctorCode,selectedDate,selectedClinic,selectedDepcode])}
              date={selectedDate}
              rows={visibleRows}
              days={calendarStatus ? [] : days}
              title={[selectedDoctorLabel, clinicOptions.find(o => o.code === selectedClinic)?.name, departmentOptions.find(o => o.code === selectedDepcode)?.name].filter(Boolean).join(' · ')}
              step={step}
              setStep={setStep}
              onRetry={onRetry}
              truncated={truncated}
              calendar={calendarStatus ? <p role="status" className="rounded-lg border p-4">{calendarStatus}</p> : days.length > 0 && (
                <DoctorCalendar
                  days={days}
                  selectedDate={selectedDate}
                  doctorCode={doctorCode}
                  onSelectDate={onDateChange}
                  onPreviousMonth={onPreviousMonth}
                  onNextMonth={onNextMonth}
                />
              )}
            />
            {total === 0 && <p className="text-center text-sm">ไม่มีนัดหมายสำหรับแพทย์คนนี้ในวันที่เลือก</p>}
            <div className="rounded-lg border bg-muted/30 p-4 text-sm">
              <p className="flex items-center gap-2 font-medium text-foreground">
                <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
                วิเคราะห์เพื่อวางแผน (รายชั่วโมง)
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-md border bg-background px-3 py-2">
                  <p className="text-xs text-muted-foreground">นัดทั้งหมด</p>
                  <p className="text-lg font-semibold text-foreground">
                    {formatNumber(dayAnalysis.total)}
                  </p>
                </div>
                <div className="rounded-md border bg-background px-3 py-2">
                  <p className="text-xs text-muted-foreground">มีเวลา</p>
                  <p className="text-lg font-semibold text-foreground">
                    {formatNumber(dayAnalysis.timedTotal)}
                  </p>
                </div>
                <div className="rounded-md border bg-background px-3 py-2">
                  <p className="text-xs text-muted-foreground">ไม่ระบุเวลา</p>
                  <p className="text-lg font-semibold text-foreground">
                    {formatNumber(dayAnalysis.untimedTotal)}
                  </p>
                </div>
                <div className="rounded-md border bg-background px-3 py-2">
                  <p className="text-xs text-muted-foreground">เฉลี่ย/ช่วงเวลา</p>
                  <p className="text-lg font-semibold text-foreground">
                    {formatNumber(dayAnalysis.avgPerWindow)}
                  </p>
                </div>
              </div>
              <ul className="mt-3 list-disc space-y-1 pl-5 text-muted-foreground">
                {dayAnalysis.advice.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>

          </>
        )}
      </CardContent>
    </Card>
  );
}

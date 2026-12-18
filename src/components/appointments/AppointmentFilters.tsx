import { useId } from 'react';
import { RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { addDays, startOfMonth, endOfMonth } from 'date-fns';
import { isCancelledStatus, toIsoDate } from '@/utils/appointmentUtils';
import type {
  AppointmentFilters as AppointmentFiltersModel,
  AppointmentFilterPatch,
  AppointmentOption,
  AppointmentOptions,
} from '@/services/appointmentService';

interface AppointmentFiltersProps {
  filters: AppointmentFiltersModel;
  options: AppointmentOptions;
  loadingOptions?: boolean;
  optionsError?: string | null;
  validationError?: string | null;
  disabled?: boolean;
  onChange: (patch: AppointmentFilterPatch) => void;
  onClear: () => void;
}

const SELECT_CLASS =
  'h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';

interface SelectFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: AppointmentOption[];
  placeholder: string;
  loading?: boolean;
  disabled?: boolean;
}

/**
 * Native styled select for a range-scoped option list.
 *
 * The options are rebuilt whenever the date range changes, so the selected
 * code can disappear from the list (that doctor has no appointment in the new
 * range). A `<select>` whose value matches no option renders blank, which
 * would hide an active filter while the table stays filtered by it. The
 * missing code is therefore re-offered with an explicit label.
 */
function SelectField({
  id,
  label,
  value,
  onChange,
  options,
  placeholder,
  loading,
  disabled,
}: SelectFieldProps) {
  const isSelectedMissing =
    value !== '' && !loading && !options.some((option) => option.code === value);

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled || loading}
        className={SELECT_CLASS}
      >
        <option value="">{loading ? 'กำลังโหลดตัวเลือก...' : placeholder}</option>
        {isSelectedMissing && (
          <option value={value}>{value} (ไม่มีนัดในช่วงวันที่นี้)</option>
        )}
        {options.map((option) => (
          <option key={option.code} value={option.code}>
            {option.name}
          </option>
        ))}
      </select>
      {!loading && options.length === 0 && !disabled && (
        <span className="text-xs text-muted-foreground">ไม่พบตัวเลือกในช่วงวันที่นี้</span>
      )}
    </div>
  );
}

interface StatusFieldProps {
  id: string;
  statusId: number | null;
  includeCancelled: boolean;
  statuses: AppointmentOption[];
  disabled?: boolean;
  onStatusChange: (statusId: number | null) => void;
  onIncludeCancelledChange: (includeCancelled: boolean) => void;
}

/**
 * Status filter with the HOSxP live-appointment default.
 *
 * "All" means appointments that still count as load: statuses below 4 or NULL
 * (HOSxP `OAPP_ACTIVE_SQL`). Cancel-type statuses (4 and above) are only shown
 * when the user asks for them, either by ticking the checkbox or by picking a
 * specific cancelled status.
 */
function StatusField({
  id,
  statusId,
  includeCancelled,
  statuses,
  disabled,
  onStatusChange,
  onIncludeCancelledChange,
}: StatusFieldProps) {
  const value = statusId === null ? '' : String(statusId);
  const liveStatuses = statuses.filter((option) => !isCancelledStatus(Number(option.code)));
  const cancelledStatuses = statuses.filter((option) => isCancelledStatus(Number(option.code)));
  // Cancel-type statuses only exist in some hospitals; group only when present.
  const useGroups = cancelledStatuses.length > 0;
  const isSelectedMissing = value !== '' && !statuses.some((option) => option.code === value);

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        สถานะนัด
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) =>
          onStatusChange(event.target.value === '' ? null : Number(event.target.value))
        }
        disabled={disabled}
        className={SELECT_CLASS}
      >
        <option value="">{includeCancelled && statusId === null ? 'ทั้งหมด (รวมนัดที่ยกเลิก)' : 'ทั้งหมด (ไม่รวมนัดที่ยกเลิก)'}</option>
        {isSelectedMissing && <option value={value}>สถานะ {value}</option>}
        {useGroups ? (
          <>
            {liveStatuses.length > 0 && (
              <optgroup label="นัดที่ยังไม่ยกเลิก">
                {liveStatuses.map((option) => (
                  <option key={option.code} value={option.code}>
                    {option.name}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="นัดที่ยกเลิก">
              {cancelledStatuses.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.name}
                </option>
              ))}
            </optgroup>
          </>
        ) : (
          statuses.map((option) => (
            <option key={option.code} value={option.code}>
              {option.name}
            </option>
          ))
        )}
      </select>
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <input
          type="checkbox"
          checked={includeCancelled}
          disabled={disabled || statusId !== null}
          onChange={(event) => onIncludeCancelledChange(event.target.checked)}
          className="h-4 w-4 rounded border-input"
        />
        รวมนัดที่ยกเลิกด้วย
      </label>
    </div>
  );
}

export function AppointmentFilters({
  filters,
  options,
  loadingOptions = false,
  optionsError = null,
  validationError = null,
  disabled = false,
  onChange,
  onClear,
}: AppointmentFiltersProps) {
  const baseId = useId();
  const now = new Date();
  const presets = [
    { label: 'วันนี้', start: now, end: now },
    { label: 'พรุ่งนี้', start: addDays(now, 1), end: addDays(now, 1) },
    { label: '7 วันนับจากวันนี้', start: now, end: addDays(now, 6) },
    { label: 'เดือนนี้', start: startOfMonth(now), end: endOfMonth(now) },
  ];

  return (
    <Card>
      <CardHeader className="flex-wrap gap-2 pb-3 md:flex-row md:items-center md:justify-between">
        <CardTitle className="flex items-center gap-2 text-base">
          <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
          ตัวกรองข้อมูลนัดหมาย
        </CardTitle>
        <div className="flex flex-wrap gap-2">
          {presets.map(({ label, start, end }) => {
            const startDate = toIsoDate(start);
            const endDate = toIsoDate(end);
            const active = filters.startDate === startDate && filters.endDate === endDate;
            return (
              <Button
                key={label}
                type="button"
                variant={active ? 'default' : 'outline'}
                aria-pressed={active}
                disabled={disabled}
                onClick={() => onChange({ startDate, endDate })}
              >
                {label}
              </Button>
            );
          })}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={`${baseId}-start`} className="text-sm font-medium text-foreground">
              วันที่เริ่มต้น
            </label>
            <Input
              id={`${baseId}-start`}
              type="date"
              value={filters.startDate}
              onChange={(event) => onChange({ startDate: event.target.value })}
              disabled={disabled}
              aria-invalid={validationError ? true : undefined}
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={`${baseId}-end`} className="text-sm font-medium text-foreground">
              วันที่สิ้นสุด
            </label>
            <Input
              id={`${baseId}-end`}
              type="date"
              value={filters.endDate}
              onChange={(event) => onChange({ endDate: event.target.value })}
              disabled={disabled}
              aria-invalid={validationError ? true : undefined}
            />
          </div>

          <SelectField
            id={`${baseId}-doctor`}
            label="แพทย์"
            value={filters.doctorCode}
            onChange={(value) => onChange({ doctorCode: value })}
            options={options.doctors}
            placeholder="แพทย์ทุกคน"
            loading={loadingOptions}
            disabled={disabled}
          />

          <SelectField
            id={`${baseId}-depcode`}
            label="จุดซัก/จุดบริการ"
            value={filters.depcode}
            onChange={(value) => onChange({ depcode: value })}
            options={options.departments}
            placeholder="ทุกจุดซัก/จุดบริการ"
            loading={loadingOptions}
            disabled={disabled}
          />

          <SelectField
            id={`${baseId}-clinic`}
            label="คลินิก"
            value={filters.clinicCode}
            onChange={(value) => onChange({ clinicCode: value })}
            options={options.clinics}
            placeholder="ทุกคลินิก"
            loading={loadingOptions}
            disabled={disabled}
          />

          <StatusField
            id={`${baseId}-status`}
            statusId={filters.statusId}
            includeCancelled={filters.includeCancelled === true}
            statuses={options.statuses}
            disabled={disabled}
            onStatusChange={(statusId) => onChange({ statusId })}
            onIncludeCancelledChange={(includeCancelled) => onChange({ includeCancelled })}
          />
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <label htmlFor={`${baseId}-search`} className="text-sm font-medium text-foreground">
              ค้นหา (HN / รหัสแพทย์ / คลินิก / จุดซัก)
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id={`${baseId}-search`}
                type="search"
                value={filters.search}
                onChange={(event) => onChange({ search: event.target.value })}
                placeholder="เช่น HN หรือรหัสคลินิก"
                className="pl-9"
                disabled={disabled}
              />
            </div>
            <span className="text-xs text-muted-foreground">
              ค้นหาได้เฉพาะ HN รหัสแพทย์ รหัส/ชื่อคลินิก และรหัสจุดซัก (ไม่ค้นหาจากชื่อผู้ป่วยหรือชื่อแพทย์)
            </span>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={onClear}
            disabled={disabled}
            className="shrink-0"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            ล้างตัวกรอง
          </Button>
        </div>

        {validationError && (
          <p
            role="alert"
            aria-live="polite"
            className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"
          >
            {validationError}
          </p>
        )}

        {optionsError && (
          <p
            role="status"
            className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"
          >
            โหลดตัวเลือกตัวกรองไม่สำเร็จ: {optionsError}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

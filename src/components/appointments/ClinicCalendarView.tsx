import { record } from '@/utils/activity';
import { useState } from 'react';
import { ClinicDay } from './DaySchedule';
import { exportDay } from '@/utils/daySchedule';
import type { Step } from '@/utils/daySchedule';
import { ChevronLeft, ChevronRight, CalendarRange, AlertTriangle, CheckCircle2, Info, Stethoscope } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { ClinicOption, DoctorOption } from '@/services/appointmentService';
import {
  formatNumber,
  formatThaiDate,
  formatThaiDayFull,
} from '@/utils/appointmentUtils';
import {
  formatThaiMonthYear,
  monthRange,
} from '@/utils/clinicCalendarUtils';
import type { CalendarDay, ClinicLoadAnalysis, LoadStatus } from '@/utils/clinicCalendarUtils';

interface ClinicCalendarViewProps {
  clinics: ClinicOption[];
  loadingClinics?: boolean;
  clinicsError?: string | null;
  selectedClinic: string;
  selectedDoctor: string;
  selectedDate: string;
  doctors: DoctorOption[];
  loadingDoctors?: boolean;
  days: CalendarDay[];
  analysis: ClinicLoadAnalysis;
  loading?: boolean;
  error?: string | null;
  onSelectClinic: (code: string) => void;
  onSelectDoctor: (code: string) => void;
  onPreviousMonth: () => void;
  onNextMonth: () => void;
  onRetry?: () => void;
}

const SELECT_CLASS =
  'h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';

const WEEKDAYS = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'] as const;

const STATUS_CELL_CLASS: Record<LoadStatus, string> = {
  over: 'border-red-300 bg-red-50 hover:bg-red-100',
  full: 'border-amber-300 bg-amber-50 hover:bg-amber-100',
  under: 'border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50',
  'no-limit': 'border-slate-200 bg-card hover:bg-slate-50',
  none: 'border-transparent bg-muted/30 text-muted-foreground',
};

function DayCell({ day, selected, onSelect }: { day: CalendarDay; selected:boolean; onSelect:()=>void }) {
  const statusLabel =
    day.limit === null
      ? day.booked > 0
        ? 'ไม่มีกำหนดจำนวน'
        : 'ไม่มีนัด'
      : day.status === 'over'
        ? `เกิน ${formatNumber(Math.abs(day.remaining ?? 0))}`
        : day.status === 'full'
          ? 'เต็มจำนวน'
          : `ว่าง ${formatNumber(day.remaining ?? 0)}`;

  return (
    <button type="button" title={statusLabel} disabled={!day.inMonth} onClick={onSelect} aria-pressed={selected}
      role="gridcell"
      aria-label={
        day.inMonth
          ? `${formatThaiDate(day.date, 'short')} นัด ${day.booked} ราย${
              day.limit === null ? '' : ` กำหนด ${day.limit} ราย`
            } ${statusLabel}`
          : undefined
      }
      className={`enabled:cursor-pointer text-left aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-primary flex min-w-0 min-h-[62px] flex-col justify-between rounded-lg border p-1 sm:p-1.5 text-xs sm:min-h-[74px] lg:min-h-[86px] ${STATUS_CELL_CLASS[day.status]}`}
    >
      <div className="flex items-start justify-between gap-1">
        <span
          className={`text-xs lg:text-sm font-semibold ${
            day.inMonth ? 'text-foreground' : 'text-muted-foreground/60'
          }`}
        >
          {day.day}
        </span>
        {day.inMonth && day.status === 'over' && (
          <AlertTriangle className="hidden h-3.5 w-3.5 shrink-0 sm:block text-red-600" aria-hidden="true" />
        )}
        {day.inMonth && day.status === 'full' && (
          <CheckCircle2 className="hidden h-3.5 w-3.5 shrink-0 sm:block text-amber-600" aria-hidden="true" />
        )}
      </div>
      {day.inMonth && (
        <div className="space-y-0.5">
          <p className="text-sm lg:text-base font-semibold leading-tight text-foreground">
            {formatNumber(day.booked)}
            {day.limit !== null && (
              <span className="hidden sm:inline text-[11px] font-normal text-muted-foreground">
                {' '}
                / {formatNumber(day.limit)}
              </span>
            )}
          </p>
          <p
            className={`hidden sm:block truncate text-[11px] lg:text-xs ${
              day.status === 'over'
                ? 'font-medium text-red-700'
                : day.status === 'full'
                  ? 'font-medium text-amber-700'
                  : 'text-muted-foreground'
            }`}
          >
            {statusLabel}
          </p>
        </div>
      )}
    </button>
  );
}

export function ClinicCalendarView({
  clinics,
  loadingClinics = false,
  clinicsError = null,
  selectedClinic,
  selectedDoctor,
  selectedDate,
  doctors,
  loadingDoctors = false,
  days,
  analysis,
  loading = false,
  error = null,
  onSelectClinic,
  onSelectDoctor,
  onPreviousMonth,
  onNextMonth,
  onRetry,
}: ClinicCalendarViewProps) {
  const range = monthRange(selectedDate);
  const [step,setStep] = useState<Step>(60);
  const [chosen,setChosen] = useState('');
  const date = chosen.startsWith(range.startDate.slice(0,7)) ? chosen : '';
  const [revision,refresh] = useState(0);
  const clinicName =
    clinics.find((option) => option.code === selectedClinic)?.name ?? selectedClinic;
  const doctorLabel = selectedDoctor
    ? doctors.find((option) => option.code === selectedDoctor)?.name ?? selectedDoctor
    : 'แพทย์ทุกคน';
  const hasData = analysis.totalBooked > 0 || analysis.totalLimit > 0;

  const calendar = (
    <section className="min-w-0 space-y-2 rounded-xl border p-2 sm:p-3">
      <h3 className="text-sm font-semibold">ปฏิทินนัด · {formatThaiMonthYear(range.startDate)}</h3>
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted-foreground">
        {WEEKDAYS.map((label) => (
          <div key={label} className="py-1">
            {label}
          </div>
        ))}
      </div>
      <div
        role="grid"
        aria-label={`ปฏิทินนัด ${clinicName} ${formatThaiMonthYear(range.startDate)}`}
        className="grid grid-cols-7 gap-1"
      >
        {days.map((day) => (
          <DayCell key={day.date} day={day} selected={day.date === date}
            onSelect={() => {record('clinicDay'); setChosen(day.date); refresh(n => n+1);}} />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm border border-red-300 bg-red-50" /> เกินกำหนด
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm border border-amber-300 bg-amber-50" /> เต็มจำนวน
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm border border-emerald-200 bg-emerald-50" /> มีที่ว่าง
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm border border-slate-200 bg-card" /> ไม่มีกำหนดจำนวน
        </span>
      </div>

    </section>
  );

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col gap-1">
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarRange className="h-4 w-4 text-primary" aria-hidden="true" />
            ปฏิทินนัดรายคลินิก
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            เลือกคลินิกเพื่อดูยอดนัดเทียบกับจำนวนที่กำหนด แล้วเลือกวันที่เพื่อติดตามผู้ป่วย
          </p>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="clinic-calendar-clinic" className="text-sm font-medium text-foreground">
              คลินิก
            </label>
            <select
              id="clinic-calendar-clinic"
              value={selectedClinic}
              onChange={(event) => onSelectClinic(event.target.value)}
              disabled={loadingClinics}
              className={SELECT_CLASS}
            >
              <option value="">
                {loadingClinics ? 'กำลังโหลดรายชื่อคลินิก...' : 'เลือกคลินิก'}
              </option>
              {clinics.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.name}
                </option>
              ))}
            </select>
            {clinicsError && (
              <span className="text-xs text-red-700">โหลดรายชื่อคลินิกไม่สำเร็จ: {clinicsError}</span>
            )}
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="clinic-calendar-doctor" className="flex items-center gap-1.5 text-sm font-medium text-foreground">
              <Stethoscope className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              แพทย์
            </label>
            <select
              id="clinic-calendar-doctor"
              value={selectedDoctor}
              onChange={(event) => onSelectDoctor(event.target.value)}
              disabled={loadingDoctors || selectedClinic === ''}
              className={SELECT_CLASS}
            >
              <option value="">แพทย์ทุกคน</option>
              {doctors.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.name}
                </option>
              ))}
            </select>
            {selectedDoctor && (
              <span className="text-xs text-muted-foreground">
                กรองเฉพาะนัดของแพทย์คนนี้ (กำหนดจำนวนยังเป็นของคลินิก)
              </span>
            )}
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-sm font-medium text-foreground">เดือน</span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => {setChosen(''); onPreviousMonth();}}
                aria-label="เดือนก่อนหน้า"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </Button>
              <div className="flex h-9 flex-1 items-center justify-center rounded-md border bg-muted/30 px-2 text-sm font-medium">
                {formatThaiMonthYear(range.startDate)}
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => {setChosen(''); onNextMonth();}}
                aria-label="เดือนถัดไป"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex flex-col items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 sm:flex-row sm:items-center sm:justify-between"
          >
            <span>{error}</span>
            {onRetry && (
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                ลองใหม่อีกครั้ง
              </Button>
            )}
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-80 w-full" />
          </div>
        ) : selectedClinic === '' ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed py-10 text-center">
            <CalendarRange className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground">เลือกคลินิกเพื่อดูปฏิทินนัดรายเดือน</p>
            <p className="text-xs text-muted-foreground">
              จะแสดงจำนวนนัดแต่ละวันเทียบกับกำหนดจำนวนนัดของคลินิก
            </p>
          </div>
        ) : !hasData ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed py-10 text-center">
            <CalendarRange className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground">
              ไม่มีข้อมูลนัดของคลินิกนี้ในเดือนที่เลือก
            </p>
            <p className="text-xs text-muted-foreground">
              ลองเปลี่ยนเดือนหรือคลินิก
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border bg-primary/5 px-4 py-3">
                <p className="text-xs text-muted-foreground">คลินิก / เดือน</p>
                <p className="mt-1 truncate text-lg font-semibold text-foreground">{clinicName}</p>
                <p className="text-xs text-muted-foreground">
                  {formatThaiMonthYear(range.startDate)} • {doctorLabel}
                </p>
              </div>
              <div className="rounded-lg border px-4 py-3">
                <p className="text-xs text-muted-foreground">จำนวนนัดทั้งหมด</p>
                <p className="mt-1 text-2xl font-semibold text-foreground">
                  {formatNumber(analysis.totalBooked)} ราย
                </p>
                <p className="text-xs text-muted-foreground">
                  กำหนดรวม {formatNumber(analysis.totalLimit)} ราย
                </p>
              </div>
              <div className="rounded-lg border border-red-200 bg-red-50/50 px-4 py-3">
                <p className="text-xs text-red-700">วันที่เกินกำหนด</p>
                <p className="mt-1 text-2xl font-semibold text-red-700">
                  {formatNumber(analysis.daysOver)} วัน
                </p>
                <p className="text-xs text-red-700/80">
                  เต็มจำนวน {formatNumber(analysis.daysFull)} วัน
                </p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 px-4 py-3">
                <p className="text-xs text-emerald-700">วันที่ยังมีที่ว่าง</p>
                <p className="mt-1 text-2xl font-semibold text-emerald-700">
                  {formatNumber(analysis.daysUnder)} วัน
                </p>
                <p className="text-xs text-emerald-700/80">
                  ไม่มีกำหนด {formatNumber(analysis.daysNoLimit)} วัน
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">เลือกวันที่เพื่อดูนัดรายช่วงเวลา รายชื่อ และไทม์ไลน์</p>
              <Button variant="outline" onClick={() => exportDay(range.startDate.slice(0,7),clinicName + ' · ' + doctorLabel,[],days)}>ส่งออก Excel รายเดือน</Button>
            </div>
            {date ? (
              <ClinicDay key={JSON.stringify([selectedClinic,selectedDoctor,date,revision])}
                date={date} title={clinicName + ' · ' + doctorLabel} days={days}
                clinic={selectedClinic} doctor={selectedDoctor} step={step} setStep={setStep}
                calendar={calendar} onRetry={() => {refresh(n => n+1); onRetry?.();}} />
            ) : (
              <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                {calendar}
                <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed bg-muted/40 p-6 text-center lg:self-stretch">
                  <CalendarRange size={36} className="text-primary" />
                  <h3 className="font-semibold">เลือกวันในปฏิทินเพื่อดูนัดรายชั่วโมง</h3>
                  <p className="text-sm text-muted-foreground">ดูจำนวนราย 30 หรือ 60 นาที และเปิดไทม์ไลน์จากรายชื่อผู้ป่วย</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button onClick={() => {record('clinicDay'); setChosen(selectedDate);}}>
                      ดูนัด {formatThaiDate(selectedDate,'short')}
                    </Button>
                    {analysis.busiestDay && analysis.busiestDay.date !== selectedDate &&
                      <Button variant="outline" onClick={() => {record('clinicDay'); setChosen(analysis.busiestDay!.date);}}>ดูวันที่นัดมากที่สุด</Button>}
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2 rounded-lg border bg-muted/30 p-4 text-sm">
              <p className="flex items-center gap-2 font-medium text-foreground">
                <Info className="h-4 w-4 text-primary" aria-hidden="true" />
                ข้อสังเกตเพื่อการวางแผน
              </p>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                {analysis.busiestDay && (
                  <li>
                    วันที่นัดหนาแน่นที่สุด: {formatThaiDate(analysis.busiestDay.date, 'short')} (
                    {formatThaiDayFull(analysis.busiestDay.date)}) จำนวน{' '}
                    {formatNumber(analysis.busiestDay.booked)} ราย
                    {analysis.busiestDay.limit !== null
                      ? ` / กำหนด ${formatNumber(analysis.busiestDay.limit)} ราย`
                      : ''}
                  </li>
                )}
                {analysis.peakLimitDay && (
                  <li>
                    วันที่กำหนดจำนวนนัดสูงสุด: {formatThaiDate(analysis.peakLimitDay.date, 'short')}{' '}
                    กำหนด {formatNumber(analysis.peakLimitDay.limit)} ราย นัดแล้ว{' '}
                    {formatNumber(analysis.peakLimitDay.booked)} ราย
                  </li>
                )}
                {analysis.daysOver > 0 && (
                  <li className="text-red-700">
                    มี {formatNumber(analysis.daysOver)} วันที่นัดเกินกำหนด ควรพิจารณาเลื่อนหรือกระจายนัดไปวันอื่น
                  </li>
                )}
                {analysis.daysNoLimit > 0 && (
                  <li className="text-amber-700">
                    มี {formatNumber(analysis.daysNoLimit)} วันที่ไม่มีกำหนดจำนวนนัดในระบบ (oapp_limit) จึงเทียบโหลดไม่ได้
                  </li>
                )}
                {analysis.daysUnder > 0 && (
                  <li className="text-emerald-700">
                    มี {formatNumber(analysis.daysUnder)} วันที่ยังมีที่ว่าง สามารถรองรับนัดเพิ่มได้
                  </li>
                )}
              </ul>
            </div>
          </>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="secondary">{formatNumber(analysis.daysWithData)} วันที่มีข้อมูล</Badge>
          <span>ข้อมูลอัปเดตจาก HOSxP แบบอ่านอย่างเดียว</span>
        </div>
      </CardContent>
    </Card>
  );
}

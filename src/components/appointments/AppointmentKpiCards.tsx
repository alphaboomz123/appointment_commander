import { CalendarCheck, CalendarRange, TrendingUp, ArrowDownToLine, ArrowUpToLine, Eye } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { AppointmentSummary } from '@/services/appointmentService';
import {
  formatNumber,
  formatThaiDate,
  formatThaiDayFull,
} from '@/utils/appointmentUtils';

interface AppointmentKpiCardsProps {
  summary: AppointmentSummary;
  loading?: boolean;
  error?: string | null;
  /**
   * True when the summary queries failed. The page owns the alert and retry;
   * the cards then show unknown values instead of zeros, which would claim
   * the hospital simply had no appointments.
   */
  loadFailed?: boolean;
}

const LOAD_FAILED_HINT = 'โหลดข้อมูลไม่สำเร็จ';

interface KpiCardProps {
  icon: LucideIcon;
  label: string;
  value: string;
  hint?: string;
  toneClass?: string;
}

function KpiCard({ icon: Icon, label, value, hint, toneClass }: KpiCardProps) {
  return (
    <Card className="overflow-hidden border-t-4 border-t-primary/60 transition-shadow hover:shadow-md">
      <CardContent className="flex items-start gap-3 p-4 sm:p-5">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${toneClass ?? 'bg-primary/10 text-primary'}`}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-muted-foreground">{label}</p>
          <p className="truncate text-2xl font-bold tabular-nums text-foreground sm:text-3xl">{value}</p>
          {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

export function AppointmentKpiCards({
  summary,
  loading = false,
  error = null,
  loadFailed = false,
}: AppointmentKpiCardsProps) {
  const unavailable = loadFailed && !loading;

  return (
    <section aria-label="สรุปภาพรวมการนัดหมาย" className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-foreground">สรุปภาพรวม</h2>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600">
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          อ่านอย่างเดียว — ไม่สามารถแก้ไขนัดได้
        </span>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {loading ? (
          Array.from({ length: 4 }).map((_, index) => (
            <Card key={index}>
              <CardContent className="flex items-start gap-3 p-4 sm:p-5">
                <Skeleton className="h-10 w-10 rounded-lg" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-6 w-16" />
                </div>
              </CardContent>
            </Card>
          ))
        ) : (
          <>
            <KpiCard
              icon={CalendarCheck}
              label="จำนวนนัดหมายทั้งหมด"
              value={unavailable ? '—' : formatNumber(summary.total)}
              hint={
                unavailable
                  ? LOAD_FAILED_HINT
                  : summary.hasData
                    ? `ในช่วง ${formatNumber(summary.daysInRange)} วัน`
                    : 'ไม่มีข้อมูลในช่วงที่เลือก'
              }
            />
            <KpiCard
              icon={TrendingUp}
              label="เฉลี่ยต่อวัน"
              value={unavailable || !summary.hasData ? '—' : formatNumber(summary.avgPerDay)}
              hint={unavailable ? LOAD_FAILED_HINT : 'นัดหมายต่อวัน (เฉลี่ยจากจำนวนวันในช่วง)'}
            />
            <KpiCard
              icon={ArrowUpToLine}
              label="วันที่นัดหนาแน่นที่สุด"
              value={unavailable || !summary.peakDay ? '—' : formatNumber(summary.peakDay.count)}
              hint={
                unavailable
                  ? LOAD_FAILED_HINT
                  : summary.peakDay
                    ? `${formatThaiDate(summary.peakDay.date, 'short')} (${formatThaiDayFull(summary.peakDay.date)})`
                    : 'ยังไม่มีข้อมูล'
              }
              toneClass="bg-red-50 text-red-600"
            />
            <KpiCard
              icon={ArrowDownToLine}
              label="วันที่นัดน้อยที่สุด"
              value={unavailable || !summary.quietDay ? '—' : formatNumber(summary.quietDay.count)}
              hint={
                unavailable
                  ? LOAD_FAILED_HINT
                  : summary.quietDay
                    ? formatThaiDate(summary.quietDay.date, 'short')
                    : 'ยังไม่มีข้อมูล'
              }
              toneClass="bg-emerald-50 text-emerald-600"
            />
          </>
        )}
      </div>
      {!loading && !summary.hasData && !unavailable && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <CalendarRange className="h-4 w-4" aria-hidden="true" />
          ลองขยายช่วงวันที่ หรือล้างตัวกรองเพื่อดูข้อมูลนัดหมายเพิ่มเติม
        </p>
      )}
    </section>
  );
}

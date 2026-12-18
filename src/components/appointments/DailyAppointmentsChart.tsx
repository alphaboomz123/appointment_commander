import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { clickedEntryString } from '@/components/appointments/rechartsEntry';
import type { DailyCount } from '@/services/appointmentService';
import {
  formatNumber,
  formatThaiDate,
  formatThaiDayLabel,
  formatThaiDayFull,
} from '@/utils/appointmentUtils';

interface DailyAppointmentsChartProps {
  data: DailyCount[];
  loading?: boolean;
  selectedDate?: string | null;
  onDayClick?: (date: string) => void;
}

const BAR_NORMAL = 'hsl(var(--chart-2))';
const BAR_ABOVE = '#f97316';
const BAR_SELECTED = '#dc2626';

interface ChartDatum extends DailyCount {
  label: string;
  fullLabel: string;
  isAboveAverage: boolean;
  isSelected: boolean;
}

interface TooltipPayloadItem {
  payload?: ChartDatum;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadItem[];
}

function ChartTooltip({ active, payload }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0]?.payload;
  if (!datum) return null;
  return (
    <div className="rounded-md border bg-background px-3 py-2 text-xs shadow-md">
      <p className="font-medium text-foreground">{datum.fullLabel}</p>
      <p className="mt-1 text-muted-foreground">
        จำนวนนัดหมาย: <span className="font-semibold text-foreground">{formatNumber(datum.count)}</span> รายการ
      </p>
      {datum.isAboveAverage && (
        <p className="mt-0.5 text-orange-600">สูงกว่าค่าเฉลี่ย</p>
      )}
    </div>
  );
}

export function DailyAppointmentsChart({
  data,
  loading = false,
  selectedDate = null,
  onDayClick,
}: DailyAppointmentsChartProps) {
  const chartData = useMemo<ChartDatum[]>(() => {
    const total = data.reduce((acc, item) => acc + item.count, 0);
    const avg = data.length > 0 ? total / data.length : 0;
    return data.map((item) => ({
      ...item,
      label: formatThaiDayLabel(item.date),
      fullLabel: `${formatThaiDayFull(item.date)} (${formatThaiDate(item.date, 'short')})`,
      isAboveAverage: item.count > avg && item.count > 0,
      isSelected: selectedDate === item.date,
    }));
  }, [data, selectedDate]);

  const average = useMemo(() => {
    if (data.length === 0) return 0;
    return data.reduce((acc, item) => acc + item.count, 0) / data.length;
  }, [data]);

  const hasData = data.some((item) => item.count > 0);

  return (
    <Card className="h-full">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">จำนวนนัดหมายรายวัน</CardTitle>
        <p className="text-xs text-muted-foreground">
          คลิกแท่งกราฟเพื่อกรองตารางเฉพาะวันนั้น (เส้นประคือค่าเฉลี่ยต่อวัน{hasData ? ` ${formatNumber(Math.round(average * 10) / 10)} รายการ` : ''})
        </p>
        {/* Chart bars are pointer-only, so name the keyboard equivalent. */}
        <p className="text-xs text-muted-foreground">
          หากใช้คีย์บอร์ด: ตั้งวันที่เริ่มต้นและวันที่สิ้นสุดเป็นวันเดียวกันเพื่อดูรายการของวันนั้น
        </p>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : !hasData ? (
          <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center">
            <p className="text-sm font-medium text-muted-foreground">
              ยังไม่มีข้อมูลนัดหมายในช่วงที่เลือก
            </p>
            <p className="text-xs text-muted-foreground">
              ลองเลือกช่วงวันที่อื่น หรือล้างตัวกรอง
            </p>
          </div>
        ) : (
          // Below 640px wide the plot would squeeze a month into hairline bars
          // that cannot be read or tapped, so it keeps a minimum width and
          // scrolls inside this wrapper (like the table) instead of widening
          // the page. Wider cards are unaffected.
          <div className="overflow-x-auto pb-1">
            <div
              className="h-64 w-full min-w-[640px]"
              role="img"
              aria-label="กราฟแท่งแสดงจำนวนนัดหมายรายวัน"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  // The right margin reserves room for the average-line label,
                  // which sits outside the plot so no bar can ever overlap it.
                  margin={{ top: 12, right: 84, left: 0, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11 }}
                    interval="preserveStartEnd"
                    minTickGap={16}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11 }}
                    width={44}
                    tickFormatter={(value: number) => formatNumber(value)}
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <ReferenceLine
                    y={average}
                    stroke="#64748b"
                    strokeDasharray="4 4"
                    label={{
                      value: `เฉลี่ย ${formatNumber(Math.round(average * 10) / 10)}`,
                      position: 'right',
                      fontSize: 11,
                      fill: '#64748b',
                    }}
                  />
                  <Bar
                    dataKey="count"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                    onClick={(entry: unknown) => {
                      const date = clickedEntryString(entry, 'date');
                      if (onDayClick && date) {
                        onDayClick(date);
                      }
                    }}
                    className={onDayClick ? 'cursor-pointer' : undefined}
                  >
                    {chartData.map((entry) => (
                      <Cell
                        key={entry.date}
                        fill={
                          entry.isSelected
                            ? BAR_SELECTED
                            : entry.isAboveAverage
                              ? BAR_ABOVE
                              : BAR_NORMAL
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: BAR_NORMAL }} />
            ปกติ
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: BAR_ABOVE }} />
            สูงกว่าค่าเฉลี่ย
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: BAR_SELECTED }} />
            วันที่กำลังดูอยู่
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { clickedEntryNumber } from '@/components/appointments/rechartsEntry';
import type { HourCount, TimeSlotCount } from '@/services/appointmentService';
import { formatNumber, deriveTimeSlots } from '@/utils/appointmentUtils';

interface TimeSlotChartProps {
  hourCounts: HourCount[];
  timeSlots?: TimeSlotCount[];
  loading?: boolean;
  selectedHour?: number | null;
  onHourClick?: (hour: number | null) => void;
}

interface HourDatum {
  hour: number;
  label: string;
  count: number;
  isSelected: boolean;
}

interface TooltipPayloadItem {
  payload?: HourDatum;
}

function ChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0]?.payload;
  if (!datum) return null;
  return (
    <div className="rounded-md border bg-background px-3 py-2 text-xs shadow-md">
      <p className="font-medium text-foreground">
        เวลา {String(datum.hour).padStart(2, '0')}:00–{String(datum.hour).padStart(2, '0')}:59 น.
      </p>
      <p className="mt-1 text-muted-foreground">
        จำนวนนัดหมาย: <span className="font-semibold text-foreground">{formatNumber(datum.count)}</span> รายการ
      </p>
    </div>
  );
}

export function TimeSlotChart({
  hourCounts,
  timeSlots,
  loading = false,
  selectedHour = null,
  onHourClick,
}: TimeSlotChartProps) {
  const slots = useMemo(
    () => timeSlots ?? deriveTimeSlots(hourCounts),
    [timeSlots, hourCounts],
  );
  const totalWithTime = useMemo(
    () => hourCounts.reduce((acc, item) => acc + item.count, 0),
    [hourCounts],
  );
  const chartData = useMemo<HourDatum[]>(
    () =>
      [...hourCounts]
        .sort((a, b) => a.hour - b.hour)
        .map((item) => ({
          hour: item.hour,
          label: `${String(item.hour).padStart(2, '0')}:00`,
          count: item.count,
          isSelected: selectedHour === item.hour,
        })),
    [hourCounts, selectedHour],
  );
  const hasData = chartData.length > 0 && totalWithTime > 0;

  return (
    <Card className="h-full">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">จำนวนนัดหมายตามช่วงเวลา</CardTitle>
        <p className="text-xs text-muted-foreground">
          คลิกแท่งชั่วโมงเพื่อกรองตารางเฉพาะช่วงเวลานั้น (นัดที่ไม่มีระบุเวลาจะไม่ถูกนับในกราฟนี้)
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <Skeleton className="h-52 w-full" />
        ) : !hasData ? (
          <div className="flex h-52 flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center">
            <p className="text-sm font-medium text-muted-foreground">
              ไม่มีข้อมูลเวลานัดหมายในช่วงที่เลือก
            </p>
            <p className="text-xs text-muted-foreground">
              ลองเลือกช่วงวันที่อื่น หรือล้างตัวกรอง
            </p>
          </div>
        ) : (
          // Keeps hour labels legible and bars tappable on a phone: the plot
          // has a minimum width and scrolls inside this wrapper rather than
          // widening the page. Wider cards are unaffected.
          <div className="overflow-x-auto pb-1">
            <div
              className="h-52 w-full min-w-[560px]"
              role="img"
              aria-label="กราฟแท่งแสดงจำนวนนัดหมายรายชั่วโมง"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  {/* Label every bar while they fit; thin out beyond that so
                      the hour labels never overprint each other. */}
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11 }}
                    interval={chartData.length > 16 ? 'preserveStartEnd' : 0}
                    minTickGap={24}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11 }}
                    width={44}
                    tickFormatter={(value: number) => formatNumber(value)}
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar
                    dataKey="count"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={40}
                    onClick={(entry: unknown) => {
                      const hour = clickedEntryNumber(entry, 'hour');
                      if (onHourClick && hour !== null) {
                        onHourClick(selectedHour === hour ? null : hour);
                      }
                    }}
                    className={onHourClick ? 'cursor-pointer' : undefined}
                  >
                    {chartData.map((entry) => (
                      <Cell
                        key={entry.hour}
                        fill={entry.isSelected ? '#dc2626' : 'hsl(var(--chart-1))'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {slots.map((slot) => (
            <div
              key={slot.slot}
              className="rounded-lg border bg-muted/30 px-3 py-2"
            >
              <p className="text-xs text-muted-foreground">{slot.label}</p>
              <p className="text-lg font-semibold text-foreground">
                {formatNumber(slot.count)}
              </p>
              <p className="text-xs text-muted-foreground">
                {totalWithTime > 0
                  ? `${((slot.count / totalWithTime) * 100).toFixed(1)}% ของที่มีเวลาระบุ`
                  : '—'}
              </p>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

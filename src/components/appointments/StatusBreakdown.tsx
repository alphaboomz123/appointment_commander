import { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import type { StatusCount } from '@/services/appointmentService';
import {
  formatNumber,
  formatPercent,
  statusBadgeMeta,
} from '@/utils/appointmentUtils';

interface StatusBreakdownProps {
  statusCounts: StatusCount[];
  total?: number;
  loading?: boolean;
}

export function StatusBreakdown({
  statusCounts,
  total,
  loading = false,
}: StatusBreakdownProps) {
  const sum = useMemo(
    () => statusCounts.reduce((acc, item) => acc + item.count, 0),
    [statusCounts],
  );
  const denominator = total !== undefined && total > 0 ? total : sum;
  const hasData = sum > 0;

  return (
    <Card className="h-full">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">สถานะการนัดหมาย</CardTitle>
        <p className="text-xs text-muted-foreground">
          สัดส่วนสถานะของนัดหมายที่ตรงกับตัวกรอง
        </p>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-10 w-full" />
            ))}
          </div>
        ) : !hasData ? (
          <div className="flex h-40 flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center">
            <p className="text-sm font-medium text-muted-foreground">
              ยังไม่มีข้อมูลสถานะนัดหมาย
            </p>
            <p className="text-xs text-muted-foreground">
              ลองเลือกช่วงวันที่อื่น หรือล้างตัวกรอง
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {statusCounts.map((item) => {
              const meta = statusBadgeMeta(item.statusId, item.statusName);
              const percent = denominator > 0 ? (item.count / denominator) * 100 : 0;
              return (
                <li key={item.statusId} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Badge
                      variant="outline"
                      className={`${meta.className} hover:${meta.className}`}
                    >
                      {meta.label}
                    </Badge>
                    <span className="text-sm text-foreground">
                      <span className="font-semibold">{formatNumber(item.count)}</span>{' '}
                      <span className="text-muted-foreground">
                        ({formatPercent(item.count, denominator)})
                      </span>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full ${
                        meta.tone === 'success'
                          ? 'bg-emerald-500'
                          : meta.tone === 'danger'
                            ? 'bg-red-500'
                            : meta.tone === 'warning'
                              ? 'bg-amber-400'
                              : 'bg-slate-400'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

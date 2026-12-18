import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type {
  AppointmentRow,
  AppointmentSort,
  AppointmentSortKey,
} from '@/services/appointmentService';
import {
  formatNumber,
  formatThaiDate,
  formatTime,
  statusBadgeMeta,
} from '@/utils/appointmentUtils';

interface AppointmentTableProps {
  rows: AppointmentRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  sort: AppointmentSort | null;
  loading?: boolean;
  error?: string | null;
  /**
   * True when the list request failed. The page owns the alert and retry; the
   * table then explains its own emptiness instead of claiming that nothing
   * matched the filters.
   */
  loadFailed?: boolean;
  drillDownDate?: string | null;
  drillDownHour?: number | null;
  onSortChange: (key: AppointmentSortKey) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onClearDrillDown?: () => void;
  onRetry?: () => void;
  toolbar?: React.ReactNode;
}

interface ColumnDef {
  key: AppointmentSortKey | null;
  label: string;
  className?: string;
}

const COLUMNS: ColumnDef[] = [
  { key: 'hn', label: 'HN' },
  { key: null, label: 'ชื่อผู้ป่วย' },
  { key: 'nextdate', label: 'วันนัด' },
  { key: 'nexttime', label: 'เวลานัด' },
  { key: 'clinicName', label: 'คลินิก' },
  { key: 'doctorName', label: 'แพทย์' },
  { key: 'statusName', label: 'สถานะนัด' },
];

const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

function SortIcon({ active, direction }: { active: boolean; direction: 'asc' | 'desc' }) {
  if (!active) return <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />;
  return direction === 'asc' ? (
    <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
  ) : (
    <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
  );
}

export function AppointmentTable({
  rows,
  total,
  page,
  pageSize,
  totalPages,
  sort,
  loading = false,
  error = null,
  loadFailed = false,
  drillDownDate = null,
  drillDownHour = null,
  onSortChange,
  onPageChange,
  onPageSizeChange,
  onClearDrillDown,
  onRetry,
  toolbar,
}: AppointmentTableProps) {
  const hasDrillDown = Boolean(drillDownDate) || (drillDownHour !== null && drillDownHour !== undefined);
  const countLabel = loading
    ? 'กำลังโหลดข้อมูล...'
    : loadFailed
      ? 'โหลดรายการไม่สำเร็จ'
      : `พบทั้งหมด ${formatNumber(total)} รายการ`;

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-base">รายการนัดหมาย</CardTitle>
          <p className="mt-1 text-xs text-muted-foreground" aria-live="polite">
            {countLabel}
          </p>
        </div>
        {toolbar && <div className="flex flex-wrap items-center gap-2">{toolbar}</div>}
      </CardHeader>
      <CardContent className="space-y-3">
        {hasDrillDown && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">กำลังกรองเจาะลึก:</span>
            {drillDownDate && (
              <Badge variant="secondary" className="gap-1">
                วันที่ {formatThaiDate(drillDownDate, 'short')}
              </Badge>
            )}
            {drillDownHour !== null && drillDownHour !== undefined && (
              <Badge variant="secondary" className="gap-1">
                เวลา {String(drillDownHour).padStart(2, '0')}:00–{String(drillDownHour).padStart(2, '0')}:59 น.
              </Badge>
            )}
            {onClearDrillDown && (
              <Button type="button" variant="ghost" size="sm" onClick={onClearDrillDown}>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                ล้างการเจาะลึก
              </Button>
            )}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            <span>{error}</span>
            {onRetry && (
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                ลองใหม่อีกครั้ง
              </Button>
            )}
          </div>
        )}

        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                {COLUMNS.map((column) => {
                  const isSortable = column.key !== null;
                  const active = sort?.key === column.key;
                  const ariaSort = active
                    ? sort?.direction === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none';
                  return (
                    <TableHead
                      key={column.label}
                      scope="col"
                      aria-sort={isSortable ? ariaSort : undefined}
                      className="whitespace-nowrap"
                    >
                      {isSortable && column.key ? (
                        <button
                          type="button"
                          onClick={() => onSortChange(column.key as AppointmentSortKey)}
                          className="inline-flex items-center gap-1.5 rounded px-1 py-0.5 text-left font-medium hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                          title="คลิกเพื่อเรียงลำดับ"
                        >
                          {column.label}
                          <SortIcon active={active} direction={sort?.direction ?? 'asc'} />
                        </button>
                      ) : (
                        column.label
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                Array.from({ length: 6 }).map((_, rowIndex) => (
                  <TableRow key={rowIndex}>
                    {COLUMNS.map((column) => (
                      <TableCell key={column.label}>
                        <Skeleton className="h-4 w-full min-w-[60px]" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : loadFailed ? (
                <TableRow>
                  <TableCell colSpan={COLUMNS.length} className="py-10 text-center">
                    <p className="text-sm font-medium text-foreground">
                      ไม่สามารถแสดงรายการนัดหมายได้
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      ข้อมูลไม่ได้โหลดสำเร็จ กรุณากด &quot;ลองใหม่อีกครั้ง&quot; ในข้อความแจ้งเตือนด้านบน
                    </p>
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={COLUMNS.length} className="py-10 text-center">
                    <p className="text-sm font-medium text-foreground">
                      ไม่พบรายการนัดหมายตามตัวกรองที่เลือก
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      ลองขยายช่วงวันที่ เปลี่ยนตัวกรอง หรือกดล้างตัวกรอง
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => {
                  const meta = statusBadgeMeta(row.statusId, row.statusName);
                  return (
                    <TableRow key={row.oappId} className="hover:bg-muted/50">
                      <TableCell className="font-mono text-xs whitespace-nowrap">{row.hn || '—'}</TableCell>
                      <TableCell className="min-w-[140px]">{row.patientName}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatThaiDate(row.nextdate, 'short')}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{formatTime(row.nexttime)}</TableCell>
                      <TableCell className="min-w-[120px]">
                        <span className="block">{row.clinicName}</span>
                        {row.clinicCode && row.clinicName !== row.clinicCode && (
                          <span className="block text-xs text-muted-foreground">{row.clinicCode}</span>
                        )}
                      </TableCell>
                      <TableCell className="min-w-[110px]">
                        <span className="block">{row.doctorName}</span>
                        {row.doctorCode && row.doctorName !== row.doctorCode && (
                          <span className="block text-xs text-muted-foreground">{row.doctorCode}</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={`${meta.className} whitespace-nowrap`}
                        >
                          {meta.label}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <label htmlFor="appointment-page-size">รายการต่อหน้า</label>
            <select
              id="appointment-page-size"
              value={pageSize}
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
              disabled={loading}
              className="h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">
              หน้า {page} / {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onPageChange(page - 1)}
              disabled={loading || page <= 1}
              aria-label="หน้าก่อนหน้า"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              ก่อนหน้า
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onPageChange(page + 1)}
              disabled={loading || page >= totalPages}
              aria-label="หน้าถัดไป"
            >
              ถัดไป
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

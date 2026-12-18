import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MAX_EXPORT_ROWS } from '@/services/appointmentService';
import { formatNumber } from '@/utils/appointmentUtils';

interface ExportExcelButtonProps {
  disabled?: boolean;
  exporting?: boolean;
  exportError?: string | null;
  total?: number;
  truncated?: boolean;
  /** True when the list request failed, so "no data" would be the wrong reason. */
  loadFailed?: boolean;
  onExport: () => void | Promise<unknown>;
}

export function ExportExcelButton({
  disabled = false,
  exporting = false,
  exportError = null,
  total = 0,
  truncated = false,
  loadFailed = false,
  onExport,
}: ExportExcelButtonProps) {
  const hasNoData = total <= 0;
  const isDisabled = disabled || exporting || hasNoData;

  const hint = (): string | null => {
    if (exporting) return null;
    if (loadFailed && hasNoData) return 'โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่ก่อนส่งออก';
    if (hasNoData) return 'ไม่มีข้อมูลให้ส่งออก';
    return `ส่งออกสูงสุด ${formatNumber(MAX_EXPORT_ROWS)} รายการ`;
  };

  const hintText = hint();
  const title = ((): string => {
    if (loadFailed && hasNoData) return 'โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่ก่อนส่งออก';
    if (hasNoData) return 'ไม่มีข้อมูลให้ส่งออก';
    return 'ส่งออกข้อมูลนัดหมายเป็นไฟล์ Excel';
  })();

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <Button
        type="button"
        onClick={() => {
          void onExport();
        }}
        disabled={isDisabled}
        title={title}
        className="gap-2"
      >
        {exporting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            กำลังสร้างไฟล์...
          </>
        ) : (
          <>
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            ส่งออก Excel
          </>
        )}
      </Button>
      {hintText && <span className="text-xs text-muted-foreground">{hintText}</span>}
      {truncated && !exporting && (
        <span role="status" className="text-xs text-amber-700">
          มีข้อมูลมากกว่าขีดจำกัด ระบบส่งออกเฉพาะ {formatNumber(MAX_EXPORT_ROWS)} รายการแรก
        </span>
      )}
      {exportError && (
        <span role="alert" className="max-w-xs text-xs text-red-700">
          {exportError}
        </span>
      )}
    </div>
  );
}

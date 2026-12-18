import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ExportExcelButton } from '@/components/appointments/ExportExcelButton';

describe('ExportExcelButton', () => {
  it('is disabled with hint when there is no data', () => {
    render(<ExportExcelButton total={0} onExport={vi.fn()} />);
    expect(screen.getByRole('button', { name: /ส่งออก Excel/ })).toBeDisabled();
    expect(screen.getByText('ไม่มีข้อมูลให้ส่งออก')).toBeInTheDocument();
  });

  it('invokes onExport when enabled', () => {
    const onExport = vi.fn();
    render(<ExportExcelButton total={10} onExport={onExport} />);
    fireEvent.click(screen.getByRole('button', { name: /ส่งออก Excel/ }));
    expect(onExport).toHaveBeenCalledTimes(1);
  });

  it('shows loading label while exporting', () => {
    render(<ExportExcelButton total={10} exporting onExport={vi.fn()} />);
    expect(screen.getByRole('button', { name: /กำลังสร้างไฟล์/ })).toBeDisabled();
  });

  it('shows error and truncation messages', () => {
    render(
      <ExportExcelButton
        total={10}
        truncated
        exportError="ส่งออกไม่สำเร็จ"
        onExport={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('ส่งออกไม่สำเร็จ');
    expect(screen.getByRole('status')).toHaveTextContent(/10,000 รายการแรก/);
  });

  it('does not claim "no data" when the list failed to load', () => {
    render(<ExportExcelButton total={0} loadFailed onExport={vi.fn()} />);
    expect(screen.getByRole('button', { name: /ส่งออก Excel/ })).toBeDisabled();
    expect(screen.queryByText('ไม่มีข้อมูลให้ส่งออก')).not.toBeInTheDocument();
    expect(screen.getByText(/โหลดข้อมูลไม่สำเร็จ/)).toBeInTheDocument();
  });

  it('reads the export cap from the single service constant, not a literal', async () => {
    // Guards against the UI limit drifting from the limit actually enforced.
    const { MAX_EXPORT_ROWS } = await import('@/services/appointmentService');
    render(
      <ExportExcelButton total={MAX_EXPORT_ROWS + 5} truncated onExport={vi.fn()} />,
    );
    expect(screen.getByText(`ส่งออกสูงสุด ${MAX_EXPORT_ROWS.toLocaleString('en-US')} รายการ`)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      `ระบบส่งออกเฉพาะ ${MAX_EXPORT_ROWS.toLocaleString('en-US')} รายการแรก`,
    );
  });
});

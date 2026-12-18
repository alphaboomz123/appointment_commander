import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { AppointmentTable } from '@/components/appointments/AppointmentTable';
import type { AppointmentRow } from '@/services/appointmentService';

const rows: AppointmentRow[] = [
  {
    oappId: 1,
    hn: '0012345',
    patientName: 'นาย [MASKED] [MASKED]',
    nextdate: '2026-12-17',
    nexttime: '08:00',
    clinicCode: '010',
    clinicName: 'รังสีวิทยา',
    depcode: '037',
    departmentName: '037 ห้องตรวจสุขใจ',
    doctorCode: '0075',
    doctorName: '0075',
    statusId: 2,
    statusName: 'มารับบริการแล้ว',
  },
  {
    oappId: 2,
    hn: '0099999',
    patientName: 'นาง [MASKED] [MASKED]',
    nextdate: '2026-12-18',
    nexttime: null,
    clinicCode: '011',
    clinicName: '011',
    depcode: '010',
    departmentName: '010 จุดซักประวัติ',
    doctorCode: '1116',
    doctorName: '1116',
    statusId: 3,
    statusName: 'ไม่มาตามนัด',
  },
];

function renderTable(overrides: Partial<React.ComponentProps<typeof AppointmentTable>> = {}) {
  const props: React.ComponentProps<typeof AppointmentTable> = {
    rows,
    total: 120,
    page: 1,
    pageSize: 50,
    totalPages: 3,
    sort: null,
    onSortChange: vi.fn(),
    onPageChange: vi.fn(),
    onPageSizeChange: vi.fn(),
    ...overrides,
  };
  return { ...render(<AppointmentTable {...props} />), props };
}

describe('AppointmentTable', () => {
  it('renders all required columns with Thai dates, times, and status badges', () => {
    renderTable();
    expect(screen.getByRole('columnheader', { name: 'HN' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'ชื่อผู้ป่วย' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'วันนัด' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'เวลานัด' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'คลินิก' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'แพทย์' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'สถานะนัด' })).toBeInTheDocument();

    expect(screen.getByText('0012345')).toBeInTheDocument();
    expect(screen.getByText('17 ธ.ค. 2569')).toBeInTheDocument();
    expect(screen.getByText('18 ธ.ค. 2569')).toBeInTheDocument();
    expect(screen.getByText('08:00')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(screen.getByText('มารับบริการแล้ว')).toBeInTheDocument();
    expect(screen.getByText('ไม่มาตามนัด')).toBeInTheDocument();
    expect(screen.getByText(/พบทั้งหมด 120 รายการ/)).toBeInTheDocument();
  });

  it('emits sort changes and updates aria-sort', () => {
    const onSortChange = vi.fn();
    const { rerender } = renderTable({ onSortChange });
    fireEvent.click(screen.getByRole('button', { name: /วันนัด/ }));
    expect(onSortChange).toHaveBeenCalledWith('nextdate');

    rerender(
      <AppointmentTable
        rows={rows}
        total={120}
        page={1}
        pageSize={50}
        totalPages={3}
        sort={{ key: 'nextdate', direction: 'asc' }}
        onSortChange={onSortChange}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
      />,
    );
    const header = screen.getByRole('columnheader', { name: /วันนัด/ });
    expect(header).toHaveAttribute('aria-sort', 'ascending');
  });

  it('handles pagination callbacks and boundary disabled states', () => {
    const onPageChange = vi.fn();
    const onPageSizeChange = vi.fn();
    const { rerender } = renderTable({ onPageChange, onPageSizeChange, page: 1, totalPages: 3 });
    expect(screen.getByLabelText('หน้าก่อนหน้า')).toBeDisabled();
    expect(screen.getByLabelText('หน้าถัดไป')).not.toBeDisabled();
    fireEvent.click(screen.getByLabelText('หน้าถัดไป'));
    expect(onPageChange).toHaveBeenCalledWith(2);
    fireEvent.change(screen.getByLabelText('รายการต่อหน้า'), { target: { value: '100' } });
    expect(onPageSizeChange).toHaveBeenCalledWith(100);

    rerender(
      <AppointmentTable
        rows={rows}
        total={120}
        page={3}
        pageSize={50}
        totalPages={3}
        sort={null}
        onSortChange={vi.fn()}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />,
    );
    expect(screen.getByLabelText('หน้าถัดไป')).toBeDisabled();
    expect(screen.getByLabelText('หน้าก่อนหน้า')).not.toBeDisabled();
  });

  it('shows loading skeletons and empty state guidance', () => {
    const { rerender } = renderTable({ loading: true });
    expect(screen.getByText('กำลังโหลดข้อมูล...')).toBeInTheDocument();
    expect(screen.queryByText('0012345')).not.toBeInTheDocument();

    rerender(
      <AppointmentTable
        rows={[]}
        total={0}
        page={1}
        pageSize={50}
        totalPages={1}
        sort={null}
        onSortChange={vi.fn()}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
      />,
    );
    expect(screen.getByText('ไม่พบรายการนัดหมายตามตัวกรองที่เลือก')).toBeInTheDocument();
    expect(screen.getByText(/ลองขยายช่วงวันที่/)).toBeInTheDocument();
  });

  it('shows drill-down chips and clears them', () => {
    const onClearDrillDown = vi.fn();
    renderTable({
      drillDownDate: '2026-12-17',
      drillDownHour: 8,
      onClearDrillDown,
    });
    expect(screen.getByText(/วันที่ 17 ธ.ค. 2569/)).toBeInTheDocument();
    expect(screen.getByText(/08:00–08:59 น./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /ล้างการเจาะลึก/ }));
    expect(onClearDrillDown).toHaveBeenCalledTimes(1);
  });

  it('shows row error with retry', () => {
    const onRetry = vi.fn();
    renderTable({ error: 'โหลดข้อมูลไม่สำเร็จ', onRetry });
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('โหลดข้อมูลไม่สำเร็จ')).toBeInTheDocument();
    fireEvent.click(within(alert).getByRole('button', { name: 'ลองใหม่อีกครั้ง' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('explains a failed load instead of claiming nothing matched', () => {
    // "No appointments match your filters" would be false here: the request
    // failed. The page owns the alert/retry; the table must not contradict it.
    renderTable({ rows: [], total: 0, totalPages: 1, loadFailed: true });
    expect(screen.getByText('ไม่สามารถแสดงรายการนัดหมายได้')).toBeInTheDocument();
    expect(screen.queryByText('ไม่พบรายการนัดหมายตามตัวกรองที่เลือก')).not.toBeInTheDocument();
    expect(screen.queryByText(/พบทั้งหมด 0 รายการ/)).not.toBeInTheDocument();
    expect(screen.getByText(/โหลดรายการไม่สำเร็จ/)).toBeInTheDocument();
  });

  it('takes loading precedence over a previous failure while retrying', () => {
    renderTable({ rows: [], total: 0, totalPages: 1, loadFailed: true, loading: true });
    expect(screen.getByText('กำลังโหลดข้อมูล...')).toBeInTheDocument();
    expect(screen.queryByText('ไม่สามารถแสดงรายการนัดหมายได้')).not.toBeInTheDocument();
  });
});

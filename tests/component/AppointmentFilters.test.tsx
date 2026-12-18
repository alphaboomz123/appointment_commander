import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { AppointmentFilters } from '@/components/appointments/AppointmentFilters';
import type { AppointmentFilters as Filters, AppointmentOptions } from '@/services/appointmentService';

const filters: Filters = {
  startDate: '2026-12-17',
  endDate: '2026-12-31',
  doctorCode: '',
  depcode: '',
  clinicCode: '',
  statusId: null,
  search: '',
};

const options: AppointmentOptions = {
  doctors: [{ code: '0075', name: '0075' }],
  clinics: [{ code: '010', name: 'รังสีวิทยา' }],
  departments: [{ code: '037', name: '037 ห้องตรวจสุขใจ' }],
  statuses: [
    { code: '1', name: 'รอให้ถึงวันนัด' },
    { code: '2', name: 'มารับบริการแล้ว' },
  ],
};

describe('AppointmentFilters', () => {
  it('applies a complete date range in one change across the year boundary', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 11, 31, 8));
      const onChange = vi.fn();
      render(<AppointmentFilters filters={filters} options={options} onChange={onChange} onClear={vi.fn()} />);
      for (const [name, startDate, endDate] of [
        ['วันนี้', '2026-12-31', '2026-12-31'],
        ['พรุ่งนี้', '2027-01-01', '2027-01-01'],
        ['7 วันนับจากวันนี้', '2026-12-31', '2027-01-06'],
        ['เดือนนี้', '2026-12-01', '2026-12-31'],
      ]) {
        fireEvent.click(screen.getByRole('button', { name }));
        expect(onChange).toHaveBeenLastCalledWith({ startDate, endDate });
      }
      expect(onChange).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders Thai labels, date inputs, and option lists', () => {
    render(
      <AppointmentFilters filters={filters} options={options} onChange={vi.fn()} onClear={vi.fn()} />,
    );
    expect(screen.getByLabelText('วันที่เริ่มต้น')).toHaveValue('2026-12-17');
    expect(screen.getByLabelText('วันที่สิ้นสุด')).toHaveValue('2026-12-31');
    expect(screen.getByLabelText('แพทย์')).toBeInTheDocument();
    expect(screen.getByLabelText('จุดซัก/จุดบริการ')).toBeInTheDocument();
    expect(screen.getByLabelText('คลินิก')).toBeInTheDocument();
    expect(screen.getByLabelText('สถานะนัด')).toBeInTheDocument();
    expect(screen.getByLabelText(/ค้นหา/)).toBeInTheDocument();
    expect(screen.getByText('รังสีวิทยา')).toBeInTheDocument();
    expect(screen.getByText('มารับบริการแล้ว')).toBeInTheDocument();
  });

  it('emits onChange for each filter control', () => {
    const onChange = vi.fn();
    render(
      <AppointmentFilters filters={filters} options={options} onChange={onChange} onClear={vi.fn()} />,
    );

    fireEvent.change(screen.getByLabelText('วันที่เริ่มต้น'), { target: { value: '2026-12-01' } });
    expect(onChange).toHaveBeenLastCalledWith({ startDate: '2026-12-01' });

    fireEvent.change(screen.getByLabelText('วันที่สิ้นสุด'), { target: { value: '2026-12-20' } });
    expect(onChange).toHaveBeenLastCalledWith({ endDate: '2026-12-20' });

    fireEvent.change(screen.getByLabelText('แพทย์'), { target: { value: '0075' } });
    expect(onChange).toHaveBeenLastCalledWith({ doctorCode: '0075' });

    fireEvent.change(screen.getByLabelText('จุดซัก/จุดบริการ'), { target: { value: '037' } });
    expect(onChange).toHaveBeenLastCalledWith({ depcode: '037' });

    fireEvent.change(screen.getByLabelText('คลินิก'), { target: { value: '010' } });
    expect(onChange).toHaveBeenLastCalledWith({ clinicCode: '010' });

    fireEvent.change(screen.getByLabelText('สถานะนัด'), { target: { value: '2' } });
    expect(onChange).toHaveBeenLastCalledWith({ statusId: 2 });

    fireEvent.change(screen.getByLabelText('สถานะนัด'), { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith({ statusId: null });

    fireEvent.change(screen.getByLabelText(/ค้นหา/), { target: { value: 'HN001' } });
    expect(onChange).toHaveBeenLastCalledWith({ search: 'HN001' });
  });

  it('calls onClear when the clear button is clicked', () => {
    const onClear = vi.fn();
    render(
      <AppointmentFilters filters={filters} options={options} onChange={vi.fn()} onClear={onClear} />,
    );
    fireEvent.click(screen.getByRole('button', { name: /ล้างตัวกรอง/ }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('shows validation and options errors and loading hint', () => {
    const { rerender } = render(
      <AppointmentFilters
        filters={filters}
        options={options}
        validationError="วันที่เริ่มต้นต้องอยู่ก่อนหรือเท่ากับวันที่สิ้นสุด"
        onChange={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('วันที่เริ่มต้นต้องอยู่ก่อน');

    rerender(
      <AppointmentFilters
        filters={filters}
        options={{ doctors: [], clinics: [], departments: [], statuses: [] }}
        loadingOptions
        optionsError="โหลดไม่สำเร็จ"
        onChange={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    expect(screen.getAllByText('กำลังโหลดตัวเลือก...').length).toBeGreaterThan(0);
    expect(screen.getByText(/โหลดตัวเลือกตัวกรองไม่สำเร็จ/)).toBeInTheDocument();
  });

  it('shows empty-options hint when loaded with no options', () => {
    render(
      <AppointmentFilters
        filters={filters}
        options={{ doctors: [], clinics: [], departments: [], statuses: [] }}
        loadingOptions={false}
        onChange={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    expect(screen.getAllByText('ไม่พบตัวเลือกในช่วงวันที่นี้').length).toBeGreaterThan(0);
  });

  // HOSxP: cancelled appointments (oapp_status_id >= 4) are excluded from the
  // default view because they are not live load.
  it('states that cancelled appointments are excluded and lets the user include them', () => {
    const onChange = vi.fn();
    render(
      <AppointmentFilters filters={filters} options={options} onChange={onChange} onClear={vi.fn()} />,
    );

    const status = screen.getByLabelText('สถานะนัด') as HTMLSelectElement;
    expect(status.selectedOptions[0]?.textContent).toContain('ไม่รวมนัดที่ยกเลิก');

    const includeCancelled = screen.getByRole('checkbox', {
      name: 'รวมนัดที่ยกเลิกด้วย',
    });
    expect(includeCancelled).not.toBeChecked();
    expect(includeCancelled).toBeEnabled();

    fireEvent.click(includeCancelled);
    expect(onChange).toHaveBeenLastCalledWith({ includeCancelled: true });
  });

  it('reflects an active include-cancelled choice and disables it under a specific status', () => {
    render(
      <AppointmentFilters
        filters={{ ...filters, statusId: 4, includeCancelled: true }}
        options={options}
        onChange={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    const includeCancelled = screen.getByRole('checkbox', {
      name: 'รวมนัดที่ยกเลิกด้วย',
    });
    expect(includeCancelled).toBeChecked();
    expect(includeCancelled).toBeDisabled();
  });

  it('groups cancel-type statuses separately from live statuses', () => {
    render(
      <AppointmentFilters
        filters={filters}
        options={{
          ...options,
          statuses: [...options.statuses, { code: '3', name: 'ไม่มาตามนัด' }, { code: '4', name: 'ยกเลิกนัด' }],
        }}
        onChange={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    const live = screen.getByRole('group', { name: 'นัดที่ยังไม่ยกเลิก' });
    const cancelled = screen.getByRole('group', { name: 'นัดที่ยกเลิก' });
    expect(within(live).getByRole('option', { name: 'รอให้ถึงวันนัด' })).toBeInTheDocument();
    expect(within(live).getByRole('option', { name: 'ไม่มาตามนัด' })).toBeInTheDocument();
    expect(within(cancelled).getByRole('option', { name: 'ยกเลิกนัด' })).toBeInTheDocument();
  });

  it('keeps a selected code visible when it has no appointments in the current date range', () => {
    // Options are range-scoped, so a new range can drop the selected code. The
    // control must keep showing it, or the table is filtered invisibly.
    render(
      <AppointmentFilters
        filters={{ ...filters, doctorCode: '9999', clinicCode: '8888', depcode: '7777' }}
        options={options}
        onChange={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    for (const label of ['แพทย์', 'คลินิก', 'จุดซัก/จุดบริการ']) {
      const select = screen.getByLabelText(label) as HTMLSelectElement;
      expect(select.selectedOptions).toHaveLength(1);
      expect(select.selectedOptions[0]?.textContent).toContain('ไม่มีนัดในช่วงวันที่นี้');
    }
    expect((screen.getByLabelText('แพทย์') as HTMLSelectElement).value).toBe('9999');
    expect((screen.getByLabelText('คลินิก') as HTMLSelectElement).value).toBe('8888');
    expect((screen.getByLabelText('จุดซัก/จุดบริการ') as HTMLSelectElement).value).toBe('7777');
  });
});

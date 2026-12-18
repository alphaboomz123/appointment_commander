import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DoctorTodayView } from '@/components/appointments/DoctorTodayView';
import { buildCalendarMonth } from '@/utils/clinicCalendarUtils';
import type { AppointmentRow, DoctorOption } from '@/services/appointmentService';

const doctors: DoctorOption[] = [
  { code: '0075', name: '0075' },
  { code: '1116', name: '1116' },
];

const rows: AppointmentRow[] = [
  {
    oappId: 1,
    hn: '0012345',
    patientName: 'นาย [MASKED] [MASKED]',
    nextdate: '2026-12-17',
    nexttime: '09:05',
    clinicCode: '010',
    clinicName: 'รังสีวิทยา',
    depcode: '037',
    departmentName: '037 ห้องตรวจสุขใจ',
    doctorCode: '0075',
    doctorName: '0075',
    statusId: 1,
    statusName: 'รอให้ถึงวันนัด',
  },
  {
    oappId: 2,
    hn: '0099999',
    patientName: 'นาง [MASKED] [MASKED]',
    nextdate: '2026-12-17',
    nexttime: '09:30',
    clinicCode: '016',
    clinicName: 'สุขใจ',
    depcode: '037',
    departmentName: '037 ห้องตรวจสุขใจ',
    doctorCode: '0075',
    doctorName: '0075',
    statusId: 2,
    statusName: 'มารับบริการแล้ว',
  },
  {
    oappId: 3,
    hn: '0012345',
    patientName: 'นาย [MASKED] [MASKED]',
    nextdate: '2026-12-17',
    nexttime: '10:00',
    clinicCode: '010',
    clinicName: 'รังสีวิทยา',
    depcode: '037',
    departmentName: '037 ห้องตรวจสุขใจ',
    doctorCode: '0075',
    doctorName: '0075',
    statusId: 1,
    statusName: 'รอให้ถึงวันนัด',
  },
];

function renderView(overrides: Partial<React.ComponentProps<typeof DoctorTodayView>> = {}) {
  const props: React.ComponentProps<typeof DoctorTodayView> = {
    rows,
    options: { doctors, clinics: [], departments: [], statuses: [] },
    doctorCode: '0075',
    selectedDate: '2026-12-17',
    selectedClinic: '',
    selectedDepcode: '',
    onDoctorChange: vi.fn(),
    onDateChange: vi.fn(),
    onClinicChange: vi.fn(),
    onDepcodeChange: vi.fn(),
    ...overrides,
  };
  return { ...render(<DoctorTodayView {...props} />), props };
}

describe('DoctorTodayView', () => {
  it('shows total, hour windows, and patient rows for the doctor', () => {
    renderView();
    expect(screen.getByText('ตารางนัดของแพทย์ — รายวัน')).toBeInTheDocument();
    expect(screen.getByText('3 ราย')).toBeInTheDocument();
    // Hour window labels appear both in the summary bar and the slot groups.
    expect(screen.getAllByText('09:00 – 10:00 น.').length).toBeGreaterThan(0);
    expect(screen.getAllByText('10:00 – 11:00 น.').length).toBeGreaterThan(0);
    expect(screen.getByText('จำนวนนัดรายช่วงเวลา (1 ชั่วโมง)')).toBeInTheDocument();
    expect(screen.getAllByText('นาย [MASKED] [MASKED]').length).toBe(2);
    expect(screen.getByText('นาง [MASKED] [MASKED]')).toBeInTheDocument();
    // 0012345 appears twice in the list, so it is flagged as a possible duplicate.
    expect(screen.getAllByText(/HN ซ้ำ/).length).toBeGreaterThanOrEqual(2);
  });

  it('emits doctor, date, and clinic changes', () => {
    const { props } = renderView();
    const doctorInput = screen.getByLabelText('แพทย์ผู้ตรวจ');
    fireEvent.focus(doctorInput);
    fireEvent.click(screen.getByRole('option', { name: /1116/ }));
    expect(props.onDoctorChange).toHaveBeenCalledWith('1116');
    fireEvent.change(screen.getByLabelText('วันที่'), { target: { value: '2026-12-18' } });
    expect(props.onDateChange).toHaveBeenCalledWith('2026-12-18');
    fireEvent.change(screen.getByLabelText('คลินิกที่ให้บริการ'), { target: { value: '016' } });
    expect(props.onClinicChange).toHaveBeenCalledWith('016');
  });

  it('filters the list by the selected clinic', () => {
    renderView({ selectedClinic: '016' });
    expect(screen.getByText('นาง [MASKED] [MASKED]')).toBeInTheDocument();
    expect(screen.queryByText('นาย [MASKED] [MASKED]')).not.toBeInTheDocument();
    expect(screen.getAllByText('1 ราย').length).toBeGreaterThanOrEqual(1);
  });

  it('renders the doctor calendar and selects a date on click', () => {
    const days = buildCalendarMonth(
      '2026-12-17',
      [
        { date: '2026-12-17', count: 3 },
        { date: '2026-12-18', count: 2 },
      ],
      [],
    );
    const { props } = renderView({ days });
    expect(screen.getByText(/ปฏิทินนัดของแพทย์ — ธันวาคม 2569/)).toBeInTheDocument();
    const cells = screen.getAllByRole('gridcell');
    expect(cells.length).toBe(42);
    fireEvent.click(screen.getByRole('gridcell', { name: /18 ธ.ค. 2569 นัด 2 ราย/ }));
    expect(props.onDateChange).toHaveBeenCalledWith('2026-12-18');
  });

  it('highlights the signed-in doctor and labels them as (คุณ)', () => {
    renderView({ selfDoctorCode: '0075', selfDoctorName: 'Doctor Nice' });
    expect(screen.getAllByText('Doctor Nice').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/แสดงตารางนัดของคุณเป็นค่าเริ่มต้น/)).toBeInTheDocument();
    expect(screen.getByText('ตารางของฉัน')).toBeInTheDocument();
    const input = screen.getByLabelText('แพทย์ผู้ตรวจ') as HTMLInputElement;
    expect(input.value).toBe('Doctor Nice');
    fireEvent.focus(input);
    expect(screen.getByRole('option', { name: /Doctor Nice \(คุณ\)/ })).toBeInTheDocument();
  });

  it('filters doctors by typed name or code', () => {
    renderView();
    const input = screen.getByLabelText('แพทย์ผู้ตรวจ');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '111' } });
    expect(screen.getByRole('option', { name: /1116/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /0075/ })).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'ไม่มีชื่อนี้' } });
    expect(screen.getByText('ไม่พบแพทย์ที่ค้นหา')).toBeInTheDocument();
  });

  it('prompts to pick a doctor before showing a schedule', () => {
    renderView({ doctorCode: '', rows: [] });
    expect(screen.getByText('เลือกแพทย์เพื่อดูตารางนัดรายวัน')).toBeInTheDocument();
  });

  it('shows an empty-day message when the doctor has no appointments', () => {
    renderView({ rows: [] });
    expect(screen.getByText('ไม่มีนัดหมายสำหรับแพทย์คนนี้ในวันที่เลือก')).toBeInTheDocument();
  });

  it('shows error state with retry', () => {
    const onRetry = vi.fn();
    renderView({ rows: [], error: 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้', loadFailed: true, onRetry });
    expect(screen.getByText('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'ลองใหม่อีกครั้ง' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

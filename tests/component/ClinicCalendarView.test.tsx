import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ClinicCalendarView } from '@/components/appointments/ClinicCalendarView';
import {
  analyzeMonthLoad,
  buildCalendarMonth,
} from '@/utils/clinicCalendarUtils';

const days = buildCalendarMonth(
  '2026-12-17',
  [
    { date: '2026-12-01', count: 33 },
    { date: '2026-12-17', count: 55 },
  ],
  [
    { date: '2026-12-01', limit: 34 },
    { date: '2026-12-17', limit: 54 },
  ],
);
const analysis = analyzeMonthLoad(days);

function renderView(overrides: Partial<React.ComponentProps<typeof ClinicCalendarView>> = {}) {
  const props: React.ComponentProps<typeof ClinicCalendarView> = {
    clinics: [
      { code: '010', name: 'รังสีวิทยา' },
      { code: '065', name: 'ศัลยกรรมทั่วไป' },
    ],
    selectedClinic: '065',
    selectedDoctor: '',
    selectedDate: '2026-12-17',
    doctors: [{ code: '0075', name: '0075' }],
    days,
    analysis,
    onSelectClinic: vi.fn(),
    onSelectDoctor: vi.fn(),
    onPreviousMonth: vi.fn(),
    onNextMonth: vi.fn(),
    ...overrides,
  };
  return { ...render(<ClinicCalendarView {...props} />), props };
}

describe('ClinicCalendarView', () => {
  it('renders clinic selector, month header, calendar and analysis', () => {
    renderView();
    expect(screen.getByText('ปฏิทินนัดรายคลินิก')).toBeInTheDocument();
    expect(screen.getByLabelText('คลินิก')).toHaveValue('065');
    expect(screen.getByText('ธันวาคม 2569')).toBeInTheDocument();
    expect(screen.getByRole('grid', { name: /ปฏิทินนัด ศัลยกรรมทั่วไป ธันวาคม 2569/ })).toBeInTheDocument();
    expect(screen.getByText(/วันที่นัดหนาแน่นที่สุด/)).toBeInTheDocument();
    expect(screen.getByText(/วันที่กำหนดจำนวนนัดสูงสุด/)).toBeInTheDocument();
  });

  it('emits clinic, doctor and month navigation changes', () => {
    const { props } = renderView();
    fireEvent.change(screen.getByLabelText('คลินิก'), { target: { value: '010' } });
    expect(props.onSelectClinic).toHaveBeenCalledWith('010');
    fireEvent.change(screen.getByLabelText('แพทย์'), { target: { value: '0075' } });
    expect(props.onSelectDoctor).toHaveBeenCalledWith('0075');
    fireEvent.click(screen.getByRole('button', { name: 'เดือนก่อนหน้า' }));
    expect(props.onPreviousMonth).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'เดือนถัดไป' }));
    expect(props.onNextMonth).toHaveBeenCalledTimes(1);
  });

  it('asks to pick a clinic first', () => {
    renderView({ selectedClinic: '', days: [], analysis: analyzeMonthLoad([]) });
    expect(screen.getByText('เลือกคลินิกเพื่อดูปฏิทินนัดรายเดือน')).toBeInTheDocument();
  });

  it('shows error with retry', () => {
    const onRetry = vi.fn();
    renderView({ error: 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้', onRetry });
    expect(screen.getByText('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'ลองใหม่อีกครั้ง' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

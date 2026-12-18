import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AppointmentKpiCards } from '@/components/appointments/AppointmentKpiCards';

describe('AppointmentKpiCards', () => {
  it('renders formatted KPI values and read-only note', () => {
    render(
      <AppointmentKpiCards
        summary={{
          total: 1234,
          daysInRange: 31,
          avgPerDay: 39.8,
          peakDay: { date: '2026-12-23', count: 871 },
          quietDay: { date: '2026-12-19', count: 23 },
          hasData: true,
        }}
      />,
    );
    expect(screen.getByText('1,234')).toBeInTheDocument();
    expect(screen.getByText('39.8')).toBeInTheDocument();
    expect(screen.getByText('871')).toBeInTheDocument();
    expect(screen.getByText('23')).toBeInTheDocument();
    expect(screen.getByText(/23 ธ.ค. 2569/)).toBeInTheDocument();
    expect(screen.getByText(/19 ธ.ค. 2569/)).toBeInTheDocument();
    expect(screen.getByText(/อ่านอย่างเดียว — ไม่สามารถแก้ไขนัดได้/)).toBeInTheDocument();
  });

  it('shows skeletons when loading', () => {
    const { container } = render(
      <AppointmentKpiCards
        loading
        summary={{ total: 0, daysInRange: 0, avgPerDay: 0, peakDay: null, quietDay: null, hasData: false }}
      />,
    );
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);
    expect(screen.queryByText('1,234')).not.toBeInTheDocument();
  });

  it('shows empty guidance when there is no data', () => {
    render(
      <AppointmentKpiCards
        summary={{ total: 0, daysInRange: 31, avgPerDay: 0, peakDay: null, quietDay: null, hasData: false }}
      />,
    );
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(screen.getByText(/ลองขยายช่วงวันที่/)).toBeInTheDocument();
  });

  it('shows unknown values, not zeros or "no data", when the summary failed to load', () => {
    // A zero here would be a claim that the hospital had no appointments.
    render(
      <AppointmentKpiCards
        summary={{ total: 0, daysInRange: 31, avgPerDay: 0, peakDay: null, quietDay: null, hasData: false }}
        loadFailed
      />,
    );
    expect(screen.getAllByText('—').length).toBe(4);
    expect(screen.getAllByText('โหลดข้อมูลไม่สำเร็จ').length).toBe(4);
    expect(screen.queryByText('0')).not.toBeInTheDocument();
    expect(screen.queryByText('ไม่มีข้อมูลในช่วงที่เลือก')).not.toBeInTheDocument();
    expect(screen.queryByText(/ลองขยายช่วงวันที่/)).not.toBeInTheDocument();
  });

  it('takes loading precedence while retrying after a failure', () => {
    const { container } = render(
      <AppointmentKpiCards
        summary={{ total: 0, daysInRange: 31, avgPerDay: 0, peakDay: null, quietDay: null, hasData: false }}
        loadFailed
        loading
      />,
    );
    expect(container.querySelectorAll('[data-slot="skeleton"], .animate-pulse').length).toBeGreaterThan(0);
    expect(screen.queryByText('โหลดข้อมูลไม่สำเร็จ')).not.toBeInTheDocument();
  });
});

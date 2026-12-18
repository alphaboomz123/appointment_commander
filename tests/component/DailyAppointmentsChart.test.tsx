import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DailyAppointmentsChart } from '@/components/appointments/DailyAppointmentsChart';

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  const React = await import('react');
  const ResponsiveContainer = ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { 'data-testid': 'responsive-container' }, children);
  return { ...actual, ResponsiveContainer };
});

describe('DailyAppointmentsChart', () => {
  it('renders chart, average line label, legend, and hint when data exists', () => {
    render(
      <DailyAppointmentsChart
        data={[
          { date: '2026-12-17', count: 100 },
          { date: '2026-12-18', count: 300 },
        ]}
        selectedDate="2026-12-17"
        onDayClick={vi.fn()}
      />,
    );
    expect(screen.getByText('จำนวนนัดหมายรายวัน')).toBeInTheDocument();
    expect(screen.getByText(/คลิกแท่งกราฟเพื่อกรองตารางเฉพาะวันนั้น/)).toBeInTheDocument();
    // Bars are mouse-only; keyboard users get an explicit equivalent path.
    expect(
      screen.getByText(/หากใช้คีย์บอร์ด: ตั้งวันที่เริ่มต้นและวันที่สิ้นสุดเป็นวันเดียวกัน/),
    ).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'กราฟแท่งแสดงจำนวนนัดหมายรายวัน' })).toBeInTheDocument();
    // On a phone the plot keeps a minimum width so bars stay wide enough to
    // tap, and scrolls inside its own wrapper instead of widening the page.
    // (Measured in a real browser at 375px; jsdom cannot lay this out.)
    const plot = screen.getByRole('img', { name: 'กราฟแท่งแสดงจำนวนนัดหมายรายวัน' });
    expect(plot.className).toMatch(/\bmin-w-\[640px\]/);
    expect(plot.parentElement?.className).toMatch(/\boverflow-x-auto\b/);
    expect(screen.getByText(/ค่าเฉลี่ยต่อวัน 200 รายการ/)).toBeInTheDocument();
    expect(screen.getByText('สูงกว่าค่าเฉลี่ย')).toBeInTheDocument();
    expect(screen.getByText('วันที่กำลังดูอยู่')).toBeInTheDocument();
  });

  it('renders Thai empty state when no data', () => {
    render(<DailyAppointmentsChart data={[]} />);
    expect(screen.getByText('ยังไม่มีข้อมูลนัดหมายในช่วงที่เลือก')).toBeInTheDocument();
  });

  it('renders Thai empty state when all days are zero', () => {
    render(
      <DailyAppointmentsChart
        data={[
          { date: '2026-12-17', count: 0 },
          { date: '2026-12-18', count: 0 },
        ]}
      />,
    );
    expect(screen.getByText('ยังไม่มีข้อมูลนัดหมายในช่วงที่เลือก')).toBeInTheDocument();
  });

  it('renders loading skeleton', () => {
    const { container } = render(<DailyAppointmentsChart data={[]} loading />);
    expect(container.querySelector('.animate-pulse')).toBeTruthy();
  });
});

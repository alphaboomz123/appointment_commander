import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TimeSlotChart } from '@/components/appointments/TimeSlotChart';

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  const React = await import('react');
  const ResponsiveContainer = ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { 'data-testid': 'responsive-container' }, children);
  return { ...actual, ResponsiveContainer };
});

describe('TimeSlotChart', () => {
  it('renders hour chart and derived slot totals', () => {
    render(
      <TimeSlotChart
        hourCounts={[
          { hour: 8, count: 10 },
          { hour: 9, count: 5 },
          { hour: 13, count: 3 },
        ]}
        selectedHour={8}
        onHourClick={vi.fn()}
      />,
    );
    expect(screen.getByText('จำนวนนัดหมายตามช่วงเวลา')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'กราฟแท่งแสดงจำนวนนัดหมายรายชั่วโมง' })).toBeInTheDocument();
    expect(screen.getByText('เช้า (08:00–11:59)')).toBeInTheDocument();
    expect(screen.getAllByText('15').length).toBeGreaterThan(0);
    expect(screen.getAllByText('3').length).toBeGreaterThan(0);
    expect(screen.getByText(/83.3% ของที่มีเวลาระบุ/)).toBeInTheDocument();
    // Keeps hour labels legible and bars tappable on a phone by scrolling
    // inside its own wrapper rather than squeezing into the narrow card.
    const plot = screen.getByRole('img', { name: 'กราฟแท่งแสดงจำนวนนัดหมายรายชั่วโมง' });
    expect(plot.className).toMatch(/\bmin-w-\[560px\]/);
    expect(plot.parentElement?.className).toMatch(/\boverflow-x-auto\b/);
  });

  it('shows empty state when there are no hourly counts', () => {
    render(<TimeSlotChart hourCounts={[]} />);
    expect(screen.getByText('ไม่มีข้อมูลเวลานัดหมายในช่วงที่เลือก')).toBeInTheDocument();
  });

  it('shows loading skeleton', () => {
    const { container } = render(<TimeSlotChart hourCounts={[]} loading />);
    expect(container.querySelector('.animate-pulse')).toBeTruthy();
  });
});

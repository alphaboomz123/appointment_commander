import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatusBreakdown } from '@/components/appointments/StatusBreakdown';

describe('StatusBreakdown', () => {
  it('renders counts, percentages, and status badges with semantic colors', () => {
    render(
      <StatusBreakdown
        total={100}
        statusCounts={[
          { statusId: 1, statusName: 'รอให้ถึงวันนัด', count: 50 },
          { statusId: 2, statusName: 'มารับบริการแล้ว', count: 30 },
          { statusId: 3, statusName: 'ไม่มาตามนัด', count: 15 },
          { statusId: 4, statusName: 'ยกเลิก', count: 5 },
        ]}
      />,
    );
    expect(screen.getByText('รอให้ถึงวันนัด')).toBeInTheDocument();
    expect(screen.getByText(/50\.0%/)).toBeInTheDocument();
    expect(screen.getByText(/15\.0%/)).toBeInTheDocument();
    const green = screen.getByText('มารับบริการแล้ว');
    expect(green.className).toContain('emerald');
    const red = screen.getByText('ไม่มาตามนัด');
    expect(red.className).toContain('red');
  });

  it('shows empty state when no status data', () => {
    render(<StatusBreakdown statusCounts={[]} />);
    expect(screen.getByText('ยังไม่มีข้อมูลสถานะนัดหมาย')).toBeInTheDocument();
  });

  it('shows skeletons while loading', () => {
    const { container } = render(<StatusBreakdown statusCounts={[]} loading />);
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);
  });
});

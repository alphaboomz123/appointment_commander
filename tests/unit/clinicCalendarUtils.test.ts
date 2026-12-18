import { describe, it, expect } from 'vitest';
import {
  analyzeMonthLoad,
  buildCalendarMonth,
  classifyLoad,
  formatThaiMonthYear,
  monthRange,
  shiftMonth,
} from '@/utils/clinicCalendarUtils';

describe('month helpers', () => {
  it('computes month boundaries', () => {
    expect(monthRange('2026-12-17')).toEqual({ startDate: '2026-12-01', endDate: '2026-12-31' });
    expect(monthRange('2028-02-10')).toEqual({ startDate: '2028-02-01', endDate: '2028-02-29' });
  });

  it('shifts months across year boundaries', () => {
    expect(shiftMonth('2026-12-17', 1)).toBe('2027-01-01');
    expect(shiftMonth('2026-01-17', -1)).toBe('2025-12-01');
  });

  it('formats Thai month-year in Buddhist Era', () => {
    expect(formatThaiMonthYear('2026-12-01')).toBe('ธันวาคม 2569');
    expect(formatThaiMonthYear('2027-01-01')).toBe('มกราคม 2570');
  });
});

describe('classifyLoad', () => {
  it('classifies over, full, under, no-limit and none', () => {
    expect(classifyLoad(55, 54)).toBe('over');
    expect(classifyLoad(54, 54)).toBe('full');
    expect(classifyLoad(20, 54)).toBe('under');
    expect(classifyLoad(5, null)).toBe('no-limit');
    expect(classifyLoad(0, null)).toBe('none');
    expect(classifyLoad(0, 0)).toBe('none');
  });
});

describe('buildCalendarMonth', () => {
  const counts = [
    { date: '2026-12-01', count: 33 },
    { date: '2026-12-02', count: 61 },
    { date: '2026-12-17', count: 55 },
  ];
  const limits = [
    { date: '2026-12-01', limit: 34 },
    { date: '2026-12-02', limit: 62 },
    { date: '2026-12-17', limit: 54 },
    { date: '2026-12-10', limit: 0 },
  ];

  it('builds a 42-cell Monday-first grid with load and remaining', () => {
    const days = buildCalendarMonth('2026-12-17', counts, limits);
    expect(days).toHaveLength(42);
    // 2026-12-01 is a Tuesday: Monday-first grid starts on 2026-11-30.
    expect(days[0].date).toBe('2026-11-30');
    expect(days[0].inMonth).toBe(false);
    expect(days[1].date).toBe('2026-12-01');
    expect(days[1].booked).toBe(33);
    expect(days[1].limit).toBe(34);
    expect(days[1].remaining).toBe(1);
    expect(days[1].status).toBe('under');

    const overCell = days.find((d) => d.date === '2026-12-17')!;
    expect(overCell.status).toBe('over');
    expect(overCell.remaining).toBe(-1);
  });

  it('treats missing limits as null and zero-booked days as none', () => {
    const days = buildCalendarMonth('2026-12-17', counts, limits);
    const noLimit = days.find((d) => d.date === '2026-12-03')!;
    expect(noLimit.limit).toBeNull();
    expect(noLimit.remaining).toBeNull();
    expect(noLimit.status).toBe('none');
  });
});

describe('analyzeMonthLoad', () => {
  it('summarizes total, over/full/under/no-limit days and busiest day', () => {
    const counts = [
      { date: '2026-12-01', count: 33 },
      { date: '2026-12-02', count: 61 },
      { date: '2026-12-17', count: 55 },
      { date: '2026-12-20', count: 10 },
    ];
    const limits = [
      { date: '2026-12-01', limit: 34 },
      { date: '2026-12-02', limit: 61 },
      { date: '2026-12-17', limit: 54 },
      { date: '2026-12-21', limit: 30 },
    ];
    const days = buildCalendarMonth('2026-12-17', counts, limits);
    const analysis = analyzeMonthLoad(days);
    expect(analysis.totalBooked).toBe(159);
    expect(analysis.totalLimit).toBe(179);
    expect(analysis.daysOver).toBe(1);
    expect(analysis.daysFull).toBe(1);
    expect(analysis.daysUnder).toBe(2);
    expect(analysis.daysNoLimit).toBe(1);
    expect(analysis.busiestDay).toEqual({ date: '2026-12-02', booked: 61, limit: 61 });
    expect(analysis.peakLimitDay).toEqual({ date: '2026-12-02', booked: 61, limit: 61 });
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { ConnectionConfig } from '@/types';

vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  const React = await import('react');
  const ResponsiveContainer = ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { 'data-testid': 'responsive-container' }, children);
  return { ...actual, ResponsiveContainer };
});

vi.mock('@/services/bmsSession', () => ({
  executeSqlViaApi: vi.fn(),
}));

const stableContext = {
  session: {
    sessionId: 'sess-1',
    apiUrl: 'https://api.example',
    bearerToken: 'token',
    databaseType: 'postgresql' as const,
    databaseName: 'hosxe',
    expirySeconds: 36000,
    connectedAt: new Date(),
    userInfo: { name: 'Doctor Test', position: 'Doctor', positionId: 1, hospitalCode: '10688', doctorCode: '', department: '', location: 'โรงพยาบาลเสนา', isHrAdmin: false, isDirector: false },
    systemInfo: { version: '1', environment: 'test' },
    isLocalApi: false,
  },
  connectionConfig: {
    apiUrl: 'https://api.example',
    bearerToken: 'token',
    databaseType: 'postgresql' as const,
    appIdentifier: 'BMS.Dashboard.React',
  } as ConnectionConfig,
  marketplaceToken: undefined,
  sessionState: 'connected' as const,
  error: null,
  connectSession: vi.fn(),
  disconnectSession: vi.fn(),
  setDisconnected: vi.fn(),
  refreshSession: vi.fn(),
  executeQuery: vi.fn(),
};

vi.mock('@/contexts/BmsSessionContext', () => ({
  useBmsSessionContext: () => stableContext,
}));

import { executeSqlViaApi } from '@/services/bmsSession';
import Overview from '@/pages/Overview';

const mockedExecute = vi.mocked(executeSqlViaApi);

function responseFor(rows: Record<string, unknown>[]) {
  return {
    result: {},
    MessageCode: 200,
    Message: 'OK',
    RequestTime: '',
    data: rows,
    field_name: Object.keys(rows[0] ?? {}),
    record_count: rows.length,
  };
}

function mockData(rowCount = 1) {
  mockedExecute.mockImplementation(async (sql: string) => {
    if (sql.includes('FROM clinic')) return responseFor([{ code: '010', name: 'รังสีวิทยา' }]);
    if (sql.includes('FROM oapp_limit')) return responseFor([{ appt_date: '2026-12-17', appointment_limit: 10 }]);
    if (sql.includes('SELECT DISTINCT o.doctor')) return responseFor([{ code: '0075', name: '[MASKED]' }]);
    if (sql.includes('SELECT DISTINCT o.clinic')) return responseFor([{ code: '010', name: 'รังสีวิทยา' }]);
    if (sql.includes('SELECT DISTINCT o.depcode')) return responseFor([{ code: '037', name: '037 ห้องตรวจสุขใจ' }]);
    if (/^SELECT oapp_status_id AS code/.test(sql.trim())) return responseFor([{ code: 1, name: 'รอให้ถึงวันนัด' }]);
    if (sql.includes('COUNT(*) AS total_count')) return responseFor([{ total_count: rowCount }]);
    if (sql.includes('GROUP BY o.nextdate')) return responseFor([{ appt_date: '2026-12-17', appointment_count: rowCount }]);
    if (sql.includes('GROUP BY EXTRACT(HOUR FROM o.nexttime)')) return responseFor([{ hour_slot: 8, appointment_count: rowCount }]);
    if (sql.includes('GROUP BY o.oapp_status_id')) return responseFor([{ status_id: 2, status_name: 'มารับบริการแล้ว', appointment_count: rowCount }]);
    return responseFor(
      Array.from({ length: rowCount }, (_, index) => ({
        oapp_id: index + 1,
        hn: `001234${index}`,
        pname: 'นาย',
        fname: '[MASKED]',
        lname: '[MASKED]',
        nextdate: '2026-12-17',
        nexttime: '08:00:00',
        clinic: '010',
        clinic_name: 'รังสีวิทยา',
        depcode: '037',
        department_name: '037 ห้องตรวจสุขใจ',
        doctor: '0075',
        doctor_name: '[MASKED]',
        oapp_status_id: 2,
        oapp_status_name: 'มารับบริการแล้ว',
      })),
    );
  });
}

beforeEach(() => {
  mockedExecute.mockReset();
});

function openOverviewTab() {
  fireEvent.click(screen.getByRole('tab', { name: 'ภาพรวม' }));
}

describe('Overview page', () => {
  it('remembers the theme and lists anonymous actions with a filter', async () => {
    mockData();
    localStorage.clear();
    const view = render(<Overview />);
    fireEvent.click(screen.getByRole('button',{ name:'ธีมมืด' }));
    expect(document.documentElement).toHaveClass('dark');
    view.unmount();
    render(<Overview />);
    fireEvent.click(screen.getByRole('tab',{name:'คู่มือการใช้งาน'}));
    expect(screen.getByText('รายชื่อและเวลารอ')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab',{name:'Log การใช้งาน'}));
    fireEvent.change(screen.getByLabelText('ประเภทกิจกรรม'),{target:{value:'guide'}});
    expect(screen.getByRole('listitem')).toHaveTextContent('เปิดคู่มือการใช้งาน');
    const entries = JSON.parse(localStorage.getItem('appointment.activity.v1') || '[]');
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) expect(Object.keys(entry).sort()).toEqual(['action','time']);
    fireEvent.click(screen.getByRole('button',{name:'ธีมสว่าง'}));
    expect(document.documentElement).not.toHaveClass('dark');
  });

  it('opens the busiest hour across all selected dates', async () => {
    mockData();
    render(<Overview />);
    openOverviewTab();
    fireEvent.click(await screen.findByRole('button',{name:/เปิดช่วงที่นัดมากที่สุด/}));
    await waitFor(() => expect(mockedExecute.mock.calls.some(([sql,,params]) =>
      sql.includes('= :drill_hour') && params?.drill_hour.value === 8 && !params.drill_date)).toBe(true));
  });

  it('renders header, read-only note, filters, KPIs, charts, table, and export', async () => {
    mockData(1);
    render(<Overview />);
    openOverviewTab();

    expect(screen.getByRole('heading', { name: 'Appointment Commander' })).toBeInTheDocument();
    expect(screen.getByText(/แดชบอร์ดดูข้อมูลอย่างเดียว ไม่สามารถแก้ไขนัดได้/)).toBeInTheDocument();
    expect(screen.getByText('ตัวกรองข้อมูลนัดหมาย')).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText('0012340')).toBeInTheDocument());
    expect(screen.getAllByText('มารับบริการแล้ว').length).toBeGreaterThan(0);
    expect(screen.getByText('จำนวนนัดหมายรายวัน')).toBeInTheDocument();
    expect(screen.getByText('จำนวนนัดหมายตามช่วงเวลา')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ส่งออก Excel/ })).not.toBeDisabled();
    // Freshness is the real load time, reported once a load has succeeded.
    expect(screen.getByText(/^ข้อมูลอัปเดตล่าสุด \d{2}:\d{2} น\.$/)).toBeInTheDocument();
  });

  // HOSxP: cancelled appointments (oapp_status_id >= 4) are not live load, so
  // the default view must exclude them from the table and every aggregate.
  it('excludes cancelled appointments by default and includes them when asked', async () => {
    mockData(1);
    render(<Overview />);
    openOverviewTab();
    await waitFor(() => expect(screen.getByText('0012340')).toBeInTheDocument());

    const appointmentQueries = (): string[] =>
      mockedExecute.mock.calls
        .map(([sql]) => sql)
        .filter((sql) => /\bFROM oapp\s+o\b/.test(sql));
    expect(appointmentQueries().length).toBeGreaterThanOrEqual(5);
    for (const sql of appointmentQueries()) {
      expect(sql).toContain('o.oapp_status_id < 4');
    }

    mockedExecute.mockClear();
    fireEvent.click(screen.getByRole('checkbox', { name: 'รวมนัดที่ยกเลิกด้วย' }));
    await waitFor(() => {
      const includeCancelledCalls = mockedExecute.mock.calls.filter(([sql]) =>
        /\bFROM oapp\s+o\b/.test(sql),
      );
      expect(includeCancelledCalls.length).toBeGreaterThanOrEqual(8);
    });
    for (const [sql] of mockedExecute.mock.calls) {
      expect(sql).not.toContain('oapp_status_id < 4');
    }
  });

  it('does not render any write controls', async () => {
    mockData(1);
    const { container } = render(<Overview />);
    openOverviewTab();
    await waitFor(() => expect(screen.getByText('0012340')).toBeInTheDocument());
    expect(container.querySelectorAll('form').length).toBe(0);
    const buttons = Array.from(container.querySelectorAll('button')).map((b) => b.textContent ?? '');
    for (const label of buttons) {
      expect(label).not.toMatch(/บันทึก|แก้ไข|ลบ|เลื่อนนัด|สร้างนัด|ยกเลิกนัด/);
    }
    expect(screen.getAllByRole('button').some((b) => /ส่งออก Excel/.test(b.textContent ?? ''))).toBe(true);
  });

  it('re-fetches and updates when doctor filter changes', async () => {
    mockData(1);
    render(<Overview />);
    openOverviewTab();
    await waitFor(() => expect(screen.getByText('0012340')).toBeInTheDocument());
    mockedExecute.mockClear();
    mockData(1);
    fireEvent.change(screen.getByLabelText('แพทย์'), { target: { value: '0075' } });
    await waitFor(() => {
      const doctorCall = mockedExecute.mock.calls.find(([sql]) => sql.includes('o.doctor = :doctor_code'));
      expect(doctorCall).toBeTruthy();
    });
  });

  it('shows Thai error with retry when loading fails and recovers', async () => {
    mockedExecute.mockRejectedValue(new Error('Failed to fetch'));
    render(<Overview />);
    openOverviewTab();
    await waitFor(() => expect(screen.getAllByRole('alert').length).toBeGreaterThan(0));
    expect(screen.getAllByText(/ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้/).length).toBeGreaterThan(0);
    // A failed load is not "nothing matched", and never pretends to be fresh.
    await waitFor(() =>
      expect(screen.getByText('ไม่สามารถแสดงรายการนัดหมายได้')).toBeInTheDocument(),
    );
    expect(screen.queryByText('ไม่พบรายการนัดหมายตามตัวกรองที่เลือก')).not.toBeInTheDocument();
    expect(screen.queryByText(/ข้อมูลอัปเดตล่าสุด/)).not.toBeInTheDocument();
    expect(screen.getByText(/โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่ก่อนส่งออก/)).toBeInTheDocument();

    mockData(1);
    const retryButtons = screen.getAllByRole('button', { name: /ลองใหม่อีกครั้ง/ });
    fireEvent.click(retryButtons[0]);
    await waitFor(() => expect(screen.getByText('0012340')).toBeInTheDocument());
    expect(screen.queryByText('ไม่สามารถแสดงรายการนัดหมายได้')).not.toBeInTheDocument();
    expect(screen.getByText(/^ข้อมูลอัปเดตล่าสุด \d{2}:\d{2} น\.$/)).toBeInTheDocument();
  });

  // The count query can be narrower than the status breakdown — it carries the
  // drill-down — so the breakdown must not divide period counts by a drilled
  // total. That produced shares far above 100% as soon as a day bar was
  // clicked. Clicking a Recharts bar is not reachable in jsdom, so this stands
  // in for the drill-down by making the count query narrower than the
  // aggregates, which is exactly what a drill-down does.
  it('shows status shares of the set the breakdown describes, never above 100%', async () => {
    mockedExecute.mockImplementation(async (sql: string) => {
      if (sql.includes('FROM clinic')) return responseFor([{ code: '010', name: 'รังสีวิทยา' }]);
      if (sql.includes('FROM oapp_limit')) return responseFor([{ appt_date: '2026-12-17', appointment_limit: 10 }]);
      if (sql.includes('SELECT DISTINCT o.doctor')) return responseFor([{ code: '0075', name: '[MASKED]' }]);
      if (sql.includes('SELECT DISTINCT o.clinic')) return responseFor([{ code: '010', name: 'รังสีวิทยา' }]);
      if (sql.includes('SELECT DISTINCT o.depcode')) return responseFor([{ code: '037', name: '037 ห้องตรวจสุขใจ' }]);
      if (/^SELECT oapp_status_id AS code/.test(sql.trim())) return responseFor([{ code: 2, name: 'มารับบริการแล้ว' }]);
      if (sql.includes('COUNT(*) AS total_count')) return responseFor([{ total_count: 1 }]);
      if (sql.includes('GROUP BY o.nextdate')) return responseFor([{ appt_date: '2026-12-17', appointment_count: 3 }]);
      if (sql.includes('GROUP BY EXTRACT(HOUR FROM o.nexttime)')) return responseFor([{ hour_slot: 8, appointment_count: 3 }]);
      if (sql.includes('GROUP BY o.oapp_status_id')) {
        return responseFor([{ status_id: 2, status_name: 'มารับบริการแล้ว', appointment_count: 3 }]);
      }
      return responseFor([
        {
          oapp_id: 1,
          hn: '0012340',
          pname: 'นาย',
          fname: '[MASKED]',
          lname: '[MASKED]',
          nextdate: '2026-12-17',
          nexttime: '08:00:00',
          clinic: '010',
          clinic_name: 'รังสีวิทยา',
          depcode: '037',
          department_name: '037 ห้องตรวจสุขใจ',
          doctor: '0075',
          doctor_name: '[MASKED]',
          oapp_status_id: 2,
          oapp_status_name: 'มารับบริการแล้ว',
        },
      ]);
    });

    render(<Overview />);
    openOverviewTab();
    await waitFor(() => expect(screen.getByText('0012340')).toBeInTheDocument());

    expect(screen.getByText(/\(100\.0%\)/)).toBeInTheDocument();
    expect(screen.queryByText(/\(300\.0%\)/)).not.toBeInTheDocument();
  });

  it('shows three tabs and the clinic calendar tab renders when a clinic is chosen', async () => {
    mockData(0);
    render(<Overview />);
    expect(screen.getByRole('tab', { name: 'รายคลินิก' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'รายแพทย์' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'ภาพรวม' })).toBeInTheDocument();
    // Doctor tab is first and active by default.
    expect(screen.getByRole('tab', { name: 'รายแพทย์' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'รายคลินิก' }));
    expect(screen.getByText('ปฏิทินนัดรายคลินิก')).toBeInTheDocument();

    await waitFor(() => expect(screen.getByLabelText('คลินิก')).toBeInTheDocument());
    mockedExecute.mockClear();
    mockData(0);
    fireEvent.change(screen.getByLabelText('คลินิก'), { target: { value: '010' } });
    await waitFor(() => {
      const hasLoadQuery = mockedExecute.mock.calls.some(([sql]) => sql.includes('FROM oapp_limit'));
      expect(hasLoadQuery).toBe(true);
    });
  });

  it('shows empty state guidance when no appointments match', async () => {
    mockData(0);
    render(<Overview />);
    openOverviewTab();
    await waitFor(() =>
      expect(screen.getByText('ไม่พบรายการนัดหมายตามตัวกรองที่เลือก')).toBeInTheDocument(),
    );
    expect(screen.getByText('ยังไม่มีข้อมูลนัดหมายในช่วงที่เลือก')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ส่งออก Excel/ })).toBeDisabled();
  });
});

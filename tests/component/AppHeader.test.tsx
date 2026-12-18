import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const disconnectSession = vi.fn();

const baseSession = {
  userInfo: {
    name: 'Doctor Test',
    position: 'แพทย์',
    positionId: 1,
    hospitalCode: '10688',
    doctorCode: '',
    department: '',
    location: 'โรงพยาบาลเสนา',
    isHrAdmin: false,
    isDirector: false,
  },
  databaseType: 'postgresql' as const,
};

// Mutable so a test can connect a different hospital.
let currentSession: typeof baseSession | null = baseSession;

vi.mock('@/contexts/BmsSessionContext', () => ({
  useBmsSessionContext: () => ({
    session: currentSession,
    disconnectSession,
  }),
}));

import { AppHeader } from '@/components/layout/AppHeader';

function renderHeader() {
  return render(
    <MemoryRouter>
      <AppHeader />
    </MemoryRouter>,
  );
}

describe('AppHeader', () => {
  beforeEach(() => {
    disconnectSession.mockClear();
    currentSession = baseSession;
  });

  // The dashboard is opened by more than one hospital, so the header must name
  // the connected one instead of a constant.
  it('names the connected hospital, not a hardcoded one', () => {
    const { container, rerender } = renderHeader();
    expect(container.querySelector('.brand-subtitle')?.textContent).toContain('โรงพยาบาลเสนา');

    currentSession = {
      ...baseSession,
      userInfo: { ...baseSession.userInfo, location: 'โรงพยาบาลอื่น', hospitalCode: '99999' },
    };
    rerender(
      <MemoryRouter>
        <AppHeader />
      </MemoryRouter>,
    );
    expect(container.querySelector('.brand-subtitle')?.textContent).toContain('โรงพยาบาลอื่น');
    expect(container.querySelector('.brand-subtitle')?.textContent).not.toContain('โรงพยาบาลเสนา');
  });

  it('falls back to the hospital code, then to the product alone', () => {
    currentSession = {
      ...baseSession,
      userInfo: { ...baseSession.userInfo, location: '' },
    };
    const { container, rerender } = renderHeader();
    expect(container.querySelector('.brand-subtitle')?.textContent).toContain('10688');

    currentSession = null;
    rerender(
      <MemoryRouter>
        <AppHeader />
      </MemoryRouter>,
    );
    expect(container.querySelector('.brand-subtitle')?.textContent).toBe('BMS Session');
  });

  it('shows the product name, the nav tab, the connection state and the user', () => {
    const { container } = renderHeader();
    expect(container.querySelector('.brand-title')?.textContent).toBe('Appointment Commander');
    const tab = screen.getByRole('link', { name: 'หน้าหลัก' });
    expect(tab).toHaveAttribute('href', '/');
    expect(tab).toHaveClass('nav-tab-active');
    expect(screen.getByText('เชื่อมต่อแล้ว')).toBeInTheDocument();
    expect(screen.getByText('Doctor Test')).toBeInTheDocument();
  });

  it('contributes no heading, so each page keeps exactly one h1', () => {
    // The brand used to be an <h1>, giving every page two top-level headings.
    const { container } = renderHeader();
    expect(container.querySelectorAll('h1, h2, h3, h4, h5, h6')).toHaveLength(0);
  });

  it('disconnects through a button that stays named when its text is hidden', () => {
    // Below 768px the CSS hides the button's text span; without an explicit
    // label the icon-only button would have no accessible name.
    renderHeader();
    const button = screen.getByRole('button', { name: 'ออกจากระบบ' });
    expect(button).toHaveAttribute('aria-label', 'ออกจากระบบ');
    fireEvent.click(button);
    expect(disconnectSession).toHaveBeenCalledTimes(1);
  });

  it('ships narrow-phone rules that wrap instead of overflowing', () => {
    // Verified visually at 375px in a real browser; this guards the rules.
    const { container } = renderHeader();
    const css = container.querySelector('style')?.textContent ?? '';
    const start = css.indexOf('@media (max-width: 480px)');
    expect(start).toBeGreaterThanOrEqual(0);
    const narrow = css.slice(start);
    expect(narrow).toMatch(/\.header-inner\s*\{[^}]*flex-wrap:\s*wrap/);
    expect(narrow).toMatch(/\.header-inner\s*\{[^}]*height:\s*auto/);
    expect(narrow).toMatch(/\.header-nav\s*\{[^}]*flex-basis:\s*100%/);
    // The long product name must truncate, never wrap out of the bar.
    expect(css).toMatch(/\.brand-title\s*\{[^}]*white-space:\s*nowrap[^}]*text-overflow:\s*ellipsis/);
    expect(css).toMatch(/\.nav-tab\s*\{[^}]*white-space:\s*nowrap/);
  });
});

// =============================================================================
// BMS Session KPI Dashboard - App Header
// Refined professional navigation with modern aesthetics
// =============================================================================

import { record } from '@/utils/activity';
import { Link, useLocation } from 'react-router-dom';
import { useBmsSessionContext } from '@/contexts/BmsSessionContext';
import {
  CalendarCheck,
  LayoutDashboard,
  LogOut,
  Database,

} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

// ---------------------------------------------------------------------------
// Navigation tab definitions
// ---------------------------------------------------------------------------

interface NavTab {
  label: string;
  path: string;
  icon: LucideIcon;
}

const NAV_TABS: NavTab[] = [
  { label: 'หน้าหลัก', path: '/', icon: LayoutDashboard },
];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function AppHeader() {
  const { session, disconnectSession } = useBmsSessionContext();
  const location = useLocation();

  const databaseLabel =
    session?.databaseType === 'postgresql' ? 'PostgreSQL' : 'MySQL';

  // The hospital comes from the session, never from a constant: the dashboard
  // is opened by more than one hospital, and the page header already names the
  // connected one. A hardcoded name claimed the wrong hospital.
  const hospitalLabel =
    session?.userInfo.location?.trim() || session?.userInfo.hospitalCode?.trim() || '';

  const userInitial = session?.userInfo.name?.charAt(0).toUpperCase() ?? '?';

  return (
    <header className="app-header">
      {/* Decorative top accent line */}
      <div className="header-accent-line" />

      <div className="header-inner">
        {/* -----------------------------------------------------------------
            Left: Brand
            ----------------------------------------------------------------- */}
        <div className="header-brand">
          <div className="brand-icon">
            <CalendarCheck className="h-5 w-5" />
          </div>
          {/* Not a heading: every page already owns its single <h1>. */}
          <div className="brand-text">
            <div className="brand-title">Appointment Commander</div>
            <div className="brand-subtitle">
              {hospitalLabel ? `${hospitalLabel} · BMS Session` : 'BMS Session'}
            </div>
          </div>
        </div>

        {/* -----------------------------------------------------------------
            Center: Navigation
            ----------------------------------------------------------------- */}
        <nav className="header-nav">
          {NAV_TABS.map((tab) => {
            const isActive =
              tab.path === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(tab.path);

            const Icon = tab.icon;

            return (
              <Link
                key={tab.path}
                to={tab.path}
                className={`nav-tab ${isActive ? 'nav-tab-active' : ''}`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
                {isActive && <span className="nav-tab-indicator" />}
              </Link>
            );
          })}
        </nav>

        {/* -----------------------------------------------------------------
            Right: Session Info
            ----------------------------------------------------------------- */}
        <div className="header-session">
          {session && (
            <>
              {/* Connection status */}
              <div className="session-status">
                <span className="status-dot">
                  <span className="status-dot-ping" />
                  <span className="status-dot-core" />
                </span>
                <span className="status-text">เชื่อมต่อแล้ว</span>
              </div>

              <div className="session-divider" />

              {/* Database badge */}
              <div className="session-database">
                <Database className="h-3.5 w-3.5" />
                <span>{databaseLabel}</span>
              </div>

              <div className="session-divider" />

              {/* User */}
              <div className="session-user">
                <div className="user-avatar">{userInitial}</div>
                <div className="user-info">
                  <span className="user-name">{session.userInfo.name}</span>
                  <span className="user-dept">{session.userInfo.department}</span>
                </div>

              </div>

              {/* Disconnect. The text is hidden on small screens, so the
                  accessible name must come from aria-label. */}
              <button
                type="button"
                onClick={() => {record('exit'); disconnectSession();}}
                className="disconnect-btn"
                aria-label="ออกจากระบบ"
              >
                <LogOut className="h-4 w-4" />
                <span>ออกจากระบบ</span>
              </button>
            </>
          )}
        </div>
      </div>

      <style>{`
        .app-header {
          position: sticky;
          top: 0;
          z-index: 50;
          background: linear-gradient(135deg, #092f40 0%, #074b51 100%);
          border-bottom: 1px solid rgba(255, 255, 255, 0.06);
        }

        .header-accent-line {
          height: 2px;
          background: linear-gradient(90deg, #2dd4bf 0%, #99f6e4 50%, #38bdf8 100%);
        }

        .header-inner {
          display: flex;
          align-items: center;
          justify-content: space-between;
          height: 68px;
          max-width: 1504px;
          margin: auto;
          padding: 0 1.5rem;
        }

        /* Brand. The app name is long, so it truncates instead of wrapping
           out of the fixed-height bar. */
        .header-brand {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          min-width: 0;
        }

        .brand-icon {
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          width: 2.25rem;
          height: 2.25rem;
          background: linear-gradient(135deg, #0d9488 0%, #0891b2 100%);
          border-radius: 0.625rem;
          color: white;
          box-shadow: 0 2px 8px -2px rgba(99, 102, 241, 0.5);
        }

        .brand-text {
          display: flex;
          flex-direction: column;
          min-width: 0;
        }

        .brand-title {
          font-size: 0.9375rem;
          font-weight: 600;
          color: white;
          margin: 0;
          line-height: 1.2;
          letter-spacing: -0.01em;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .brand-subtitle {
          font-size: 0.6875rem;
          color: rgba(255, 255, 255, 0.77);
          letter-spacing: 0.05em;
          text-transform: uppercase;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        /* Navigation */
        .header-nav {
          display: flex;
          align-items: center;
          gap: 0.25rem;
        }

        .nav-tab {
          position: relative;
          display: flex;
          align-items: center;
          gap: 0.5rem;
          padding: 0.5rem 1rem;
          font-size: 0.875rem;
          white-space: nowrap;
          font-weight: 500;
          color: rgba(255, 255, 255, 0.5);
          border-radius: 0.5rem;
          transition: all 0.2s ease;
        }

        .nav-tab:hover {
          color: rgba(255, 255, 255, 0.8);
          background: rgba(255, 255, 255, 0.05);
        }

        .nav-tab-active {
          color: white;
          background: rgba(255, 255, 255, 0.1);
        }

        .nav-tab-indicator {
          position: absolute;
          bottom: -1px;
          left: 1rem;
          right: 1rem;
          height: 2px;
          background: linear-gradient(90deg, #5eead4, #67e8f9);
          border-radius: 1px;
        }

        /* Session */
        .header-session {
          display: flex;
          align-items: center;
          gap: 1rem;
          flex-shrink: 0;
        }

        .session-status {
          display: flex;
          align-items: center;
          gap: 0.5rem;
        }

        .status-dot {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 0.625rem;
          height: 0.625rem;
        }

        .status-dot-ping {
          position: absolute;
          inset: -3px;
          background: #4ade80;
          border-radius: 50%;
          opacity: 0.4;
          animation: ping 2s cubic-bezier(0, 0, 0.2, 1) infinite;
        }

        .status-dot-core {
          width: 0.625rem;
          height: 0.625rem;
          background: #4ade80;
          border-radius: 50%;
          box-shadow: 0 0 4px #4ade80;
        }

        @keyframes ping {
          75%, 100% {
            transform: scale(2);
            opacity: 0;
          }
        }

        .status-text {
          font-size: 0.75rem;
          font-weight: 500;
          color: rgba(255, 255, 255, 0.7);
        }

        .session-divider {
          width: 1px;
          height: 20px;
          background: rgba(255, 255, 255, 0.1);
        }

        .session-database {
          display: flex;
          align-items: center;
          gap: 0.375rem;
          padding: 0.375rem 0.75rem;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 0.375rem;
          font-size: 0.6875rem;
          font-weight: 500;
          color: rgba(255, 255, 255, 0.7);
          text-transform: uppercase;
          letter-spacing: 0.05em;
        }

        .session-user {
          display: flex;
          align-items: center;
          gap: 0.625rem;
          padding: 0.25rem;
          padding-right: 0.5rem;
          background: rgba(255, 255, 255, 0.05);
          border-radius: 2rem;
          max-width: 18rem;
        }

        .session-user:hover {
          background: rgba(255, 255, 255, 0.08);
        }

        .user-avatar {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 2rem;
          height: 2rem;
          background: linear-gradient(135deg, #0d9488 0%, #0891b2 100%);
          border-radius: 50%;
          font-size: 0.75rem;
          font-weight: 600;
          color: white;
        }

        .user-info {
          min-width: 0;
          display: flex;
          flex-direction: column;
        }

        .user-name, .user-dept {
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
        }

        .user-name {
          font-size: 0.8125rem;
          font-weight: 500;
          color: white;
          line-height: 1.2;
        }

        .user-dept {
          font-size: 0.625rem;
          color: rgba(255, 255, 255, 0.77);
          line-height: 1.2;
        }

        .disconnect-btn {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          padding: 0.5rem 0.875rem;
          background: transparent;
          border: 1px solid rgba(255, 255, 255, 0.28);
          border-radius: 0.5rem;
          font-size: 0.75rem;
          font-weight: 500;
          color: rgba(255, 255, 255, 0.95);
          cursor: pointer;
          transition: all 0.2s ease;
        }

        .disconnect-btn:hover {
          background: rgba(239, 68, 68, 0.1);
          border-color: rgba(239, 68, 68, 0.5);
          color: #ef4444;
        }

        @media (max-width: 1050px) {
          .user-info, .session-database { display: none; }
        }

        @media (max-width: 768px) {
          .header-inner {
            padding: 0 1rem;
          }

          .session-database,
          .session-divider,
          .status-text {
            display: none;
          }

          .disconnect-btn span {
            display: none;
          }

          .disconnect-btn {
            padding: 0.5rem;
          }
        }

        /* Narrow phones: the brand, the tab and the session controls cannot
           share one 60px row without pushing the disconnect button off-screen,
           so the tab moves to a row of its own and the bar grows. */
        @media (max-width: 480px) {
          .header-inner {
            flex-wrap: wrap;
            height: auto;
            min-height: 68px;
          max-width: 1504px;
          margin: auto;
            padding: 0.5rem 0.75rem 0.375rem;
            row-gap: 0.25rem;
          }

          .header-brand {
            flex: 1 1 auto;
          }

          .header-nav {
            order: 3;
            flex-basis: 100%;
          }

          .header-session {
            gap: 0.5rem;
          }

          /* Avatar only: the user pill opens no menu, so drop its text and chevron. */
          .user-info,
          .session-user > svg {
            display: none;
          }

          .session-user {
            padding: 0.25rem;
          }
        }
      `}</style>
    </header>
  );
}

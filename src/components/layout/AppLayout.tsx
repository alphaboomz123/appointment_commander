// =============================================================================
// BMS Session KPI Dashboard - App Layout
// Top-level layout wrapper with refined spacing and background
// =============================================================================

import type { ReactNode } from 'react';
import { AppHeader } from '@/components/layout/AppHeader';

interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  return (
    <div className="min-h-screen bg-[hsl(var(--canvas))] text-foreground">
      <AppHeader />
      <main className="px-3 py-5 sm:px-6 lg:px-8 lg:py-7">{children}</main>
      <footer className="border-t bg-card px-4 py-4 text-center text-sm text-slate-600">
        ผู้พัฒนาระบบ <strong>นายยุทธรัฐ หงษ์ทองคำ</strong> · นักวิชาการคอมพิวเตอร์ กลุ่มงานสุขภาพดิจิทัล โรงพยาบาลเสนา
      </footer>
    </div>
  );
}

// =============================================================================
// Login Form - Professional Hospital Dashboard Authentication
// Split-screen design with branding and clean form
// =============================================================================

import { ThemeSwitch } from '@/components/layout/ThemeSwitch';
import { useState } from 'react';
import { LoadingSpinner } from '@/components/layout/LoadingSpinner';
import { CalendarCheck, ArrowRight, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface LoginFormProps {
  onConnect: (sessionId: string) => Promise<boolean>;
  error?: Error | null;
  isConnecting: boolean;
}

export function LoginForm({ onConnect, error, isConnecting }: LoginFormProps) {
  const [sessionId, setSessionId] = useState(import.meta.env.BMS_SESSION_ID || '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = sessionId.trim();
    if (!trimmed) return;
    await onConnect(trimmed);
  };

  const [visible, setVisible] = useState(false);

  return (
    <main className="grid min-h-dvh place-items-center bg-[#edf4f5] dark:bg-background px-4 py-16 text-foreground [--ring:175_85%_30%]">
      <div className="absolute right-4 top-3"><ThemeSwitch /></div>
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-card shadow-xl shadow-teal-950/10">
        <header className="relative isolate overflow-hidden bg-linear-to-br from-[#092f40] to-[#07615f] p-6 text-white sm:p-8">
          <CalendarCheck className="absolute -right-7 -bottom-9 -z-10 size-44 -rotate-12 text-white/10" aria-hidden="true" />
          <div className="mb-6 flex items-center gap-2 text-sm font-semibold text-white">
            <CalendarCheck size={20} /> Appointment Commander
          </div>
          <h1 className="text-2xl font-bold">ระบบติดตามนัดหมาย</h1>
          <p className="mt-1 text-sm text-white">ดูตารางแพทย์ ปฏิทินคลินิก และภาพรวมการนัด</p>
        </header>
        <form onSubmit={handleSubmit} className="space-y-5 p-6 sm:p-8">
          <div>
            <label htmlFor="session-id" className="font-semibold">รหัสเซสชัน BMS</label>
            <div className="relative mt-2">
              <Input
                id="session-id"
                type={visible ? 'text' : 'password'}
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
                placeholder="วางรหัสเซสชันจาก HOSxP"
                disabled={isConnecting}
                autoComplete="off"
                spellCheck={false}
                className="h-12 rounded-xl pr-12"
              />
              <Button type="button" variant="ghost" size="icon"
                className="absolute right-1 top-1 size-10 text-slate-600"
                aria-label={visible ? 'ซ่อนรหัส' : 'แสดงรหัส'}
                onClick={() => setVisible(!visible)}>
                {visible ? <EyeOff /> : <Eye />}
              </Button>
            </div>
            <p className="mt-2 text-sm text-slate-600">ดูรหัสได้จาก URL ของ HOSxP หรือติดต่อผู้ดูแลระบบ</p>
          </div>
          {error && (
            <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm break-words text-red-800">
              <strong>เชื่อมต่อไม่สำเร็จ</strong>
              <p>{error.message}</p>
            </div>
          )}
          <Button type="submit" disabled={isConnecting || !sessionId.trim()}
            className="h-12 w-full rounded-xl bg-teal-700 text-white text-base hover:bg-teal-800">
            {isConnecting ? <><LoadingSpinner size="sm" /> กำลังเชื่อมต่อ...</> : <>เชื่อมต่อ <ArrowRight /></>}
          </Button>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
            <span className="flex items-center gap-1"><ShieldCheck size={17} /> ดูข้อมูลอย่างเดียว</span>
            <a href="https://hosxp.net" target="_blank" rel="noopener noreferrer" className="text-teal-800 underline underline-offset-4">ช่วยเหลือ HOSxP</a>
          </div>
        </form>
      </div>
    </main>
  );
}

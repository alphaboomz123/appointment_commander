import { useLayoutEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { record } from '@/utils/activity';

const key = 'appointment.theme';
function preference() {
  try { return localStorage.getItem(key) === 'dark'; } catch { return false; }
}

export function ThemeSwitch() {
  const [dark,setDark] = useState(preference);
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark',dark);
  },[dark]);
  const label = dark ? 'ธีมสว่าง' : 'ธีมมืด';
  function toggle() {
    const next = dark ? 'light' : 'dark';
    setDark(!dark);
    try { localStorage.setItem(key,next); } catch { /* Keep the current page usable. */ }
    record(next);
  }
  return <button type="button" onClick={toggle} aria-label={label} title={label}
    className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border bg-card px-3 text-sm font-semibold text-foreground shadow-sm hover:bg-muted">
    {dark ? <Sun size={18} /> : <Moon size={18} />}<span className="hidden sm:inline">{label}</span>
  </button>;
}

// Store only fixed event codes and timestamps, never user input, SQL or record identifiers.
export const events = {
  doctor: 'เปิดตารางรายแพทย์',
  clinic: 'เปิดปฏิทินรายคลินิก',
  overview: 'เปิดภาพรวม',
  guide: 'เปิดคู่มือการใช้งาน',
  log: 'เปิดประวัติการใช้งาน',
  doctorDay: 'เลือกวันนัดรายแพทย์',
  clinicDay: 'เลือกวันนัดรายคลินิก',
  slot: 'ดูรายชื่อตามช่วงเวลา',
  timeline: 'เปิดไทม์ไลน์',
  filter: 'เปลี่ยนตัวกรองภาพรวม',
  drill: 'ดูรายละเอียดจากกราฟ',
  export: 'สั่งดาวน์โหลด Excel',
  refresh: 'ขอโหลดข้อมูลใหม่',
  dark: 'เลือกธีมมืด',
  light: 'เลือกธีมสว่าง',
  exit: 'กดออกจากระบบ',
} as const;

export type Action = keyof typeof events;
export type Entry = { action: Action; time: number };
const key = 'appointment.activity.v1';
const change = 'appointment:activity';
let temporary: Entry[] | undefined;

export function readActivity(): Entry[] {
  if (temporary) return temporary;
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(data) ? data.filter(e => e && typeof e.action === 'string' &&
      Object.hasOwn(events,e.action) && Number.isSafeInteger(e.time) && e.time > 0 && e.time < 8640000000000000)
      .slice(0,200).map(({action,time}) => ({action,time})) : [];
  } catch { return []; }
}

export function record(action:Action) {
  const entries = [{action,time:Date.now()},...readActivity()].slice(0,200);
  try {
    localStorage.setItem(key, JSON.stringify(entries));
    temporary = undefined;
  } catch { temporary = entries; }
  window.dispatchEvent(new Event(change));
}

export function memoryOnly() { return !!temporary; }

export function watchActivity(listener:()=>void) {
  window.addEventListener(change,listener);
  window.addEventListener('storage',listener);
  return () => {
    window.removeEventListener(change,listener);
    window.removeEventListener('storage',listener);
  };
}

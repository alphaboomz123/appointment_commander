import type { AppointmentRow } from '@/services/appointmentService';
import { normalizeTime } from './appointmentUtils';
import { buildSpreadsheetXml, downloadSpreadsheetXml, type SheetSpec } from './excelExport';
import type { CalendarDay } from './clinicCalendarUtils';

export type Step = 30 | 60;
export function clock(minutes: number) {
  return [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, '0')).join(':');
}

export function scheduleSlots(rows: AppointmentRow[], step: Step) {
  const buckets = new Map<number, AppointmentRow[]>();
  for (let i = 420; i < 1200; i += step) buckets.set(i, []);
  for (const row of rows) {
    const time = normalizeTime(row.nexttime);
    const minute = time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) : -1;
    const start = minute < 0 ? 1440 : Math.floor(minute / step) * step;
    if (!buckets.has(start)) buckets.set(start, []);
    buckets.get(start)!.push(row);
  }
  return Array.from(buckets).sort(([a], [b]) => a - b).map(([start, items]) => ({
    start, items,
    label: start === 1440 ? 'ไม่ระบุเวลา' : clock(start) + ' – ' + clock(start + step) + ' น.',
    extra: start !== 1440 && (start < 420 || start >= 1200),
  }));
}

export function exportDay(date: string, title: string, slots: ReturnType<typeof scheduleSlots>, days: CalendarDay[]) {
  const sheets: SheetSpec[] = [
    {
      name: 'จำนวนตามเวลา',
      columns: [{key:'title', header:'รายการ',width:220},{key:'date',header:'วันที่'}, {key:'label',header:'ช่วงเวลา'}, {key:'count',header:'นัด (ราย)',type:'Number'}],
      rows: slots.map(slot => ({title,date,label:slot.label,count:slot.items.length})),
    },
    {
      name:'รายชื่อนัด',
      columns: [
        ['nextdate','วันนัด'],['nexttime','เวลานัด'],['hn','HN'],['patientName','ชื่อผู้ป่วย'],
        ['doctorName','แพทย์'],['clinicName','คลินิก'],['departmentName','จุดบริการ'],['statusName','สถานะนัด'],
      ].map(([key,header]) => ({key,header,width:155})),
      rows: slots.flatMap(slot => slot.items.map(row => ({...row}))),
    },
  ];
  if (!slots.length) sheets.length = 0;
  if (days.length) sheets.push({
    name:'ปฏิทินเดือน',
    columns:[{key:'title',header:'รายการ',width:220},{key:'date',header:'วันที่'}, {key:'booked',header:'นัด (ราย)',type:'Number'}, {key:'limit',header:'กำหนด (ราย)'}],
    rows:days.filter(d => d.inMonth).map(d => ({title,date:d.date,booked:d.booked,limit:d.limit ?? ''})),
  });
  downloadSpreadsheetXml(buildSpreadsheetXml(sheets), 'appointments-' + date + '.xls');
}

import { record } from '@/utils/activity';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, FileSpreadsheet, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useBmsSessionContext } from '@/contexts/BmsSessionContext';
import { fetchAllAppointmentsForExport, type ExportResult, type AppointmentRow } from '@/services/appointmentService';
import { formatThaiDayFull, formatTime, statusBadgeMeta } from '@/utils/appointmentUtils';
import { findDuplicateHns } from '@/utils/doctorTodayUtils';
import { exportDay, scheduleSlots, type Step } from '@/utils/daySchedule';
import type { CalendarDay } from '@/utils/clinicCalendarUtils';
import { VisitDetails } from './VisitDetails';

interface Props {
  rows:AppointmentRow[];
  date:string;
  title:string;
  days:CalendarDay[];
  calendar?:ReactNode;
  truncated?:boolean;
  onRetry?:()=>void;
  step:Step;
  setStep:(step:Step)=>void;
}

export function DaySchedule({rows,date,title,days,calendar,truncated,onRetry,step,setStep}:Props) {
  const [selected,select] = useState<number|null>(null);
  const [expanded,expand] = useState<number|null>(null);
  const list = useRef<HTMLDivElement>(null);
  const chart = useRef<HTMLElement>(null);
  const slots = scheduleSlots(rows,step);
  const max = Math.max(1,...slots.map(s => s.items.length));
  const duplicates = new Set(findDuplicateHns(rows));
  const active = slots.find(s => s.start === selected);
  const shown = active ? [active] : slots.filter(s => s.items.length);
  const arrived = rows.filter(r => r.statusId === 2).length;
  function choose(value:number|null) {
    if (value !== null) record('slot');
    select(value);
    expand(null);
    list.current?.focus({preventScroll:true});
    list.current?.scrollIntoView?.({block:'start'});
  }
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-teal-50 px-4 py-3">
      <div className="mr-auto">
        <p className="font-semibold text-teal-950">{title} · {formatThaiDayFull(date)}</p>
        <p className="text-sm">นัดทั้งหมด <strong>{rows.length} ราย</strong> · สถานะมารับบริการแล้ว {arrived} ราย</p>
      </div>
      {onRetry && <Button variant="outline" onClick={() => {record('refresh'); onRetry();}}><RefreshCw />โหลดใหม่</Button>}
      <Button disabled={truncated} onClick={() => exportDay(date,title,slots,days)}><FileSpreadsheet />ส่งออก Excel</Button>
    </div>
    {truncated && <p role="alert" className="text-amber-800">ข้อมูลเกินขีดจำกัด แสดงเฉพาะนัดที่โหลดได้ จึงปิดการส่งออกเพื่อป้องกันยอดคลาดเคลื่อน</p>}
    <div className={calendar ? 'grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : ''}>
      {calendar}
      <section className="min-w-0 scroll-mt-32 rounded-xl border p-3" ref={chart}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">จำนวนนัดรายช่วงเวลา ({step === 60 ? '1 ชั่วโมง' : '30 นาที'})</h3>
          <div className="flex gap-1">
            {([60,30] as const).map(n => <Button key={n} variant={step === n ? 'default' : 'outline'} size="sm"
              aria-pressed={step === n} onClick={() => {setStep(n);select(null);expand(null);}}>{n === 60 ? '1 ชั่วโมง' : '30 นาที'}</Button>)}
          </div>
        </div>
        <p className="mb-2 text-xs text-muted-foreground">เลือกช่วงเวลาเพื่อดูรายชื่อ · สีส้มคือนัดนอกช่วง 07:00–20:00 น.</p>
        <div className="max-h-[30rem] overflow-y-auto pr-1">
          {slots.map(s => <button key={s.start} type="button" disabled={!s.items.length}
            aria-label={s.label + ' ' + s.items.length + ' ราย'} aria-pressed={active === s}
            onClick={() => choose(s.start)}
            className={`flex min-h-9 lg:min-h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-xs tabular-nums enabled:cursor-pointer enabled:hover:bg-teal-50 disabled:text-slate-500 sm:text-sm ${active === s ? 'bg-teal-100 ring-1 ring-inset ring-teal-600' : ''}`}>
            <span className={s.extra ? 'font-semibold text-orange-800' : ''}>{s.label}</span>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
              <span className={`block h-full rounded-full ${s.extra ? 'bg-orange-500' : 'bg-teal-600'}`} style={{width:(100*s.items.length/max)+'%'}} />
            </span>
            <strong className="w-10 text-right">{s.items.length}</strong>
          </button>)}
        </div>
      </section>
    </div>
    <div ref={list} tabIndex={-1} className="scroll-mt-32 space-y-3 rounded-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">รายชื่อนัด · {active?.label ?? 'ทั้งวัน'}</h3>
        {active && <>
          <Button size="sm" variant="outline" onClick={() => choose(null)}>ดูทั้งวัน</Button>
          <Button size="sm" disabled={truncated} onClick={() => exportDay(date,title,[active],[])}>Excel เฉพาะช่วงนี้</Button>
        </>}
        <Button size="sm" variant="outline" onClick={() => chart.current?.scrollIntoView({block:'start'})}>กลับไปเลือกเวลา</Button>
      </div>
      {duplicates.size > 0 && <p className="text-sm text-amber-800">พบ HN ที่มีนัดซ้ำในวันนี้ {duplicates.size} ราย</p>}
      {!rows.length && <p className="p-4 text-center text-muted-foreground">ไม่มีนัดในวันที่เลือก</p>}
      {shown.map(s => <div key={s.start} className="overflow-hidden rounded-lg border">
        <div className="flex justify-between bg-slate-100 px-4 py-2 text-sm font-semibold"><span>{s.label}</span><span>{s.items.length} นัด</span></div>
        {s.items.map(row => {
          const meta = statusBadgeMeta(row.statusId,row.statusName);
          const open = expanded === row.oappId;
          return <div key={row.oappId} className="border-t">
            <button type="button" aria-expanded={open} onClick={() => {if (!open) record('timeline'); expand(open ? null : row.oappId);}}
              className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left text-sm hover:bg-teal-50">
              <strong className="tabular-nums text-primary">{formatTime(row.nexttime)}</strong>
              <span className="min-w-0 flex-1 basis-48">
                <strong className="block">{row.patientName}</strong>
                <span className="text-xs text-muted-foreground">HN {row.hn} · {row.doctorName} · {row.clinicName} · {row.departmentName}</span>
                {duplicates.has(row.hn.trim()) && <span className="ml-2 text-amber-800">HN ซ้ำ</span>}
              </span>
              <Badge variant="outline" className={meta.className}>{meta.label}</Badge>
              <span className="flex items-center gap-1 font-medium text-primary">ไทม์ไลน์ <ChevronDown className={open ? 'rotate-180' : ''} size={16}/></span>
            </button>
            {open && <div className="bg-slate-50 p-4 text-sm"><VisitDetails row={row} /></div>}
          </div>;
        })}
      </div>)}
    </div>
  </div>;
}

export function ClinicDay({clinic,doctor,date,title,days,step,setStep,onRetry,calendar}:Omit<Props,'rows'> & {clinic:string;doctor:string}) {
  const {connectionConfig,marketplaceToken} = useBmsSessionContext();
  const [result,setResult] = useState<ExportResult>();
  const [failed,setFailed] = useState(false);

  useEffect(() => {
    let active = true;

    if (connectionConfig) fetchAllAppointmentsForExport(connectionConfig,marketplaceToken,{
      startDate:date,endDate:date,clinicCode:clinic,doctorCode:doctor,depcode:'',statusId:null,search:'',
    }).then(data => {if (active) setResult(data);}).catch(() => {if (active) setFailed(true);});
    return () => {active = false;};
  },[clinic,doctor,date,connectionConfig,marketplaceToken]);
  if (result) return <DaySchedule {...result} calendar={calendar} date={date} title={title} days={days} step={step} setStep={setStep} onRetry={onRetry}/>;
  return <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
    {calendar}
    {failed || !connectionConfig ? <p role="alert">โหลดนัดคลินิกไม่สำเร็จ <Button onClick={onRetry}>ลองใหม่อีกครั้ง</Button></p>

      : <p className="rounded-xl border bg-muted/40 p-6 text-center" role="status">กำลังโหลดนัดคลินิก…</p>}
  </div>;
}

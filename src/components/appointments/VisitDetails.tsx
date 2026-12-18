import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { AppointmentRow } from '@/services/appointmentService';
import { useBmsSessionContext } from '@/contexts/BmsSessionContext';
import { fetchTimeline, fetchVisits, timeline, type Visit } from '@/services/visitTimeline';
import { buildSpreadsheetXml, downloadSpreadsheetXml } from '@/utils/excelExport';

function time(ms:number|null, day:string) {
  if (ms === null) return 'ไม่พบเวลา';
  const date = new Date(ms);
  const h = date.toTimeString().slice(0,5);
  return date.toLocaleDateString('sv-SE') === day ? h : date.toLocaleDateString('th-TH') + ' ' + h;
}

function VisitFlow({visit,row}:{visit:Visit;row:AppointmentRow}) {
  const {connectionConfig,marketplaceToken} = useBmsSessionContext();
  const [data,setData] = useState<Awaited<ReturnType<typeof fetchTimeline>>>();
  const [failed,setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    if (connectionConfig) fetchTimeline(connectionConfig,marketplaceToken,row.nextdate,visit)
      .then(value => { if (active) setData(value); })
      .catch(() => { if (active) setFailed(true); });
    return () => {active = false;};
  },[connectionConfig,marketplaceToken,row.nextdate,visit]);
  const {opened,closed,points} = data ?? timeline(row.nextdate,visit,[]);
  const show = (value:number|null) => time(value,row.nextdate);
  const gap = (at:number,i:number) => i ? Math.round((at-points[i-1].at)/60000) : '';
  function exportFlow() {
    downloadSpreadsheetXml(buildSpreadsheetXml([{
      name:'ไทม์ไลน์',
      columns:[['date','วันนัด'],['hn','HN'],['vn','VN'],['match','ความเชื่อมโยง'],['label','เหตุการณ์'],['time','เวลา'],['gap','ห่างจากก่อนหน้า (นาที)'],['wait','รอ (นาที)'],['duration','เริ่มถึงสิ้นสุด (นาที)']]
        .map(([key,header]) => ({key,header,width:160})),
      rows:points.map((p,i) => ({...p,date:row.nextdate,hn:row.hn,vn:visit.vn,match:visit.linked ? 'ตรงกับนัด' : 'วันเดียวกัน ยังไม่ยืนยัน',time:show(p.at),gap:gap(p.at,i)})),
    }]),'visit-' + row.nextdate + '.xls');
  }
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-3 font-semibold">
      <span>เปิด Visit {show(opened)}</span>
      <span>สิ้นสุด {closed === null ? 'ยังไม่พบเวลาปิด Visit' : show(closed)}</span>
      {opened !== null && closed !== null && <span>รวม {Math.round((closed-opened)/60000)} นาที</span>}
      <Button size="sm" variant="outline" disabled={!data || !points.length} onClick={exportFlow}>Excel ไทม์ไลน์</Button>
    </div>
    {!data && !failed && <p role="status">กำลังโหลดเวลาบริการ…</p>}
    {(failed || data?.partial) && <p className="text-amber-800">{failed ? 'โหลดข้อมูลจุดบริการไม่สำเร็จ' : 'ตรวจสอบโครงสร้างข้อมูลไม่ได้ แสดงเฉพาะจุดที่อ่านได้'}</p>}
    <ol className="ml-2 border-l-2 border-teal-200">
      {points.map((p,i) => <li key={i} className="relative flex flex-wrap items-center gap-x-4 gap-y-1 py-2 pl-5">
        <span className="absolute -left-[6px] size-2.5 rounded-full bg-teal-700" />
        <strong className="tabular-nums">{show(p.at)}</strong>
        <span>{p.label}</span>
        {p.wait !== undefined && <span className="rounded bg-amber-100 px-2 text-amber-950">รอ {p.wait} นาที</span>}
        {p.duration !== undefined && <span className="rounded bg-teal-100 px-2 text-teal-950">{p.label === 'สั่งแล็บ' ? 'ถึงรายงานผล' : 'ใช้เวลา'} {p.duration} นาที</span>}
        {i > 0 && <small className="text-muted-foreground">ห่างจากก่อนหน้า {gap(p.at,i)} นาที</small>}
      </li>)}
    </ol>
    <p className="text-xs text-muted-foreground">เวลารอคำนวณจากเวลาเข้าคิวถึงเริ่มบริการที่จุดเดียวกัน ช่วงห่างระหว่างเหตุการณ์อาจรวมเวลารับบริการด้วย</p>
  </div>;
}

export function VisitDetails({row}:{row:AppointmentRow}) {
  const {connectionConfig,marketplaceToken} = useBmsSessionContext();
  const [visits,setVisits] = useState<Visit[]>();
  const [failed,setFailed] = useState(false);
  const [selected,setSelected] = useState(0);
  useEffect(() => {
    let active = true;
    if (connectionConfig && row.hn) fetchVisits(connectionConfig,marketplaceToken,row)
      .then(result => { if (active) setVisits(result); })
      .catch(() => {if (active) setFailed(true);});
    return () => {active=false;};
  },[connectionConfig,marketplaceToken,row]);
  if (!connectionConfig || !row.hn || failed) return <p role="alert">ตรวจสอบ Visit ไม่สำเร็จ กรุณาตรวจสิทธิ์การอ่านข้อมูลแล้วลองใหม่</p>;
  if (!visits) return <p role="status">กำลังตรวจสอบ Visit…</p>;
  if (!visits.length) return <p>ยังไม่พบการเปิด Visit ในวันนัด · สถานะนัด {row.statusName}</p>;
  return <div className="space-y-3">
    <p className={visits[0].linked ? 'text-teal-800' : 'text-amber-800'}>
      {visits[0].linked ? 'พบ Visit ที่เชื่อมกับนัดนี้' : 'พบ Visit ของ HN นี้ในวันนัด แต่ยังยืนยันไม่ได้ว่าตรงกับนัดนี้'}
    </p>
    <div className="flex flex-wrap gap-2">
      {visits.map((v,i) => <Button key={v.vn} variant={i === selected ? 'default' : 'outline'} size="sm" aria-pressed={i === selected} onClick={() => setSelected(i)}>
        VN {v.vn} · {v.opened.slice(0,5)} {v.department}
      </Button>)}
    </div>
    <VisitFlow key={visits[selected].vn} visit={visits[selected]} row={row} />
  </div>;
}

import { useEffect, useState } from 'react';
import { BookOpen, History, Stethoscope, Hospital, ChartColumn, Clock3, FileSpreadsheet, Moon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { events, memoryOnly, readActivity, watchActivity } from '@/utils/activity';

const topics = [
  [Stethoscope,'รายแพทย์','ค้นหาแพทย์ด้วยชื่อหรือรหัส เลือกวันในปฏิทิน แล้วเลือกคลินิกหรือจุดบริการได้ กดวันนี้เพื่อกลับมาดูนัดของวันปัจจุบัน'],
  [Hospital,'รายคลินิก','เลือกคลินิกและแพทย์ที่ต้องการ กดวันที่เพื่อเปิดกราฟ ตัวเลขแสดงนัดเทียบกับจำนวนที่กำหนด สีแดงคือเกินกำหนด สีเหลืองคือเต็ม สีเขียวคือยังว่าง เมื่อเลือกแพทย์ ยอดนัดจะเปลี่ยนตามแพทย์ แต่จำนวนที่กำหนดยังคงเป็นของทั้งคลินิก'],
  [Clock3,'รายชื่อและเวลารอ','เลือก 30 นาทีหรือ 1 ชั่วโมง กดแถบเวลาที่มีนัดเพื่อดูรายชื่อ กดชื่อเพื่อเปิดไทม์ไลน์ ถ้าพบหลาย Visit ให้ตรวจสอบวัน เวลา และจุดบริการก่อนเลือก เวลารอใช้เวลาเข้าคิวถึงเริ่มบริการที่จุดเดียวกัน ช่วงห่างระหว่างเหตุการณ์อาจรวมเวลาบริการ'],
  [ChartColumn,'ภาพรวม','เลือกช่วงวันและตัวกรอง กดแท่งกราฟเพื่อจำกัดรายการตามวันหรือชั่วโมง แล้วกดไปที่รายการนัดเพื่อดูผล ตัวเลขสรุปยังแสดงทั้งช่วง กดล้างตัวกรองเพื่อกลับสู่ค่าเริ่มต้น'],
  [FileSpreadsheet,'ส่งออก Excel','กดส่งออก Excel ที่หน้าที่ต้องการ หรือเลือกช่วงเวลาแล้วกด Excel เฉพาะช่วงนี้ ในไทม์ไลน์ใช้ปุ่ม Excel ไทม์ไลน์ เก็บไฟล์ที่มีข้อมูลผู้ป่วยเฉพาะในพื้นที่ที่โรงพยาบาลอนุญาต'],
  [Moon,'ธีมและประวัติ','ใช้ปุ่มดวงจันทร์หรือดวงอาทิตย์เพื่อเปลี่ยนธีม เบราว์เซอร์จะจำค่าที่เลือก เมนู Log แสดงกิจกรรมในเบราว์เซอร์นี้ เมื่อใช้งานเสร็จให้กดออกจากระบบ'],
] as const;

export function Guide() {
  return <section className="space-y-4">
    <h2 className="flex items-center gap-2 text-xl font-semibold"><BookOpen className="text-primary" />คู่มือการใช้งาน</h2>
    <div className="grid gap-4 md:grid-cols-2">
      {topics.map(([Icon,title,body]) => <Card key={title}>
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-3 text-lg">
          <Icon className="text-primary" size={21}/>{title}
        </CardTitle></CardHeader>
        <CardContent className="leading-7 text-muted-foreground">{body}</CardContent>
      </Card>)}
    </div>
  </section>;
}

export function ActivityLog() {
  const [entries,setEntries] = useState(readActivity);
  const [action,setAction] = useState('');
  useEffect(() => watchActivity(() => setEntries(readActivity())),[]);
  const visible = entries.filter(e => !action || e.action === action);
  return <Card>
    <CardHeader>
      <CardTitle className="flex items-center gap-2 text-xl"><History className="text-primary" />ประวัติการใช้งาน</CardTitle>
      <p className="text-sm text-muted-foreground">เก็บ 200 เหตุการณ์ล่าสุดในเบราว์เซอร์นี้ รวมผู้ใช้เครื่องเดียวกัน ไม่ระบุผู้ใช้งานหรือผู้ป่วย ข้อมูลอาจหายเมื่อล้างข้อมูลเว็บไซต์</p>
      {memoryOnly() && <p role="status">เบราว์เซอร์ปิดการบันทึก แสดงเฉพาะข้อมูลชั่วคราว</p>}
    </CardHeader>
    <CardContent>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <select aria-label="ประเภทกิจกรรม" className="h-10 rounded-lg border bg-background px-3 text-sm" value={action} onChange={e=>setAction(e.target.value)}>
          <option value="">ทุกกิจกรรม</option>
          {Object.entries(events).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <span className="text-sm text-muted-foreground">{visible.length} รายการ · ล่าสุดก่อน</span>
      </div>
      {!visible.length && <p className="p-6 text-center">ไม่พบกิจกรรม</p>}
      <ol className="divide-y">
        {visible.map((e,i) => <li key={i} className="grid gap-1 px-3 py-3 text-sm odd:bg-muted/50 sm:grid-cols-[15rem_1fr]">
          <time className="tabular-nums text-muted-foreground">{new Date(e.time).toLocaleString('th-TH',{dateStyle:'medium',timeStyle:'medium'})}</time>
          <span>{events[e.action]}</span>
        </li>)}
      </ol>
    </CardContent>
  </Card>;
}

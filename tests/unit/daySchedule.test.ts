import { describe,it,expect } from 'vitest';
import { scheduleSlots } from '@/utils/daySchedule';
import { timeline, eventSql } from '@/services/visitTimeline';
import { assertReadOnlySql, toAppointmentRow } from '@/services/appointmentService';

const day = '2026-12-18';
const visit = {vn:'test',opened:'07:00:00',closed:'',linked:false,department:''};
describe('schedule and visit timing',()=>{
  it('keeps empty service hours plus early, late and untimed groups',()=>{
    const rows = ['06:59','07:00','07:29','07:30','19:59','20:00','23:59',null].map(nexttime=>toAppointmentRow({nexttime}));
    const slots = scheduleSlots(rows,30);
    expect(slots).toHaveLength(30);
    expect(slots.filter(s=>s.extra).map(s=>s.start)).toEqual([390,1200,1410]);
    expect(slots[1].items).toHaveLength(2);
    expect(slots.at(-1)?.label).toBe('ไม่ระบุเวลา');
    expect(slots.flatMap(s=>s.items)).toHaveLength(8);
    expect(scheduleSlots([],60)).toHaveLength(13);
  });
  it('computes wait and service from matching clocks, never from a generic gap',()=>{
    const t = timeline(day,visit,[{stage:'คัดกรอง',queued:'07:10',started:'07:25',ended:'07:31'},
      {stage:'จ่ายยา',started:'09:10'},{stage:'ผิดเวลา',started:'06:10'}]);
    expect(t.points).toHaveLength(5);
    expect(t.points[2]).toMatchObject({wait:15,duration:6});
    expect(t.points[4].wait).toBeUndefined();
    expect(t.closed).toBeNull();
  });
  it('allows a documented overnight finish and rejects reversed times',()=>{
    const t = timeline(day,{...visit,closed:'2026-12-19 01:00:00'},[{stage:'จุด',started:'08:50',ended:'07:30',queued:'09:00'}]);
    expect((t.closed! - t.opened!)/60000).toBe(1080);
    expect(t.points.find(p=>p.label === 'จุด')?.duration).toBeUndefined();
    expect(t.points.every(p=>p.wait===undefined)).toBe(true);
  });
  it.each([true,false])('only uses known available fields and bound VN (%s)',mysql=>{
    const sql=eventSql(new Set(['opdscreen.vn','opdscreen.begintime','opdscreen.endtime','opd_dep_queue.vn','opd_dep_queue.queue_time']),mysql);
    expect(sql).toContain('t.vn = :vn');
    expect(sql).not.toContain('lab_head');
    expect(()=>assertReadOnlySql(sql)).not.toThrow();
  });
});

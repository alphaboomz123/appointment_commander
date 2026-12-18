import { describe,it,expect,vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ClinicCalendarView } from '@/components/appointments/ClinicCalendarView';
import { analyzeMonthLoad, buildCalendarMonth } from '@/utils/clinicCalendarUtils';

const config = {databaseType:'postgresql'};
vi.mock('@/contexts/BmsSessionContext',()=>({useBmsSessionContext:()=>({connectionConfig:config})}));
vi.mock('@/services/bmsSession',()=>({executeSqlViaApi:vi.fn(async(sql:string)=>{
  if (sql.includes('information_schema')) return {data:['opdscreen.vn','opdscreen.begintime','opdscreen.endtime','ovst.oapp_id'].map(v=>({table_name:v.split('.')[0],column_name:v.split('.')[1]}))};
  if(sql.includes('JOIN ovst')) return {data:[{vn:'A',linked:1,vsttime:'07:00'}]};
  if(sql.includes('FROM opdscreen')) return {data:[{stage:'คัดกรอง',started:'07:30',ended:'07:38'}]};
  return {data:[{oapp_id:1,hn:'TEST1',nexttime:'09:35',nextdate:'2026-12-18',oapp_status_id:2},
    {oapp_id:2,hn:'TEST2',nexttime:'09:05',nextdate:'2026-12-18',oapp_status_id:1}]};
})}));
describe('clinic drill down',()=>{
  it('opens a day, filters by half hour and shows documented event duration',async()=>{
    const days=buildCalendarMonth('2026-12-18',[{date:'2026-12-18',count:2}],[]);
    render(<ClinicCalendarView clinics={[{code:'001',name:'คลินิก'}]} selectedClinic="001" selectedDoctor=""
      selectedDate="2026-12-18" doctors={[]} days={days} analysis={analyzeMonthLoad(days)}
      onSelectClinic={vi.fn()} onSelectDoctor={vi.fn()} onPreviousMonth={vi.fn()} onNextMonth={vi.fn()} />);
    fireEvent.click(screen.getByRole('gridcell',{name:/นัด 2 ราย/}));
    fireEvent.click(await screen.findByRole('button',{name:'30 นาที'}));
    fireEvent.click(screen.getByRole('button',{name:/09:30 – 10:00/}));
    expect(screen.queryByText(/TEST2/)).toBeNull();
    fireEvent.click(screen.getByText(/TEST1/));
    expect(await screen.findByText('ใช้เวลา 8 นาที')).toBeInTheDocument();
    expect(screen.getByText(/ยังไม่พบเวลาปิด Visit/)).toBeInTheDocument();
    expect(screen.getByRole('button',{name:'Excel ไทม์ไลน์'})).toBeEnabled();
  });
});

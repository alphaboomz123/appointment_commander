import type { ConnectionConfig, SqlParams } from '@/types';
import { executeSqlViaApi } from './bmsSession';
import { assertReadOnlySql, mapRows, type AppointmentRow } from './appointmentService';

type Raw = Record<string, unknown>;
type Schema = Set<string>;
const columns = new WeakMap<ConnectionConfig, Promise<Schema>>();
const tables = ['ovst','oapp','opdscreen','ovst_doctor_diag','lab_head','rcpt_print','rx_operator','opd_dep_queue','service_time','kskdepartment'];

async function query(config: ConnectionConfig, token: string | undefined, sql: string, params: SqlParams) {
  assertReadOnlySql(sql);
  return mapRows(await executeSqlViaApi(sql, config, params, token));
}

function schemaFor(config: ConnectionConfig, token?: string) {
  let pending = columns.get(config);
  if (!pending) {
    const scope = config.databaseType === 'mysql' ? 'DATABASE()' : 'current_schema()';
    pending = query(config,token, `SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = ${scope} AND table_name IN (${tables.map(t => "'" + t + "'").join(',')})
      LIMIT 3000`, {}).then(rows => new Set(rows.map(r => String(r.table_name) + '.' + String(r.column_name))))
      .catch(() => { columns.delete(config); return new Set<string>(); });
    columns.set(config,pending);
  }
  return pending;
}

export interface Visit {
  vn: string;
  opened: string;
  closed: string;
  department: string;
  linked: boolean;
}
const str = (v: unknown) => String(v ?? '').trim();

// oapp.vn can identify the original appointment-making visit. Never use it as proof of attendance.
export async function fetchVisits(config: ConnectionConfig, token: string | undefined, row: AppointmentRow): Promise<Visit[]> {
  const schema = await schemaFor(config,token);
  const link = schema.has('ovst.oapp_id') ? 'v.oapp_id = a.oapp_id'
    : schema.has('oapp.visit_vn') ? 'a.visit_vn = v.vn' : '1 = 0';
  const end = ['visit_end_datetime','visit_finish_datetime','visit_end_time','visit_finish_time']
    .find(c => schema.has('ovst.' + c));
  const dep = schema.has('ovst.main_dep') && schema.has('kskdepartment.department') && schema.has('kskdepartment.depcode');
  const sql = `SELECT v.vn, v.vsttime, ${end ? 'v.' + end : 'NULL'} AS closed_at,
    CASE WHEN ${link} THEN 1 ELSE 0 END AS linked, ${dep ? 'k.department' : 'NULL'} AS department
    FROM oapp a JOIN ovst v ON v.hn = a.hn AND v.vstdate = a.nextdate
    ${dep ? 'LEFT JOIN kskdepartment k ON k.depcode = v.main_dep' : ''}
    WHERE a.oapp_id = :id AND a.nextdate = :day AND a.hn = :hn
    ORDER BY v.vsttime, v.vn LIMIT 100`;
  const result = await query(config, token, sql, {
    id:{value:row.oappId,value_type:'integer'},day:{value:row.nextdate,value_type:'date'},hn:{value:row.hn,value_type:'string'},
  });
  const visits = result.filter(r => str(r.vn)).map(r => ({
    vn:str(r.vn), opened:str(r.vsttime),closed:str(r.closed_at),department:str(r.department),linked:Number(r.linked) === 1,
  }));
  return visits.some(v => v.linked) ? visits.filter(v => v.linked) : visits;
}

export interface Checkpoint { label:string; at:number; duration?:number; wait?:number }

export function stamp(day:string, value:unknown) {
  const raw = str(value);
  if (!raw) return null;
  const full = /^\d{4}-\d\d-\d\d[ T]/.test(raw) ? raw.replace(' ','T') : day + 'T' + raw;
  const ms = Date.parse(full);
  return Number.isFinite(ms) ? ms : null;
}

export function timeline(day:string, visit:Visit, rows:Raw[]) {
  const opened = stamp(day,visit.opened);
  const points:Checkpoint[] = [];
  const valid = (n:number|null): n is number => n !== null && (opened === null || n >= opened);
  if (opened !== null) points.push({label:'เปิด Visit',at:opened});
  let closed = stamp(day,visit.closed);
  for (const r of rows) {
    const start = stamp(str(r.start_day).slice(0,10) || day,r.started);
    const finish = stamp(str(r.end_day).slice(0,10) || day,r.ended);
    const queued = stamp(day,r.queued);
    const label = str(r.stage);
    if (label === 'ปิด Visit') {
      if (valid(start) && (!valid(closed) || start > closed)) closed = start;
      continue;
    }
    if (valid(queued)) points.push({label:'เข้าคิว ' + label,at:queued});
    if (valid(start)) {
      const point:Checkpoint = {label,at:start};
      if (valid(queued) && queued <= start) point.wait = Math.round((start-queued)/60000);
      if (valid(finish) && finish >= start) point.duration = Math.round((finish-start)/60000);
      points.push(point);
    }
    if (valid(finish) && (start === null || finish >= start))
      points.push({label:label === 'สั่งแล็บ' ? 'รายงานผลแล็บ' : 'สิ้นสุด ' + label,at:finish});
  }
  if (!valid(closed)) closed = null;
  if (closed !== null) points.push({label:'ปิด Visit',at:closed});
  return {opened,closed,points:points.sort((a,b) => a.at-b.at)};
}

// Identifiers come only from the fixed candidates below. Each duration belongs to one source row.
export function eventSql(schema:Schema, mysql:boolean) {
  const queries:string[] = [];
  const cast = (expr:string) => expr === 'NULL' ? expr : 'CAST(' + expr + ' AS ' + (mysql ? 'CHAR' : 'TEXT') + ')';
  function add(table:string, label:string, starts:string[], ends:string[]=[], waits:string[]=[], dates:string[]=[], condition='') {
    if (!schema.has(table + '.vn')) return;
    const col = (names:string[]) => {
      const name = names.find(n => schema.has(table + '.' + n));
      return name ? 't.' + name : 'NULL';
    };
    const start = col(starts), end = col(ends), queue = col(waits);
    if (start === 'NULL' && end === 'NULL' && queue === 'NULL') return;
    if (dates[0] && col([dates[0]]) === 'NULL') return;
    const dep = table === 'opd_dep_queue' && schema.has('opd_dep_queue.depcode') &&
      schema.has('kskdepartment.depcode') && schema.has('kskdepartment.department');
    queries.push(`SELECT ${dep ? "COALESCE(k.department,'จุดบริการ')" : "'" + label + "'"} AS stage,
      ${cast(start)} AS started, ${cast(end)} AS ended, ${cast(queue)} AS queued,
      ${cast(col(dates.slice(0,1)))} AS start_day, ${cast(col(dates.slice(1,2)))} AS end_day
      FROM ${table} t ${dep ? 'LEFT JOIN kskdepartment k ON k.depcode = t.depcode' : ''}
      WHERE t.vn = :vn ${condition}`);
  }
  add('opdscreen','คัดกรอง',['begintime'],['endtime']);
  add('lab_head','สั่งแล็บ',['order_time'],schema.has('lab_head.report_date') ? ['report_time'] : [],[],['order_date','report_date']);
  add('lab_head','แพทย์รับทราบผล',['doctor_ack_datetime']);
  add('ovst_doctor_diag','บันทึกวินิจฉัย',['diag_datetime']);
  add('rcpt_print','ออกใบเสร็จ',['bill_date_time']);
  if (schema.has('rx_operator.pay')) add('rx_operator','จ่ายยา',['rx_time'],[],[],['order_date'],"AND t.pay = 'Y'");
  add('opd_dep_queue','จุดบริการ',['service_start_datetime','service_start_time','begin_datetime','begin_time'],
    ['service_end_datetime','service_end_time','end_datetime','end_time'],['queue_datetime','queue_time']);
  add('service_time','ปิด Visit',['visit_finish_datetime','visit_end_datetime','visit_finish_time','visit_end_time']);
  return queries.join(' UNION ALL ');
}

export async function fetchTimeline(config:ConnectionConfig, token:string|undefined, day:string, visit:Visit) {
  const schema = await schemaFor(config,token);
  const sql = eventSql(schema,config.databaseType === 'mysql');
  const params:SqlParams = {vn:{value:visit.vn,value_type:'string'}};
  if (sql) {
    const rows = await query(config,token,sql,params);
    return {...timeline(day,visit,rows),partial:false};
  }
  // Some BMS sessions allow OPD tables but restrict information_schema.
  const known = new Set(['opdscreen.vn','opdscreen.begintime','lab_head.vn','lab_head.order_date','lab_head.order_time',
    'lab_head.report_date','lab_head.report_time','lab_head.doctor_ack_datetime','ovst_doctor_diag.vn',
    'ovst_doctor_diag.diag_datetime','rcpt_print.vn','rcpt_print.bill_date_time','rx_operator.vn',
    'rx_operator.order_date','rx_operator.rx_time','rx_operator.pay']);
  const rows = await query(config,token,eventSql(known,config.databaseType === 'mysql'),params);
  return {...timeline(day,visit,rows),partial:true};
}

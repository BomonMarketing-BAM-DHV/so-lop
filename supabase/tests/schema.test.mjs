// Chạy: npm i @electric-sql/pglite@0.2.17 && node supabase/tests/schema.test.mjs (từ thư mục gốc)
// Kỳ vọng SV SV0000001: tx 8.00, gk 8.2, ck 8.6; đơn trùng bị chặn; clone_class tạo 15 buổi.
import { PGlite } from '@electric-sql/pglite';

import fs from 'fs';
const db = new PGlite();
await db.exec(`create schema auth; create table auth.users(id uuid primary key);`);
await db.exec(fs.readFileSync('supabase/migrations/0001_schema.sql','utf8').replace('create extension if not exists pgcrypto;', ()=>"create function gen_random_bytes(int) returns bytea language sql as $$ select decode(md5(random()::text),'hex') $$;"));
const T='00000000-0000-0000-0000-000000000001';
await db.exec(`insert into auth.users values ('${T}'); insert into profiles values ('${T}','teacher','Kiên',null);
insert into semesters(id,teacher_id,code) values ('00000000-0000-0000-0000-0000000000a1','${T}','2026-2027 HK1');
insert into courses(id,teacher_id,code,name) values ('00000000-0000-0000-0000-0000000000c1','${T}','MAR421','IMC');
insert into classes(id,semester_id,course_id,section_code,session_total) values ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000c1','MAR42109',15);`);
const C='00000000-0000-0000-0000-0000000000d1';
console.log((await db.query(`select * from import_roster('${C}', '[{"mssv":"sv0000001 ","ho_ten":"SV A"},{"mssv":"SV0000002","ho_ten":"SV B"},{"mssv":"","ho_ten":"x"}]')`)).rows);
await db.exec(`insert into sessions(class_id,no,date) select '${C}', g, date '2026-09-18' + (g-1)*7 from generate_series(1,11) g;
insert into class_groups(class_id,kind,name,score) values ('${C}','TT','Nhóm 3',7.8),('${C}','CK','Nhóm 3',8.6);
update enrollments set tt_group_id=(select id from class_groups where kind='TT'), ck_group_id=(select id from class_groups where kind='CK'), bonus_kk=0.3;
insert into attendance select s.id, e.id, not (st.student_code='SV0000001' and s.no=2) from sessions s cross join enrollments e join students st on st.id=e.student_id;
insert into requests(class_id,enrollment_id,type,for_date) select '${C}', e.id,'leave', date '2026-09-25' from enrollments e join students st on st.id=e.student_id where st.student_code='SV0000001';
insert into requests(class_id,enrollment_id,type,for_date,points) select '${C}', e.id,'bonus', d, p from enrollments e join students st on st.id=e.student_id, (values (date '2026-11-16',4),(date '2026-10-09',2)) v(d,p) where st.student_code='SV0000001';`);
console.log((await db.query(`select st.student_code, g.sessions_held, g.present_n, g.absent_ok, g.absent_ko, g.bonus_pts, g.tx, g.tt, g.gk, g.ck, g.attendance_status from v_grades g join students st on st.id=g.student_id order by 1`)).rows);
try { await db.exec(`insert into requests(class_id,enrollment_id,type,for_date,points) select '${C}', e.id,'bonus', date '2026-11-16', 4 from enrollments e join students st on st.id=e.student_id where st.student_code='SV0000001'`); console.log('DUP NOT BLOCKED'); } catch(e){ console.log('dup blocked:', e.message.slice(0,60)); }
const nc=(await db.query(`select clone_class('${C}','00000000-0000-0000-0000-0000000000a1','MAR42110','Thứ 7') id`)).rows[0].id;
console.log((await db.query(`select section_code,(select count(*) from sessions where class_id=c.id) s from classes c where id='${nc}'`)).rows);
